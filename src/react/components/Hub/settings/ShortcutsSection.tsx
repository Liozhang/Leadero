/**
 * ShortcutsSection — 18 个快捷键 + HTML keydown 捕获 modal。
 *
 * 关键设计：
 *  - 列表显示所有 customizable shortcuts，按 category 分组
 *  - 每行：name + 当前组合键 chip + [Edit] [Reset] 按钮
 *  - 点 [Edit] 打开 capture modal：自动 focus 一个全屏 overlay div，监听 keydown，
 *    解析 modifier + key → 拼成 "control,shift,c" 格式 → 调 shortcuts.updateKey
 *  - [Reset] 单独重置；[Reset all] 重置全部
 *
 * 必须走 shortcuts.updateKey/resetOne/resetAll bridge（不能裸 setPrefDynamic），
 * 因为键盘 handler 读的是 ShortcutManager 单例内存，pref 直接写不生效。
 *
 * 注：某些组合键被浏览器拦截（如 Ctrl+W 关标签页、Ctrl+N 新窗口），用户按这些
 * 组合时 capture 收不到 keydown——这是浏览器限制，UI 上标注提示。
 */
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { getString } from "../../../utils/locale";
import ErrorBoundary from "../../ui/ErrorBoundary";
import { EmptyState } from "../../ui/EmptyState";
import { Spinner } from "../../ui/Spinner";
import { Badge } from "../../ui/Badge";
import { hubRequest } from "../../../utils/hubBridge";
import { toErrorMessage } from "../../../utils/error";
import { useConfirm } from "../../ui/ConfirmDialog";
import { useToast } from "../../ui/Toast";

interface ShortcutRow {
  id: string;
  name: string;
  description?: string;
  category?: string;
  defaultKey: string;
  currentKey: string;
  enabled: boolean;
}

/** 把 "control,shift,c" 格式解析为人类可读："Ctrl+Shift+C" */
function formatKey(combo: string): string {
  if (!combo) return getString("hub-settings-shortcut-not-set") || "Not set";
  const parts = combo
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  const map: Record<string, string> = {
    control: "Ctrl",
    ctrl: "Ctrl",
    shift: "Shift",
    alt: "Alt",
    meta: "Meta",
    accel: "Ctrl",
  };
  return parts
    .map((p) => {
      if (p.length === 1) return p.toUpperCase();
      return map[p.toLowerCase()] || p;
    })
    .join("+");
}

/** 把 KeyboardEvent 解析为 "control,shift,c" 格式（ShortcutManager 兼容）。 */
function eventToCombo(e: KeyboardEvent): string | null {
  // 单纯 modifier 不算
  const modifierKeys = ["Control", "Shift", "Alt", "Meta"];
  if (modifierKeys.includes(e.key)) return null;
  // Escape 取消（外层处理）
  if (e.key === "Escape") return null;
  const parts: string[] = [];
  if (e.ctrlKey) parts.push("control");
  if (e.shiftKey) parts.push("shift");
  if (e.altKey) parts.push("alt");
  if (e.metaKey) parts.push("meta");
  parts.push(e.key.toLowerCase());
  return parts.join(",");
}

