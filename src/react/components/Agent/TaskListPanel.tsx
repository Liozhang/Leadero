/**
 * TaskListPanel — 子 agent 任务列表面板（容器组件）。
 *
 * 数据流：
 *   iframe 模式：
 *     - 初次 + 定时轮询 api.tasks.list()（走 PostMessage RPC）
 *     - 实时更新通过 progress channel 的 tasks_update 事件触发立即刷新
 *       （subscribeTaskRegistryToBridge 在主进程侧 forward TaskRegistry 事件）
 *   Legacy 模式：
 *     - api.tasks.subscribe(callback) 直接订阅 TaskRegistry 事件
 *     - 收到事件后调用 api.tasks.list() 拉最新快照
 *
 * 子组件错误不污染父级：所有数据访问 try/catch，错误限于本组件的 error 态。
 *
 * 只渲染任务卡片（TaskCard），不显示消息文本。
 */

import { useEffect, useRef, useState } from "react";
import { useLeaderoAPI } from "../../hooks/useLeaderoAPI";
import { runningInIframe } from "../../utils/bridge";
import { getString } from "../../utils/locale";
import { TaskCard } from "./TaskCard";
import ErrorBanner from "@/components/ui/ErrorBanner";
import type { SubAgentTaskState } from "../../../core/agent/TaskState";

// ── 可测纯函数（提取出来便于单元测试，不依赖 React） ──

/** 按 createdAt 升序排序（最早创建的在前），返回新数组不修改输入 */
export function sortTasksByCreatedAt(
  tasks: SubAgentTaskState[],
): SubAgentTaskState[] {
  return [...tasks].sort((a, b) => a.createdAt - b.createdAt);
}

/** 按 parentSessionId 过滤；sessionId === null 时返回全部 */
export function filterTasksBySession(
  tasks: SubAgentTaskState[],
  sessionId: string | null,
): SubAgentTaskState[] {
  if (sessionId === null) return tasks;
  return tasks.filter((t) => t.parentSessionId === sessionId);
}

interface TaskListPanelProps {
  /** 只显示指定 parentSessionId 的任务；null = 显示全部 */
  parentSessionId?: string | null;
  /** 最大显示任务数（取最近 maxTasks 条，防止超长列表） */
  maxTasks?: number;
  /** true 时若任务列表为空则返回 null（不渲染 header/empty 提示）。
   *  用于主 UI 内嵌场景，避免空占位破坏紧凑布局。默认 false（保持原行为）。 */
  hideWhenEmpty?: boolean;
}

const DEFAULT_MAX_TASKS = 50;

/** iframe 模式下 progress channel 推送的 tasks_update 事件间隔不定，
 *  此值作为兜底轮询周期保证 UI 最终一致；过低会浪费 RPC，过高延迟感差。 */
const IFETCH_POLL_INTERVAL_MS = 2000;

/** 终态任务自动 evict 延迟。UX-M27: 原来 60s 太短 — 鼠标扫过列表即标记
 *  notified 并开始倒计时，用户阅读中途卡片就 fade-out 消失。延长到 10 分钟，
 *  并在 hover 期间暂停该卡片的 evict 计时（见 hoveredTaskIdRef）。 */
const EVICT_DELAY_MS = 600_000;
/** evict 扫描间隔（30s 一次足够，不需要每秒扫）。 */
const EVICT_SCAN_INTERVAL_MS = 30_000;

