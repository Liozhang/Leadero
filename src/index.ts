// Patch Web Streams API globals before ai@7 loads (see ./polyfills/streams.ts for why
// this is a dedicated module and why we use the ponyfill entry, not /polyfill).
import "./polyfills/streams";
// Patch AbortController before any tool/pipeline code runs (the bootstrap
// loadSubScript scope has no Web platform APIs — see the module header).
import "./polyfills/abortController";
import Addon from "./addon";
import { config } from "../package.json";

// 无条件赋值（v1.53b 同批 hotfix）：原 `if (!Zotero[config.addonInstance])`
// 守卫在「上次 shutdown 未清 Zotero.Leadero」（升级/热重载竞态、shutdown
// 中途被截断）时跳过赋值 → 本 scope 的 _globalThis.addon 恒 undefined →
// onStartup 第一处 addon.data.initialized 即炸（bootstrap startup 报错
// "can't access property 'data', _globalThis.addon is undefined"）。
// 重载防重的职责由 hooks.onStartup 的 initialized 再入闩承担（L-21），
// 此处无条件新建实例：Addon 构造器纯数据无副作用，覆盖旧指针即作废
// 上一 scope 的残留（bootstrap 语义下旧 scope 已死）。
_globalThis.addon = new Addon();
// @ts-expect-error - Zotero is a global in Zotero environment
Zotero[config.addonInstance] = _globalThis.addon;
