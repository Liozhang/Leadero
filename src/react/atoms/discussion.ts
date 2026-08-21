import { atom } from "jotai";

/**
 * 讨论室深链 seed（融合 Stage 2 T2.1/T2.2）。
 *
 * 写入方：HubRoot 的 hub.setActiveTab 消费器（payload.seedSessionId，由
 * hub.open 桥方法 → HubWindowBridge.setActiveTab(tab, …, seedSessionId) 发出）。
 * 消费方：DiscussPane 激活时读取并跳转到指定会话，随后清空（一次性语义，
 * 同 researchSeed 的「传给 Pane 后立即清空」约定）。
 *
 * 用 atom 而非 prop 穿透：HubRoot → HubShellV2 → HubMainArea → DiscussPane
 * 四层只为一个可选值，且 keep-alive 懒挂载下 seed 需要跨「尚未挂载」存活。
 */
export const discussSeedAtom = atom<string | null>(null);
