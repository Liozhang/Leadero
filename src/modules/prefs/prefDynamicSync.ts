/**
 * prefDynamicSync — 原生偏好面板的动态字段反向同步。
 *
 * 背景：
 *  Zotero PreferencePane 框架对带 `preference=` 属性的元素内置了双向绑定（observer
 *  自动反向更新 DOM）。但 Leadero 的部分字段（API Keys / MinerU / PDF Download 等）
 *  没带 `preference=`，走的是 prefApiKeys.ts / prefPdfParser.ts 等手写的
 *  `getElementById + addEventListener('change', ...)` 单向同步（DOM → pref）。
 *  这些字段在 Hub 改 pref 后不会自动刷新，用户切回原生面板会看到旧值。
 *
 * 本模块的作用：
 *  注册一个 Zotero.Prefs.registerObserver，监听 extensions.zotero.leadero.* 分支，
 *  回调里对动态字段做 input.value = getPrefDynamic(...) 反向同步。
 *
 * 安全性：
 *  - 直接赋值 input.value 不会触发 change 事件（只有用户交互才触发），不会循环
 *  - observer 在面板 unload 时必须 unregister（symbol 存到 addon.data.prefs）
 *
 * @module modules/prefs/prefDynamicSync
 */
import { config } from "../../../package.json";
import { PREFIX } from "./prefUtils";
import { getPrefDynamic } from "../../utils/prefs";
import { API_KEY_FIELDS } from "./prefApiKeys";

/**
 * 动态字段映射：elementId → prefKey。这些字段没带 preference= 属性，需要手动反向同步。
 *
 * 来源：
 *  - API_KEY_FIELDS（prefApiKeys.ts 从 apiKeySchema.ts 派生的单一真相源，导出 fieldIds + prefKeys 平行数组）
 *  - MinerU 字段（preferences.xhtml 行 118-167，手动维护）
 *  - PDF Download 字段（preferences.xhtml 行 762-801）
 *  - 自定义 PDF 源（preferences.xhtml 行 818-822）
 *  - Discovery blacklist（preferences.xhtml 行 893-901）
 *  - ui.globeAnimated（preferences.xhtml 行 345）
 *
 * 注：此映射只用于反向同步（pref→DOM）；DOM→pref 仍由 prefApiKeys.ts / prefPdfParser.ts
 * 等模块的 change listener 处理。
 */
interface DynamicFieldMap {
  /** HTML element id（不含前缀；运行时加 PREFIX） */
  elementId: string;
  /** Dynamic pref key（不含 prefsPrefix） */
  prefKey: string;
  /** input 类型：text/number/password/textarea/checkbox；决定如何赋值 */
  kind: 'text' | 'checkbox';
}

const MINERU_FIELDS: DynamicFieldMap[] = [
  { elementId: 'mineru-enabled', prefKey: 'pdfParser.mineru.enabled', kind: 'checkbox' },
  { elementId: 'mineru-server-url', prefKey: 'pdfParser.mineru.serverUrl', kind: 'text' },
  { elementId: 'mineru-api-key', prefKey: 'pdfParser.mineru.apiKey', kind: 'text' },
  { elementId: 'mineru-timeout', prefKey: 'pdfParser.mineru.timeout', kind: 'text' },
  { elementId: 'mineru-formula', prefKey: 'pdfParser.mineru.formulaEnable', kind: 'checkbox' },
  { elementId: 'mineru-table', prefKey: 'pdfParser.mineru.tableEnable', kind: 'checkbox' },
  { elementId: 'mineru-images', prefKey: 'pdfParser.mineru.returnImages', kind: 'checkbox' },
  // mineru-backend / mineru-parse-method 是 menulist，XUL 控件赋值方式不同（setAttribute value），
  // 暂不在此处理（用户切原生面板时手动改 menulist 也罕见）。
];

const PDF_DOWNLOAD_FIELDS: DynamicFieldMap[] = [
  { elementId: 'pdf-batch-workers', prefKey: 'pdfDownload.batchWorkers', kind: 'text' },
  { elementId: 'institutional-webvpn-school', prefKey: 'institutional.webvpn.school', kind: 'text' },
  { elementId: 'institutional-carsi-idp', prefKey: 'institutional.carsi.idp', kind: 'text' },
  { elementId: 'institutional-ezproxy-url', prefKey: 'institutional.ezproxy.url', kind: 'text' },
];

const MISC_FIELDS: DynamicFieldMap[] = [
  { elementId: 'pdffinder-custom-sources', prefKey: 'pdfFinder.customSources', kind: 'text' },
  { elementId: 'discovery-blacklist-domains', prefKey: 'discovery.blacklist', kind: 'text' },
  // discovery-blacklist-journals 共享同一个 pref（blacklist JSON），与 domains 共用同步
  { elementId: 'ui-globe-animated', prefKey: 'ui.globeAnimated', kind: 'checkbox' },
];

/**
 * 完整映射表：API Keys（22 字段）+ MinerU（7）+ PDF Download（4）+ Misc（3）。
 * 派生 API Keys 字段时用 API_KEY_FIELDS 的 fieldIds/prefKeys 平行数组。
 */
