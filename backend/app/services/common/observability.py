"""Dependency-light structured logging and bounded in-process RED metrics."""

from __future__ import annotations

from collections import Counter, defaultdict, deque
import asyncio
import time
import json
import logging
from urllib.parse import quote, unquote
from threading import RLock
from time import perf_counter
from uuid import uuid4

from fastapi import Request
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.concurrency import run_in_threadpool

# Alarm pencerelerinin saklanma süresi: bir saatlik dakikalık kova.
PENCERE_SAKLAMA_SN = 3600


logger = logging.getLogger("kitap_pusulasi.http")
if not logger.handlers:
    handler = logging.StreamHandler()
    handler.setFormatter(logging.Formatter("%(message)s"))
    logger.addHandler(handler)
logger.setLevel(logging.INFO)


class MetricsRegistry:
    def __init__(self, sample_size: int = 5000) -> None:
        self.counts: Counter = Counter()
        self.durations: dict[str, deque[float]] = defaultdict(lambda: deque(maxlen=sample_size))
        # Alarmlar için dakikalık kovalar: {ad: {dakika: sayı}}.
        self.windows: dict[str, dict[int, int]] = defaultdict(dict)
        self._lock = RLock()
        self._redis = None
        self._redis_prefix = "mihenk:metrics"

    def configure_redis(self, redis_url: str, key_prefix: str = "mihenk") -> None:
        if not redis_url:
            return
        try:
            import redis
            from redis.backoff import NoBackoff
            from redis.retry import Retry
            self._redis = redis.Redis.from_url(
                redis_url, decode_responses=True, socket_connect_timeout=2, socket_timeout=2,
                retry=Retry(NoBackoff(), 0),
            )
            self._redis_prefix = f"{key_prefix}:metrics"
        except ImportError as error:  # pragma: no cover - dependency is pinned in production
            raise RuntimeError("REDIS_URL için redis paketi kurulmalıdır.") from error

    def observe(self, route: str, status: int, duration_ms: float) -> None:
        with self._lock:
            self.counts[(route, status)] += 1
            self.durations[route].append(duration_ms)
        if self._redis:
            try:
                route_key = quote(route, safe="")
                pipe = self._redis.pipeline(transaction=False)
                pipe.sadd(f"{self._redis_prefix}:routes", route_key)
                pipe.hincrby(f"{self._redis_prefix}:counts", f"{route_key}|{status}", 1)
                pipe.lpush(f"{self._redis_prefix}:duration:{route_key}", duration_ms)
                pipe.ltrim(f"{self._redis_prefix}:duration:{route_key}", 0, 4999)
                pipe.execute()
            except Exception:
                logger.exception("redis_metrics_observe_failed")

    def increment(self, name: str, amount: int = 1) -> None:
        with self._lock:
            self.counts[("business", name)] += amount
            # Alarmlar için dakikalık kova. Ömür boyu toplam alarm kuramaz:
            # eşiğe bir kez ulaşan sayaç süreç yeniden başlayana kadar
            # sönmediği için uyarı kalıcı hâle geliyordu.
            self.windows[name][int(time.time() // 60)] = self.windows[name].get(int(time.time() // 60), 0) + amount
            self._eski_kovalari_at(name)
        if self._redis:
            try:
                pipe = self._redis.pipeline(transaction=False)
                pipe.hincrby(f"{self._redis_prefix}:business", name, amount)
                kova = f"{self._redis_prefix}:window:{name}:{int(time.time() // 60)}"
                pipe.incrby(kova, amount)
                pipe.expire(kova, PENCERE_SAKLAMA_SN)
                pipe.execute()
            except Exception:
                logger.exception("redis_metrics_increment_failed")

    def _eski_kovalari_at(self, name: str) -> None:
        sinir = int(time.time() // 60) - PENCERE_SAKLAMA_SN // 60
        for dakika in [d for d in self.windows[name] if d < sinir]:
            del self.windows[name][dakika]

    def window_count(self, name: str, dakika: int = 15) -> int:
        """Son `dakika` içindeki artış sayısı.

        Alarm eşikleri bunu kullanır: ömür boyu toplam yükseldikçe bir daha
        inmez, pencereli sayım ise olay bitince kendiliğinden söner.
        """
        simdi = int(time.time() // 60)
        kovalar = range(simdi - dakika + 1, simdi + 1)
        if self._redis:
            try:
                anahtarlar = [f"{self._redis_prefix}:window:{name}:{d}" for d in kovalar]
                return sum(int(v) for v in self._redis.mget(anahtarlar) if v)
            except Exception:
                logger.exception("redis_metrics_window_failed")
        with self._lock:
            return sum(self.windows[name].get(d, 0) for d in kovalar)

    @staticmethod
    def percentile(values: list[float], value: float) -> float:
        if not values: return 0.0
        ordered = sorted(values); index = min(len(ordered) - 1, round((len(ordered) - 1) * value))
        return round(ordered[index], 2)

    def snapshot(self) -> dict:
        if self._redis:
            try:
                route_keys = self._redis.smembers(f"{self._redis_prefix}:routes")
                raw_counts = self._redis.hgetall(f"{self._redis_prefix}:counts")
                routes = {}
                for route_key in route_keys:
                    values = [float(value) for value in self._redis.lrange(
                        f"{self._redis_prefix}:duration:{route_key}", 0, 4999
                    )]
                    route = unquote(route_key)
                    counts = {
                        int(field.rsplit("|", 1)[1]): int(count)
                        for field, count in raw_counts.items()
                        if field.startswith(f"{route_key}|")
                    }
                    routes[route] = {
                        "requests": sum(counts.values()),
                        "errors": sum(count for status, count in counts.items() if status >= 500),
                        "p50_ms": self.percentile(values, .50),
                        "p95_ms": self.percentile(values, .95),
                        "p99_ms": self.percentile(values, .99),
                    }
                business = {
                    name: int(value) for name, value in self._redis.hgetall(
                        f"{self._redis_prefix}:business"
                    ).items()
                }
                auth_attempts = business.get("login_success", 0) + business.get("login_failure", 0)
                business["login_failure_rate"] = round(
                    business.get("login_failure", 0) / auth_attempts, 4
                ) if auth_attempts else 0
                return {"routes": routes, "business": business,
                        "sample_window": max((item["requests"] for item in routes.values()), default=0),
                        "backend": "redis"}
            except Exception:
                logger.exception("redis_metrics_snapshot_failed")
        with self._lock:
            routes = {}
            for route, samples in self.durations.items():
                values = list(samples)
                routes[route] = {"requests": sum(count for (path, _), count in self.counts.items() if path == route),
                                 "errors": sum(count for (path, status), count in self.counts.items() if path == route and status >= 500),
                                 "p50_ms": self.percentile(values, .50), "p95_ms": self.percentile(values, .95), "p99_ms": self.percentile(values, .99)}
            business = {
                name: count for (namespace, name), count in self.counts.items()
                if namespace == "business"
            }
            auth_attempts = business.get("login_success", 0) + business.get("login_failure", 0)
            business["login_failure_rate"] = round(
                business.get("login_failure", 0) / auth_attempts, 4
            ) if auth_attempts else 0
            return {"routes": routes, "business": business,
                    "sample_window": max((len(value) for value in self.durations.values()), default=0),
                    "backend": "process"}


metrics = MetricsRegistry()


class RecentEvents:
    def __init__(self, maximum: int = 1000) -> None:
        self._items: deque[dict] = deque(maxlen=maximum)
        self._lock = RLock()

    def add(self, item: dict) -> None:
        with self._lock: self._items.appendleft(item)

    def snapshot(self, limit: int = 200, level: str | None = None) -> list[dict]:
        with self._lock:
            rows = list(self._items)
        if level: rows = [row for row in rows if row["level"] == level]
        return rows[:limit]


recent_events = RecentEvents()


class ObservabilityMiddleware(BaseHTTPMiddleware):
    @staticmethod
    def record_metrics(route_path: str, status: int, elapsed: float) -> None:
        metrics.observe(route_path, status, elapsed)
        if route_path == "/auth/login":
            metrics.increment("login_success" if status < 400 else "login_failure")
            if status in {401, 429}:
                metrics.increment("suspicious_login_attempts")
        if status == 429:
            metrics.increment("rate_limited_requests")

    async def dispatch(self, request: Request, call_next):
        request_id = request.headers.get("x-request-id", "")[:100] or str(uuid4())
        request.state.request_id = request_id
        started = perf_counter(); status = 500
        try:
            response = await call_next(request); status = response.status_code
            response.headers["X-Request-ID"] = request_id
            return response
        finally:
            elapsed = round((perf_counter() - started) * 1000, 2)
            route = request.scope.get("route"); route_path = getattr(route, "path", request.url.path)
            await run_in_threadpool(self.record_metrics, route_path, status, elapsed)
            event = {"level": "error" if status >= 500 else "warning" if status >= 400 else "info",
                     "event_type": "http_request", "request_id": request_id, "method": request.method,
                     "route": route_path, "status_code": status, "duration_ms": elapsed}
            recent_events.add(event)
            logger.info(json.dumps(event, ensure_ascii=False))
            sink = getattr(request.app.state, "application_event_sink", None)
            # Successful requests are already available in the bounded in-memory
            # log. Persist only failures so observability never adds a database
            # round-trip to a successful admin response.
            if sink and status >= 400:
                try:
                    await asyncio.to_thread(sink, event["level"], event["event_type"], request_id,
                                            route_path, status, elapsed, {"method": request.method})
                except Exception:
                    logger.exception("application_event_persist_failed")
