/**
 * Odak seanslarının telefonda tutulan özeti: günlük hedef, son konular ve gün
 * gün dakikalar. Okuma seansları ayrıca sunucuya kaydedilir; ders ve proje
 * yalnızca burada durur, okuma serisine ve rozetlere karışmaz.
 */
export const KINDS = ['reading', 'study', 'project', 'other'] as const
export type Kind = (typeof KINDS)[number]

export const KIND_LABEL: Record<Kind, string> = { reading: 'Okuma', study: 'Ders', project: 'Proje', other: 'Diğer' }

export type FocusLog = {
  /** Günlük hedef (dakika); konmadıysa null. */
  goal: number | null
  topics: string[]
  /** Yerel takvim günü → KINDS sırasıyla dakikalar. */
  days: Record<string, number[]>
}

export const emptyLog: FocusLog = { goal: null, topics: [], days: {} }

export const GOAL_STEP = 30
const GOAL_MAX = 720
export const TOPIC_MAX = 40
const KEPT_TOPICS = 5
// Güvenli depo küçük değerler içindir (2 KB); beş hafta hem sığar hem yeter.
const KEPT_DAYS = 35

function dayKey(date: Date): string {
  const two = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`
}

export function record(log: FocusLog, kind: Kind, minutes: number, topic: string, now: Date): FocusLog {
  const key = dayKey(now)
  const day = [...(log.days[key] ?? KINDS.map(() => 0))]
  day[KINDS.indexOf(kind)] += minutes
  const days = Object.entries({ ...log.days, [key]: day }).sort(([a], [b]) => (a < b ? -1 : 1)).slice(-KEPT_DAYS)
  const name = topic.trim().slice(0, TOPIC_MAX)
  const same = (other: string) => other.toLocaleLowerCase('tr') === name.toLocaleLowerCase('tr')
  return {
    ...log,
    days: Object.fromEntries(days),
    topics: kind === 'reading' || !name
      ? log.topics
      : [name, ...log.topics.filter((other) => !same(other))].slice(0, KEPT_TOPICS),
  }
}

export function changeGoal(log: FocusLog, minutes: number | null): FocusLog {
  return { ...log, goal: minutes === null ? null : Math.min(GOAL_MAX, Math.max(GOAL_STEP, minutes)) }
}

export function todayMinutes(log: FocusLog, now: Date): number {
  return (log.days[dayKey(now)] ?? []).reduce((sum, minutes) => sum + minutes, 0)
}

/** Bugün dahil son yedi gün. */
export function weekMinutes(log: FocusLog, now: Date): Record<Kind, number> {
  const total = { reading: 0, study: 0, project: 0, other: 0 }
  for (let back = 0; back < 7; back += 1) {
    const day = log.days[dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - back))]
    if (day) KINDS.forEach((kind, index) => { total[kind] += day[index] })
  }
  return total
}

export function formatMinutes(minutes: number): string {
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (!hours) return `${rest} dk`
  return rest ? `${hours} sa ${rest} dk` : `${hours} sa`
}

export function weekSummary(week: Record<Kind, number>): string {
  return KINDS.filter((kind) => week[kind] > 0)
    .map((kind) => `${formatMinutes(week[kind])} ${KIND_LABEL[kind].toLocaleLowerCase('tr')}`)
    .join(', ')
}

export function parseLog(raw: string | null): FocusLog {
  if (!raw) return emptyLog
  try {
    const value = JSON.parse(raw)
    const valid = ([, day]: [string, unknown]) =>
      Array.isArray(day) && day.length === KINDS.length && day.every((minutes) => Number.isFinite(minutes))
    return {
      goal: Number.isFinite(value.goal) ? value.goal : null,
      topics: Array.isArray(value.topics) ? value.topics.filter((topic: unknown) => typeof topic === 'string') : [],
      days: Object.fromEntries(Object.entries(value.days ?? {}).filter(valid)) as FocusLog['days'],
    }
  } catch {
    return emptyLog
  }
}
