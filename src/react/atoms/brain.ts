/**
 * Brain 跨 tab 共享查询 atom。
 *
 * 背景：BrainConceptsTab / BrainInsightsTab 各自 mount 时调 brain.getAllDomains
 * 填 domain 下拉，切 tab 就重查（纯 SQLite 查询，重复的代价是 IPC 往返 +
 * 重复 loading 闪烁）。改为共享 atom：首个消费者触发 fetch（module 级 inflight
 * 去重并发），其他消费者直接读；extractionComplete 后 BrainPane reset 触发重 fetch。
 *
 * 仿 soulsAtom/toolsAtom 模式（atoms/sidebar.ts + 一处 fetch 多处 read）。
 *
 * @module react/atoms/brain
 */
import { useEffect } from "react";
import { atom, useAtomValue, useSetAtom } from "jotai";
import { brainRequest } from "../components/Brain/shared";
import { toErrorMessage } from "../utils/error";
import { safeDebug } from "../../utils/logger";

/**
 * Brain domains。undefined = 未加载；string[] = 已加载（含空数组）。
 * getAllDomains 后端返回元素可能是 {domain} 对象或裸字符串，这里统一拍平为 string[]。
 */
export const brainDomainsAtom = atom<string[] | undefined>(undefined);

// module 级 inflight：多消费者同时 mount 时只发一次 getAllDomains 请求。
let domainsInflight: Promise<void> | null = null;

/**
 * 读取 Brain domains。首次自动 fetch（跨消费者 inflight 去重）。
 * 失败时设空数组（避免无限重试；extractionComplete reset 后可重 fetch）。
 */
export function useBrainDomains(): { domains: string[]; loading: boolean } {
  const data = useAtomValue(brainDomainsAtom);
  const setData = useSetAtom(brainDomainsAtom);
  useEffect(() => {
    if (data !== undefined) return;
    if (domainsInflight) return;
    domainsInflight = brainRequest<any[]>("brain.getAllDomains")
      .then((d) => {
        const mapped = (Array.isArray(d) ? d : []).map((x: any) =>
          x && typeof x === "object" ? (x.domain ?? String(x)) : String(x),
        );
        setData(mapped);
      })
      .catch((e) => {
        safeDebug("[Leadero] brain.getAllDomains failed: " + toErrorMessage(e));
        setData([]);
      })
      .finally(() => {
        domainsInflight = null;
      });
  }, [data, setData]);
  return { domains: data ?? [], loading: data === undefined };
}
