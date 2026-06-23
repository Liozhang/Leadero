// ==================== API Key Bindings ====================

import { setPrefDynamic, getPrefDynamic } from "../../utils/prefs";
import { PREFIX } from "./prefUtils";
import { bindProviderTestButtons } from "./prefProviderTest";

/** API key field groups. Single source of truth — shared with prefEvents.ts for counting. */
export interface ApiKeyFieldGroup {
  /** Group identifier used in data-api-group attributes and count badges. */
  groupId: "web-search" | "academic" | "tdm" | "patent";
  /** Element IDs (without PREFIX) of the fields in this group. */
  fieldIds: string[];
  /** Corresponding pref keys, in the same order as fieldIds. */
  prefKeys: string[];
}

/**
 * Single source of truth for all API key field bindings and group counts.
 * Adding a new API key field here automatically wires it up for both:
 *   - bindApiKeyEvents (input binding)
 *   - updateApiGroupCounts in prefEvents.ts (configured/total badge)
 */
export const API_KEY_FIELDS: ApiKeyFieldGroup[] = [
  {
    groupId: "web-search",
    fieldIds: [
      "search-web-serpapi", "search-web-serper", "search-web-brave", "search-web-tavily",
      "search-web-google", "search-web-google-cx", "search-web-perplexity", "search-web-exa",
      "search-web-bing", "search-web-searxng",
    ],
    prefKeys: [
      "search.web.serpapi.apiKey", "search.web.serper.apiKey", "search.web.brave.apiKey",
      "search.web.tavily.apiKey", "search.web.google.apiKey", "search.web.google.cx",
      "search.web.perplexity.apiKey", "search.web.exa.apiKey", "search.web.bing.apiKey",
      "search.web.searxng.instanceUrl",
    ],
  },
  {
    groupId: "academic",
    fieldIds: [
      "apis-core-apiKey", "apis-semanticscholar-apiKey", "apis-openalex-apiKey",
      "apis-dimensions-apiKey", "apis-pubmed-apiKey", "apis-github-token",
    ],
    prefKeys: [
      "apis.core.apiKey", "apis.semanticScholar.apiKey", "apis.openalex.apiKey",
      "apis.dimensions.apiKey", "apis.pubmed.apiKey", "apis.github.token",
    ],
  },
  {
    groupId: "patent",
    fieldIds: [
      "apis-uspto-apiKey", "apis-epo-consumerKey", "apis-epo-consumerSecret",
      "apis-lens-token", "apis-pqai-token", "apis-jpo-apiKey", "apis-kipris-apiKey",
    ],
    prefKeys: [
      "apis.uspto.apiKey", "apis.epo.consumerKey", "apis.epo.consumerSecret",
      "apis.lens.token", "apis.pqai.token", "apis.jpo.apiKey", "apis.kipris.apiKey",
    ],
  },
  {
    groupId: "tdm",
    fieldIds: ["apis-elsevier-apiKey", "apis-wiley-tdmToken"],
    prefKeys: ["apis.elsevier.apiKey", "apis.wiley.tdmToken"],
  },
];

/** Bind a password/text input to a dynamic pref, setting value on load and syncing on change. */
function bindApiKeyField(doc: Document, elementId: string, prefKey: string) {
  const input = doc.getElementById(`${PREFIX}-${elementId}`) as HTMLInputElement | null;
  if (!input) return;
  input.value = (getPrefDynamic(prefKey) as string) || "";
  input.addEventListener("change", () => setPrefDynamic(prefKey, input.value));
}

/**
 * Provider → required API key fieldIds mapping.
 * Fields not in the required list are hidden when the provider is selected.
 * Empty array means the provider needs no key (all key fields hidden).
 */
const PROVIDER_KEYS: Record<string, string[]> = {
  duckduckgo: [],
  serper: ["search-web-serper"],
  brave: ["search-web-brave"],
  tavily: ["search-web-tavily"],
  serpapi: ["search-web-serpapi"],
  google: ["search-web-google", "search-web-google-cx"],
  perplexity: ["search-web-perplexity"],
  exa: ["search-web-exa"],
  bing: ["search-web-bing"],
  searxng: ["search-web-searxng"],
  wikipedia: [],
  archive: [],
};

/**
 * Show only the API key fields required by the currently selected search provider.
 * The form-grid contains a leading (label, menulist) pair for provider selection
 * followed by (label, input) pairs for each key. We iterate children pairwise
 * starting at index 2 to skip the provider selector itself.
 */
function updateProviderKeyVisibility(doc: Document) {
  const providerEl = doc.getElementById(`${PREFIX}-search-web-provider`) as any;
  if (!providerEl) return;
  const formGrid = providerEl.closest(".form-grid") as HTMLElement | null;
  if (!formGrid) return;

  const selected = String(providerEl.value || "");
  const required = PROVIDER_KEYS[selected] || [];
  const requiredSet = new Set(required);

  const children = Array.from(formGrid.children);
  // children[0] = provider label, children[1] = menulist → skip; then (label, input) pairs
  for (let i = 2; i + 1 < children.length; i += 2) {
    const label = children[i] as HTMLElement;
    const input = children[i + 1] as HTMLElement;
    const inputId = input?.id || "";
    // Extract fieldId suffix: "...-search-web-serpapi" → "search-web-serpapi"
    const fieldId = inputId.replace(/^.*-search-web-/, "search-web-");
    const show = requiredSet.has(fieldId);
    if (label) label.style.display = show ? "" : "none";
    if (input) input.style.display = show ? "" : "none";
  }
}

/**
 * Wire up the Default Search Engine menulist so that changing it filters the
 * visible API key fields. Also applies the initial filter once on bind.
 */
function initProviderKeyFilter(doc: Document) {
  const providerEl = doc.getElementById(`${PREFIX}-search-web-provider`);
  if (!providerEl) return;
  providerEl.addEventListener("command", () => updateProviderKeyVisibility(doc));
  updateProviderKeyVisibility(doc);
}

/** Initialize all API key field bindings. */
export function bindApiKeyEvents(doc: Document) {
  // Web Search / Academic / Patent groups: standard binding
  for (const group of API_KEY_FIELDS) {
    if (group.groupId === "tdm") continue; // TDM handled separately (clears PDF cache)
    for (let i = 0; i < group.fieldIds.length; i++) {
      bindApiKeyField(doc, group.fieldIds[i], group.prefKeys[i]);
    }
  }

  // ── TDM API Keys (clear PDF cache on change — cached headers may contain old key) ──
  const tdmGroup = API_KEY_FIELDS.find(g => g.groupId === "tdm")!;
  const clearPdfCache = () => { import("../../core/metadata/PDFCache").then(m => m.default?.clear?.()); };
  for (let i = 0; i < tdmGroup.fieldIds.length; i++) {
    const elementId = tdmGroup.fieldIds[i];
    const prefKey = tdmGroup.prefKeys[i];
    const input = doc.getElementById(`${PREFIX}-${elementId}`) as HTMLInputElement | null;
    if (!input) continue;
    input.value = (getPrefDynamic(prefKey) as string) || "";
    input.addEventListener("change", () => setPrefDynamic(prefKey, input.value));
    input.addEventListener("change", clearPdfCache);
  }

  // ── Web Search Provider → key field visibility filter ──
  initProviderKeyFilter(doc);

  // ── Provider test buttons (academic + patent) ──
  for (const cat of ["academic", "patent"] as const) {
    const groupContent = doc.querySelector(`[data-api-group-content="${cat}"]`) as HTMLElement | null;
    if (groupContent) bindProviderTestButtons(doc, cat, groupContent);
  }
}
