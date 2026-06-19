// ==================== API Key Bindings ====================

import { getPref, setPref, getPrefDynamic, setPrefDynamic } from "../../utils/prefs";
import { PREFIX } from "./prefUtils";

/** Bind a password/text input to a dynamic pref, setting value on load and syncing on input. */
function bindApiKeyField(doc: Document, elementId: string, prefKey: string) {
  const input = doc.getElementById(`${PREFIX}-${elementId}`) as HTMLInputElement | null;
  if (!input) return;
  input.value = (getPrefDynamic(prefKey) as string) || "";
  input.addEventListener("input", () => setPrefDynamic(prefKey, input.value));
}

/** Initialize all API key field bindings. */
export function bindApiKeyEvents(doc: Document) {
  // Web Search API keys
  bindApiKeyField(doc, "search-web-serpapi", "search.web.serpapi.apiKey");
  bindApiKeyField(doc, "search-web-serper", "search.web.serper.apiKey");
  bindApiKeyField(doc, "search-web-brave", "search.web.brave.apiKey");
  bindApiKeyField(doc, "search-web-tavily", "search.web.tavily.apiKey");
  bindApiKeyField(doc, "search-web-google", "search.web.google.apiKey");
  bindApiKeyField(doc, "search-web-google-cx", "search.web.google.cx");
  bindApiKeyField(doc, "search-web-perplexity", "search.web.perplexity.apiKey");
  bindApiKeyField(doc, "search-web-exa", "search.web.exa.apiKey");
  bindApiKeyField(doc, "search-web-bing", "search.web.bing.apiKey");
  bindApiKeyField(doc, "search-web-searxng", "search.web.searxng.instanceUrl");

  // Academic Search API keys
  bindApiKeyField(doc, "apis-core-apiKey", "apis.core.apiKey");
  bindApiKeyField(doc, "apis-semanticscholar-apiKey", "apis.semanticScholar.apiKey");
  bindApiKeyField(doc, "apis-openalex-apiKey", "apis.openalex.apiKey");
  bindApiKeyField(doc, "apis-dimensions-apiKey", "apis.dimensions.apiKey");
  bindApiKeyField(doc, "apis-pubmed-apiKey", "apis.pubmed.apiKey");
  bindApiKeyField(doc, "apis-github-token", "apis.github.token");

  // Patent Search API keys
  bindApiKeyField(doc, "apis-uspto-apiKey", "apis.uspto.apiKey");
  bindApiKeyField(doc, "apis-epo-consumerKey", "apis.epo.consumerKey");
  bindApiKeyField(doc, "apis-epo-consumerSecret", "apis.epo.consumerSecret");
  bindApiKeyField(doc, "apis-lens-token", "apis.lens.token");
  bindApiKeyField(doc, "apis-pqai-token", "apis.pqai.token");
  bindApiKeyField(doc, "apis-jpo-apiKey", "apis.jpo.apiKey");
  bindApiKeyField(doc, "apis-kipris-apiKey", "apis.kipris.apiKey");

  // ── TDM API Keys (clear PDF cache on change — cached headers may contain old key) ──
  {
    const clearPdfCache = () => { import("../../core/metadata/PDFCache").then(m => m.default?.clear?.()); };
    const bindTdmKey = (doc: Document, elementId: string, prefKey: string) => {
      const input = doc.getElementById(`${PREFIX}-${elementId}`) as HTMLInputElement | null;
      if (!input) return;
      input.value = (getPrefDynamic(prefKey) as string) || "";
      input.addEventListener("input", () => setPrefDynamic(prefKey, input.value));
      input.addEventListener("change", clearPdfCache);
    };
    bindTdmKey(doc, "apis-elsevier-apiKey", "apis.elsevier.apiKey");
    bindTdmKey(doc, "apis-wiley-tdmToken", "apis.wiley.tdmToken");
  }
}