export function ShortcutsSection(): React.ReactElement {
  const [shortcuts, setShortcuts] = useState<ShortcutRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<ShortcutRow | null>(null);
  const toast = useToast();
  const confirm = useConfirm();

  const refresh = useCallback(async () => {
    try {
      const list = await hubRequest<ShortcutRow[]>("shortcuts.list");
      setShortcuts(list ?? []);
    } catch (e) {
      toast.error(toErrorMessage(e, "Load failed"));
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const handleSave = useCallback(
    async (id: string, newKey: string) => {
      try {
        await hubRequest("shortcuts.updateKey", { id, newKey });
        await refresh();
        toast.success(getString("hub-settings-saved"));
      } catch (e) {
        toast.error(toErrorMessage(e, "Save failed"));
      }
    },
    [refresh, toast],
  );

  const handleResetOne = useCallback(
    async (id: string) => {
      try {
        await hubRequest("shortcuts.resetOne", { id });
        await refresh();
        toast.success(getString("hub-settings-saved"));
      } catch (e) {
        toast.error(toErrorMessage(e, "Reset failed"));
      }
    },
    [refresh, toast],
  );

  // 稳定 callback（避免 modal 每次 effect 重订阅 window keydown）。
  // 注意：editing 在闭包内引用，所以 deps 必须含 editing —— editing 变时 modal 会重新打开，
  // 反而需要重新订阅；这正是想要的（modal 重开 → 新 shortcut context → 新订阅）。
  const handleCloseEdit = useCallback(() => setEditing(null), []);
  const handleSaveFromModal = useCallback(
    (newKey: string) => {
      if (!editing) return;
      handleSave(editing.id, newKey);
      setEditing(null);
    },
    [editing, handleSave],
  );

  const handleResetAll = useCallback(async () => {
    const ok = await confirm({
      title: getString("hub-settings-reset-to-default"),
      message: getString("hub-settings-reset-to-default"),
      danger: true,
    });
    if (!ok) return;
    try {
      await hubRequest("shortcuts.resetAll");
      await refresh();
      toast.success(getString("hub-settings-saved"));
    } catch (e) {
      toast.error(toErrorMessage(e, "Reset failed"));
    }
  }, [confirm, refresh, toast]);

  const grouped = useMemo(() => {
    const map = new Map<string, ShortcutRow[]>();
    for (const s of shortcuts) {
      const cat = s.category || "other";
      if (!map.has(cat)) map.set(cat, []);
      map.get(cat)!.push(s);
    }
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [shortcuts]);

  return (
    <ErrorBoundary>
      <section className="hub-settings-view hub-settings-shortcuts">
        <header className="hub-settings-view-header">
          <h2 className="hub-settings-view-title">
            {getString("hub-settings-section-shortcuts")}
          </h2>
          <button
            type="button"
            className="hub-settings-action-btn"
            onClick={handleResetAll}
            disabled={loading}
          >
            {getString("hub-settings-reset-to-default")}
          </button>
        </header>

        <div className="hub-settings-card">
          <div className="hub-settings-card-body">
            {loading ? (
              <EmptyState busy icon={<Spinner size={20} />} />
            ) : (
              grouped.map(([category, items]) => (
                <div className="hub-shortcuts-group" key={category}>
                  <div className="hub-shortcuts-group-label">{category}</div>
                  {items.map((s) => {
                    const isDefault = s.currentKey === s.defaultKey;
                    return (
                      <div className="hub-shortcut-row" key={s.id}>
                        <div className="hub-shortcut-info">
                          <span className="hub-shortcut-name">{s.name}</span>
                          {s.description && (
                            <span className="hub-shortcut-desc">
                              {s.description}
                            </span>
                          )}
                        </div>
                        <Badge tone={isDefault ? "neutral" : "brand"}>
                          {formatKey(s.currentKey)}
                        </Badge>
                        <button
                          type="button"
                          className="hub-settings-action-btn"
                          onClick={() => setEditing(s)}
                        >
                          {getString("hub-settings-shortcut-edit")}
                        </button>
                        {!isDefault && (
                          <button
                            type="button"
                            className="hub-settings-icon-btn"
                            onClick={() => handleResetOne(s.id)}
                            title={getString("hub-settings-reset-to-default")}
                          >
                            ↺
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              ))
            )}
          </div>
        </div>

        {editing && (
          <ShortcutCaptureModal
            shortcut={editing}
            onClose={handleCloseEdit}
            onSave={handleSaveFromModal}
          />
        )}
      </section>
    </ErrorBoundary>
  );
}

/**
 * ShortcutCaptureModal — 全屏 modal，按下任意组合键即捕获。
 * 用 div role="dialog" + auto-focus，监听 keydown，解析 modifier+key。
 * Escape 取消；Enter 保留当前；其它任意键即捕获（含 modifier 单击则等待主键）。
 */
function ShortcutCaptureModal({
  shortcut,
  onClose,
  onSave,
}: {
  shortcut: ShortcutRow;
  onClose: () => void;
  onSave: (newKey: string) => void;
}): React.ReactElement {
  const [captured, setCaptured] = useState<string | null>(null);

  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Escape") {
        onClose();
        return;
      }
      const combo = eventToCombo(e);
      if (combo) setCaptured(combo);
    },
    [onClose],
  );

  useEffect(() => {
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [handleKeyDown]);

  return (
    <div
      className="hub-shortcut-capture-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={shortcut.name}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="hub-shortcut-capture-modal">
        <div className="hub-shortcut-capture-title">{shortcut.name}</div>
        <div className="hub-shortcut-capture-prompt">
          {captured
            ? formatKey(captured)
            : getString("hub-settings-shortcut-capture-prompt")}
        </div>
        <div className="hub-shortcut-capture-hint">
          {getString("hub-settings-shortcut-capture-hint")}
        </div>
        <div className="hub-shortcut-capture-actions">
          <button
            type="button"
            className="hub-settings-action-btn"
            onClick={onClose}
          >
            {getString("hub-settings-shortcut-cancel")}
          </button>
          <button
            type="button"
            className="hub-settings-action-btn"
            onClick={() => captured && onSave(captured)}
            disabled={!captured}
          >
            {getString("hub-settings-saved")}
          </button>
        </div>
      </div>
    </div>
  );
}
