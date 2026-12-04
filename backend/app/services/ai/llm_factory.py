from app.config import Settings
from app.services.ai.explainer_chain import ExplainerChain
from app.services.ai.gemini import GeminiExplainer
from app.services.ai.ollama import OllamaExplainer


def _gemini(settings: Settings, usage_sink, enabled: bool) -> GeminiExplainer:
    return GeminiExplainer(
        settings.gemini_api_key, settings.gemini_model, enabled, usage_sink,
        settings.ai_input_cost_per_million_usd, settings.ai_output_cost_per_million_usd,
<<<<<<< HEAD
        web_search=settings.assistant_web_search,
=======
>>>>>>> origin/main
    )


def _ollama(settings: Settings, usage_sink, enabled: bool) -> OllamaExplainer:
    return OllamaExplainer(
        settings.ollama_base_url, settings.ollama_model, enabled, usage_sink,
        settings.ai_input_cost_per_million_usd, settings.ai_output_cost_per_million_usd,
        api_key=settings.ollama_api_key,
    )


def create_explainer(settings: Settings, usage_sink=None):
    """Birincil sağlayıcıyı, varsa yedeğiyle birlikte kurar.

    Yedek yalnızca gerçekten erişilebilir olduğunda zincire girer: anahtarsız
    Gemini ya da anahtarsız uzak Ollama denenirse her soru boşa giden bir
    gecikmeyle başlar. Bu yüzden yedek Ollama için API anahtarı şart; yerel
    kurulumda birincil zaten Ollama'dır.
    """
    if not settings.llm_enabled or settings.ai_provider == "none":
        return _gemini(settings, usage_sink, False)

    if settings.ai_provider == "ollama":
        sira = [
            _ollama(settings, usage_sink, True),
            _gemini(settings, usage_sink, bool(settings.gemini_api_key)),
        ]
    else:
        sira = [
            _gemini(settings, usage_sink, True),
            _ollama(settings, usage_sink, bool(
                settings.ollama_api_key and settings.ollama_base_url and settings.ollama_model
            )),
        ]

    acik = [item for item in sira if item.enabled]
    if len(acik) > 1:
        return ExplainerChain(acik)
    return acik[0] if acik else _gemini(settings, usage_sink, False)