const DYNAMIC_FIELDS: DynamicFieldMap[] = [
  ...API_KEY_FIELDS.flatMap(group =>
    group.fieldIds.map((fieldId, i) => ({
      elementId: fieldId,
      prefKey: group.prefKeys[i],
      kind: 'text' as const, // password/text input 都按 text 赋值（type 由 XHTML 决定）
    })),
  ),
  ...MINERU_FIELDS,
  ...PDF_DOWNLOAD_FIELDS,
  ...MISC_FIELDS,
];

/**
 * 注册 pref observer，监听 leadero 分支，回调里反向同步动态字段。
 *
 * 调用时机：registerPrefsScripts 末尾（面板加载完成，DOM 就绪）。
 * 返回值：observer symbol，存到 addon.data.prefs._dynamicSyncObserver，
 *       unload 时调 unregisterDynamicPrefObserver(symbol) 清理。
 */
export function registerDynamicPrefObserver(doc: Document): symbol | null {
  // Zotero.Prefs.registerObserver 的实际签名是 (name, handler, global)。
  // name 可以是分支前缀（结尾带点），监听该分支下所有 pref 变化。
  // handler 签名：实际 Zotero 实现是 (prefKey: string) => void（global=true 时），
  // 但 zotero-types 上类型不完整，用 any 绕开。
  try {
    const symbol = (Zotero.Prefs as any).registerObserver(
      `${config.prefsPrefix}.`,
      (prefKey: string) => {
        syncDynamicFieldFromPref(doc, prefKey);
      },
      true, // global=true，监听任意来源（Hub / about:config / 原生面板自身）
    );
    return symbol;
  } catch (e) {
    Zotero.debug(`[Leadero] registerDynamicPrefObserver failed: ${e}`);
    return null;
  }
}

/**
 * 注销 observer。在面板 unload 时调用。
 */
export function unregisterDynamicPrefObserver(symbol: symbol | null): void {
  if (!symbol) return;
  try {
    (Zotero.Prefs as any).unregisterObserver(symbol);
  } catch (e) {
    Zotero.debug(`[Leadero] unregisterDynamicPrefObserver failed: ${e}`);
  }
}

/**
 * 反向同步：给定完整 prefKey（如 extensions.zotero.leadero.apis.s2.apiKey），
 * 找到对应的 input 元素并赋值。
 *
 * 安全性：直接赋 input.value 不触发 change 事件，不会引起循环。
 */
function syncDynamicFieldFromPref(doc: Document, fullPrefKey: string): void {
  // fullPrefKey 形如 "extensions.zotero.leadero.apis.semanticScholar.apiKey"
  // DYNAMIC_FIELDS 里的 prefKey 是 "apis.semanticScholar.apiKey"（不含前缀）
  const prefix = `${config.prefsPrefix}.`;
  if (!fullPrefKey.startsWith(prefix)) return;
  const shortKey = fullPrefKey.slice(prefix.length);

  // discovery.blacklist 是 JSON 对象（{domains, journals}），同时影响两个 textarea。
  // 这里特殊处理：blacklist 改了，两个 textarea 都要重读。
  if (shortKey === 'discovery.blacklist') {
    syncDiscoveryBlacklistTextareas(doc);
    return;
  }

  // 常规字段：找到 prefKey 匹配的映射，同步对应 input
  for (const field of DYNAMIC_FIELDS) {
    if (field.prefKey !== shortKey) continue;
    const elem = doc.getElementById(`${PREFIX}-${field.elementId}`) as
      | HTMLInputElement
      | HTMLTextAreaElement
      | HTMLSelectElement
      | null;
    if (!elem) return;

    const value = getPrefDynamic(field.prefKey);
    if (field.kind === 'checkbox') {
      (elem as HTMLInputElement).checked = !!value;
    } else {
      (elem as HTMLInputElement | HTMLTextAreaElement).value = String(value ?? '');
    }
    return;
  }
}

/**
 * 同步 discovery blacklist 的两个 textarea（domains / journals 共享一个 pref）。
 * 解析 JSON → 分别填到两个 textarea。
 */
function syncDiscoveryBlacklistTextareas(doc: Document): void {
  try {
    const raw = getPrefDynamic('discovery.blacklist');
    let parsed: { domains?: string[]; journals?: string[] } = {};
    if (typeof raw === 'string' && raw) {
      try { parsed = JSON.parse(raw); } catch { /* ignore */ }
    }
    const domainsEl = doc.getElementById(`${PREFIX}-discovery-blacklist-domains`) as HTMLTextAreaElement | null;
    const journalsEl = doc.getElementById(`${PREFIX}-discovery-blacklist-journals`) as HTMLTextAreaElement | null;
    if (domainsEl) domainsEl.value = (parsed.domains ?? []).join('\n');
    if (journalsEl) journalsEl.value = (parsed.journals ?? []).join('\n');
  } catch (e) {
    Zotero.debug(`[Leadero] syncDiscoveryBlacklistTextareas failed: ${e}`);
  }
}
