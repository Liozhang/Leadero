// ==================== API Key Bindings ====================

import { setPrefDynamic, getPrefDynamic } from "../../utils/prefs";
import { PREFIX } from "./prefUtils";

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
      "apis-dimensions-apiKey", "apis-pubmed-apiKey", "apis-github-token", "apis-orcid-accessToken",
    ],
    prefKeys: [
      "apis.core.apiKey", "apis.semanticScholar.apiKey", "apis.openalex.apiKey",
      "apis.dimensions.apiKey", "apis.pubmed.apiKey", "apis.github.token", "apis.orcid.accessToken",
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

/** Bind a password/text input to a dynamic pref, setting value on load and syncing on change.
 *  onChangeExtra（可选）在 change 提交后额外执行（如清 PDFCache）。 */
export function bindApiKeyField(
  doc: Document,
  elementId: string,
  prefKey: string,
  onChangeExtra?: () => void,
) {
  const input = doc.getElementById(`${PREFIX}-${elementId}`) as HTMLInputElement | null;
  if (!input) return;
  input.value = (getPrefDynamic(prefKey) as string) || "";
  input.addEventListener("change", () => {
    setPrefDynamic(prefKey, input.value);
    if (addon.data.prefs) addon.data.prefs._healthDirty = true;
    onChangeExtra?.();
  });
}

/** Initialize all API key field bindings. */
export function bindApiKeyEvents(doc: Document) {
  // academic（CORE key）+ tdm 变更需清 PDF 缓存：
  //  - tdm：cached headers 可能含旧 key
  //  - academic（CORE key）：影响 OA 检测，缓存的 PDF 结果可能过时
  const clearPdfCache = (): void => {
    import("../../core/metadata/PDFCache")
      .then((m) => m.default?.clear?.())
      .catch(() => {});
  };
  for (const group of API_KEY_FIELDS) {
    const clearsCache = group.groupId === "academic" || group.groupId === "tdm";
    for (let i = 0; i < group.fieldIds.length; i++) {
      bindApiKeyField(
        doc,
        group.fieldIds[i],
        group.prefKeys[i],
        clearsCache ? clearPdfCache : undefined,
      );
    }
  }
}
