// ==================== API Key Bindings ====================
//
// ⚠ Phase 1 起本 section 同时由 Hub Settings 渲染（settings/ApiKeysSection.tsx）。
// 两端共享单一真相源 src/utils/apiKeySchema.ts。本文件保留原生 Zotero 偏好面板
// 的 DOM 绑定（作为 fallback）。pref 系统是进程内单例，两端写同一 key 不会冲突
// （最后写者生效）。

import { setPrefDynamic, getPrefDynamic } from "../../utils/prefs";
import { PREFIX } from "./prefUtils";
import { API_KEY_GROUPS } from "../../utils/apiKeySchema";

/**
 * API key field groups（旧字段名 fieldIds/prefKeys）。
 *
 * 单一真相源是 src/utils/apiKeySchema.ts 的 API_KEY_GROUPS（含 labelKey / placeholderKey
 * 等供 React 端使用）；这里把它的 fields 数组拆成旧的 fieldIds/prefKeys 形态，让
 * 现有 prefEvents.ts / bindApiKeyEvents 无改动继续工作。
 */
export interface ApiKeyFieldGroup {
  /** Group identifier used in data-api-group attributes and count badges. */
  groupId: "web-search" | "academic" | "tdm" | "patent";
  /** Element IDs (without PREFIX) of the fields in this group. */
  fieldIds: string[];
  /** Corresponding pref keys, in the same order as fieldIds. */
  prefKeys: string[];
}

/** 从共享 schema 派生旧形态（fieldIds + prefKeys）。保持向后兼容 prefEvents.ts。 */
export const API_KEY_FIELDS: ApiKeyFieldGroup[] = API_KEY_GROUPS.map(g => ({
  groupId: g.groupId,
  fieldIds: g.fields.map(f => f.fieldId),
  prefKeys: g.fields.map(f => f.prefKey),
}));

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