export function TaskListPanel({
  parentSessionId = null,
  maxTasks = DEFAULT_MAX_TASKS,
  hideWhenEmpty = false,
}: TaskListPanelProps = {}) {
  const api = useLeaderoAPI();
  const [tasks, setTasks] = useState<SubAgentTaskState[]>([]);
  const [error, setError] = useState<string | null>(null);
  // 已 evict 的 task ID（终态 + notified + 超过 EVICT_DELAY_MS 后加入）
  const [evictedIds, setEvictedIds] = useState<Set<string>>(new Set());
  // 正在 evict 过渡（fade-out 动画期间）的 task ID
  const [evictingIds, setEvictingIds] = useState<Set<string>>(new Set());
  // evict 动画 setTimeout 句柄，cleanup 时需 clearTimeout 防止卸载后 setState
  const evictTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // UX-M27: 当前 hover 的任务 ID — evict 扫描跳过它（阅读中不驱逐）。
  // 用 ref 而非 state：只影响定时器扫描，无需触发重渲染。
  const hoveredTaskIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!api) return;

    let cancelled = false;
    let unsubscribe: (() => void) | null = null;
    let pollTimer: ReturnType<typeof setInterval> | null = null;

    // 子组件错误不污染父级：try/catch 包裹订阅过程
    try {
      /** 从 api.tasks.list 拉最新快照写入 state。错误限于本组件 error 态。 */
      const refresh = async () => {
        try {
          if (!api.tasks?.list) return;
          // tasks.list() 返回 SubAgentTaskState[] 直接数组（非 { tasks }）
          const list = await api.tasks.list();
          if (cancelled) return;
          setTasks(Array.isArray(list) ? list : []);
          setError(null); // 无条件清错，避免闭包 stale error
        } catch (e: any) {
          if (!cancelled)
            setError(e?.message ?? getString("ux3-task-load-failed"));
        }
      };

      void refresh();

      if (runningInIframe()) {
        // iframe 模式：tasks_update 通过 progress channel 推送
        // （subscribeTaskRegistryToBridge 在 ChatWindowBridge/SidebarBridge
        //  中订阅 TaskRegistry，forward 为 progress 事件）
        // bridge.on 可用时使用推送模式（无轮询）；不可用时回退到定时轮询。
        const bridge = (window as any).__bridge as
          | { on?: (ch: string, cb: (e: any) => void) => () => void }
          | undefined;
        if (bridge && typeof bridge.on === "function") {
          // 推送模式：progress channel 可靠，无需轮询
          unsubscribe = bridge.on("progress", (event: any) => {
            const detail = (event as any)?.detail ?? event;
            if (detail?.type === "tasks_update" && !cancelled) {
              void refresh();
            }
          });
        } else {
          // 兜底：bridge 不可用时轮询
          pollTimer = setInterval(() => {
            if (!cancelled) void refresh();
          }, IFETCH_POLL_INTERVAL_MS);
        }
      } else if (api.tasks?.subscribe) {
        // Legacy 模式：直接订阅 TaskRegistry 事件流
        unsubscribe = api.tasks.subscribe(() => {
          if (!cancelled) void refresh();
        });
      }

      return () => {
        cancelled = true;
        if (pollTimer) clearInterval(pollTimer);
        if (unsubscribe) {
          try {
            unsubscribe();
          } catch (e) {
            Zotero.debug("[Leadero] src\react\components\Agent\TaskListPanel: " + e);
            /* ignore: best-effort cleanup */
          }
        }
      };
    } catch (e: any) {
      setError(e?.message ?? getString("ux3-task-load-failed"));
      return () => {
        cancelled = true;
        if (pollTimer) clearInterval(pollTimer);
        if (unsubscribe) {
          try {
            unsubscribe();
          } catch (e) {
            Zotero.debug("[Leadero] src\react\components\Agent\TaskListPanel: " + e);
            /* ignore */
          }
        }
      };
    }
    // api ref stable from useLeaderoAPI memo; error reset handled inside refresh
  }, [api]);

  // 自动 evict：扫描终态 + notified + 超 EVICT_DELAY_MS 的任务
  useEffect(() => {
    const scan = () => {
      const now = Date.now();
      const toEvict: string[] = [];
      for (const t of tasks) {
        if (evictedIds.has(t.id)) continue;
        const isTerminal =
          t.status === "completed" ||
          t.status === "failed" ||
          t.status === "cancelled";
        // 仅 notified===true 的终态任务才 evict（unread 任务保留给用户看）
        if (
          isTerminal &&
          t.notified === true &&
          now - t.updatedAt > EVICT_DELAY_MS
        ) {
          // UX-M27: hover 中的卡片暂停驱逐（用户正在阅读）
          if (t.id === hoveredTaskIdRef.current) continue;
          toEvict.push(t.id);
        }
      }
      if (toEvict.length > 0) {
        // 先触发 fade-out 动画
        setEvictingIds((prev) => {
          const next = new Set(prev);
          for (const id of toEvict) next.add(id);
          return next;
        });
        // 动画结束后真正移除（300ms 与 CSS transition 对齐）
        // 用 ref 持有句柄，cleanup 时 clearTimeout 防止卸载后 setState
        if (evictTimeoutRef.current) clearTimeout(evictTimeoutRef.current);
        evictTimeoutRef.current = setTimeout(() => {
          setEvictedIds((prev) => {
            const next = new Set(prev);
            for (const id of toEvict) next.add(id);
            return next;
          });
          setEvictingIds((prev) => {
            const next = new Set(prev);
            for (const id of toEvict) next.delete(id);
            return next;
          });
          evictTimeoutRef.current = null;
        }, 300);
      }
    };
    const timer = setInterval(scan, EVICT_SCAN_INTERVAL_MS);
    return () => {
      clearInterval(timer);
      if (evictTimeoutRef.current) {
        clearTimeout(evictTimeoutRef.current);
        evictTimeoutRef.current = null;
      }
    };
  }, [tasks, evictedIds]);

  // 用户操作：取消任务
  const handleCancelTask = async (taskId: string) => {
    try {
      if (!api?.tasks?.cancel) return;
      const result = await api.tasks.cancel(taskId);
      if (!result.cancelled && result.reason) {
        // 取消失败：setError 显示原因（不阻塞用户继续操作）
        setError(result.reason);
      }
    } catch (e: any) {
      setError(e?.message ?? getString("ux3-task-cancel-failed"));
    }
  };

  // 用户操作：标记已读（hover 终态任务时触发）
  const handleMarkNotified = async (taskId: string) => {
    try {
      if (!api?.tasks?.markNotified) return;
      await api.tasks.markNotified(taskId);
      // 乐观更新本地 state（避免等 RPC 往返才看到 dot 消失）
      setTasks((prev) =>
        prev.map((t) => (t.id === taskId ? { ...t, notified: true } : t)),
      );
    } catch (e) {
      Zotero.debug("[Leadero] src\react\components\Agent\TaskListPanel: " + e);
      /* best-effort: 失败不影响主流程 */
    }
  };

  const visible = sortTasksByCreatedAt(
    filterTasksBySession(
      tasks.filter((t) => !evictedIds.has(t.id)),
      parentSessionId,
    ),
  ).slice(-maxTasks);

  // 主 UI 内嵌场景：无任务且无错误时不占位
  if (hideWhenEmpty && visible.length === 0 && !error) return null;

  return (
    <div
      className="bg-[var(--material-sidepane)] rounded-[var(--radius-lg)] p-[var(--space-3)] mx-[var(--space-2)] mt-[var(--space-1-5)]"
      role="list"
      aria-label={getString("multi-agent-task-list-title")}
    >
      <div className="flex items-center justify-between mb-[var(--space-2)]">
        <h3 className="m-0 text-[length:var(--text-base)] font-semibold text-[color:var(--fill-primary)]">
          {getString("multi-agent-task-list-title")}
        </h3>
        {visible.length > 0 && (
          <span className="text-[length:var(--text-xs)] text-[color:var(--fill-secondary)] px-[var(--space-1-5)] py-[var(--space-0-5)] bg-[var(--fill-quinary)] rounded-[var(--radius-sm)]">
            {visible.length}
          </span>
        )}
      </div>

      {/* UX-M26: 错误条与任务列表并存 — 任一 RPC 失败（如取消失败）只显示
          顶部错误横幅，运行中/终态任务卡片照常渲染，不再整体替换列表。 */}
      {error && <ErrorBanner message={error} className="mb-[var(--space-2)]" />}

      {visible.length === 0 && !error ? (
        <div className="text-sm text-[color:var(--fill-secondary)] p-[var(--space-3)] text-center">
          {getString("multi-agent-task-list-empty")}
        </div>
      ) : (
        <div className="flex flex-col">
          {visible.map((task) => (
            <div
              key={task.id}
              onMouseEnter={() => {
                hoveredTaskIdRef.current = task.id;
              }}
              onMouseLeave={() => {
                if (hoveredTaskIdRef.current === task.id)
                  hoveredTaskIdRef.current = null;
              }}
            >
              <TaskCard
                task={task}
                onCancelTask={handleCancelTask}
                onMarkNotified={handleMarkNotified}
                evicting={evictingIds.has(task.id)}
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
