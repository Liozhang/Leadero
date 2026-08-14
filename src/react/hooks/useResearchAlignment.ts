/**
 * useResearchAlignment — /research 前置对齐访谈状态机（从 useSessionManager 抽出）。
 *
 * `/research <topic>` 触发多轮 Q&A 访谈：assistant 逐题推送 RESEARCH_TREE 的问题，
 * 用户后续普通消息被 routeMessage 截获记录为答案；答完 buildAlignment 生成结构化
 * 对齐结果后 researchStart。规则：
 *   - 对齐进行中再次 `/research` = 跳过剩余问题直接开始
 *   - 无 topic 的 `/research` = 展示暂停中的 research 会话（showPausedResearchRef）
 *
 * 自持 alignmentRef（mutable state），不再与 useSessionManager 的会话重置逻辑耦合。
 */

import { useCallback, useRef } from "react";
import { getString } from "../utils/locale";
import { sendToBackend } from "../utils/bridge";
import { getStore } from "../store";
import { researchStateAtom } from "../atoms/research";
import { RESEARCH_TREE } from "../../core/grill/questionTrees";
import type { ChatMessage } from "../../types/chat";
import type { LeaderoAPI } from "../../bridge/types";

export interface UseResearchAlignmentProps {
  activeSession: string;
  activeSoul: string;
  api: LeaderoAPI | null;
  setMessages: React.Dispatch<React.SetStateAction<ChatMessage[]>>;
  showPausedResearchRef?: React.MutableRefObject<() => void>;
}

export interface ResearchAlignmentHandle {
  /** /research 命令入口（含无参时展示暂停 research） */
  handleCommand: (arg: string) => void;
  /** 对齐流程中路由普通消息；返回 true 表示已被访谈消费 */
  routeMessage: (text: string) => boolean;
  /** 会话切换时重置（稳定引用，可安全放入 effect deps） */
  reset: () => void;
}

interface AlignmentState {
  active: boolean;
  topic: string;
  stepIndex: number;
  answers: Record<string, string>;
}

/** Build structured alignment output from a completed interview */
function buildAlignment(state: {
  topic: string;
  answers: Record<string, string>;
  tree: typeof RESEARCH_TREE;
}): Record<string, any> {
  const qaPairs = state.tree.steps.map((step) => ({
    id: step.id,
    question: step.question,
    answer: state.answers[step.id] || "",
    recommendedAnswer: step.recommendedAnswer,
  }));

  const summaryLines = qaPairs.map((qa, i) => {
    const snippet =
      qa.answer.length > 120 ? qa.answer.slice(0, 120) + "..." : qa.answer;
    return `${i + 1}. ${qa.question}\n   Answer: ${snippet}`;
  });

  return {
    topic: state.topic,
    qaPairs,
    summary: summaryLines.join("\n\n"),
    completedAt: Date.now(),
  };
}

export function useResearchAlignment(
  props: UseResearchAlignmentProps,
): ResearchAlignmentHandle {
  // Refs capture the latest props so handleCommand/routeMessage stay stable.
  const stateRef = useRef<AlignmentState | null>(null);
  const propsRef = useRef(props);
  propsRef.current = props;

  const startResearch = useCallback((topic: string, alignment?: Record<string, any>) => {
    sendToBackend("researchStart", {
      config: {
        question: topic,
        ...(alignment ? { topicName: topic, params: { alignment } } : {}),
      } as any,
      sessionId: propsRef.current.activeSession,
    });
  }, []);

  const pushQuestion = useCallback((index: number) => {
    const { api, activeSession, activeSoul, setMessages } = propsRef.current;
    const step = RESEARCH_TREE.steps[index];
    if (!step || !api) return;
    const questionText = `Q${index + 1}: ${step.question}\n\nRecommended answer: ${step.recommendedAnswer}`;
    api.chat
      .addMessage(activeSession, activeSoul, "assistant", questionText)
      .then((msg) => setMessages((prev) => [...prev, msg]))
      .catch(() => {
        /* question push best-effort */
      });
  }, []);

  const handleCommand = useCallback((arg: string) => {
    const state = stateRef.current;
    const p = propsRef.current;

    // Alignment already active — /research acts as "skip alignment"
    if (state?.active) {
      stateRef.current = null;
      getStore().set(researchStateAtom, {
        phase: "executing",
        question: state.topic,
      });
      startResearch(state.topic);
      return;
    }

    if (arg) {
      // Initialize alignment state and push Q1
      stateRef.current = {
        active: true,
        topic: arg,
        stepIndex: 0,
        answers: {},
      };
      pushQuestion(0);
    } else {
      // Call showPausedResearch via ref (set by useResearchWorkflow)
      p.showPausedResearchRef?.current();
    }
  }, [pushQuestion, startResearch]);

  const routeMessage = useCallback((text: string): boolean => {
    const state = stateRef.current;
    const { activeSession } = propsRef.current;
    if (!state?.active || !propsRef.current.api) return false;

    const tree = RESEARCH_TREE;
    const currentStep = tree.steps[state.stepIndex];
    if (!currentStep) return false;

    // Record answer for the current question
    state.answers[currentStep.id] = text;
    state.stepIndex += 1;

    const nextIndex = state.stepIndex;
    if (nextIndex < tree.steps.length) {
      pushQuestion(nextIndex);
    } else {
      // Alignment complete — build structured output and start research
      const alignment = buildAlignment({
        topic: state.topic,
        answers: state.answers,
        tree,
      });
      stateRef.current = null;

      getStore().set(researchStateAtom, {
        phase: "executing",
        question: state.topic,
      });
      sendToBackend("researchStart", {
        config: {
          question: state.topic,
          topicName: state.topic,
          params: { alignment },
        } as any,
        sessionId: activeSession,
      });
    }
    return true;
  }, [pushQuestion]);

  const reset = useCallback(() => {
    stateRef.current = null;
  }, []);

  return { handleCommand, routeMessage, reset };
}
