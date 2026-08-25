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
 * 必须走 shortcuts.updateKey/resetOne/resetAll bridge（不能裸 setPrefDynamic)，
 * 因为键盘 handler 读的是 ShortcutManager 单例内存，pref 直接写不生效。
 *
 * 注：某些组合键被浏览器拦截（如 Ctrl+W 关标签页、Ctrl+N 新窗口)，用户按这些
 * 组合时 capture 收不到 keydown——这是浏览器限制，UI 上标注提示。
 */
import { Card } from "@/components/ui/card";
import { LoadingState } from "@/components/ui/LoadingState";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { getString } from "../../../../utils/locale";
import { RefreshIconSvg } from "../../../../utils/icons";
import { ICON } from "../../../../utils/iconSizes";
import ErrorBoundary from "@/components/ui/ErrorBoundary";
import { SettingsSectionHeader } from "../shared/SectionHeader";
import { Spinner } from "@/components/ui/Spinner";
import EmptyState from "@/components/ui/EmptyState";
import { hubRequest } from "../../../../utils/hubBridge";
import { toErrorMessage } from "../../../../utils/error";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/Toast";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import Button from "@/components/ui/button";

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
  if (!combo) return getString("hub-settings-shortcut-not-set");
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

/** 把 KeyboardEvent 解析为 "control,shift,c" 格式（ShortcutManager 兼容)。 */
function eventToCombo(e: KeyboardEvent): string | null {
  // 单纯 modifier 不算
  const modifierKeys = ["Control", "Shift", "Alt", "Meta"];
  if (modifierKeys.includes(e.key)) return null;
  // Escape 取消（外层处理)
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

  const visibleShortcuts = useMemo(() => {
    return shortcuts;
  }, [shortcuts]);

  const refresh = useCallback(async () => {
    try {
      const list = await hubRequest<ShortcutRow[]>("shortcuts.list");
      setShortcuts(list ?? []);
    } catch (e) {
      toast.error(toErrorMessage(e, getString("ux3-settings-load-failed")));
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
        toast.error(toErrorMessage(e, getString("hub-settings-save-failed")));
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
        toast.error(toErrorMessage(e, getString("ux3-settings-reset-failed")));
      }
    },
    [refresh, toast],
  );

  // 稳定 callback（避免 modal 每次 effect 重订阅 window keydown)。
  // 注意：editing 在闭包内引用，所以 deps 必须含 editing —— editing 变时 modal 会重新打开，
  // 反而需要重新订阅；这正是想要的（modal 重开 → 新 shortcut context → 新订阅)。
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
    // 标题与正文此前用同一个 key（标题=正文)，拆成专用 title + 说明后果的 message（修 UX-L12)
    const ok = await confirm({
      title: getString("hub-settings-shortcuts-reset-title"),
      message: getString("hub-settings-shortcuts-reset-message"),
      danger: true,
    });
    if (!ok) return;
    try {
      await hubRequest("shortcuts.resetAll");
      await refresh();
      toast.success(getString("hub-settings-saved"));
    } catch (e) {
      toast.error(toErrorMessage(e, getString("hub-settings-shortcut-reset-failed")));
    }
  }, [confirm, refresh, toast]);

  const grouped = useMemo(() => {
    const source = visibleShortcuts;
    const map = new Map<string, ShortcutRow[]>();
    for (const s of source) {
      const cat = s.category || "other";
      if (!map.has(cat)) map.set(cat, []);
      map.get(cat)!.push(s);
    }
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [visibleShortcuts]);

  return (
    <ErrorBoundary>
      <section className="hub-settings-view hub-settings-shortcuts">
        <SettingsSectionHeader
          title={getString("hub-settings-section-shortcuts")}
          desc={getString("hub-settings-desc-shortcuts")}
        >
          <Button
            variant="ghost"
            size="sm"
            onClick={handleResetAll}
            disabled={loading}
          >
            {getString("hub-settings-reset-to-default")}
          </Button>
        </SettingsSectionHeader>

        <Card className="hub-settings-card">
          <div className="hub-settings-card-body">
            {loading ? (
              <LoadingState />
            ) : grouped.length === 0 ? (
              /* v1.52 S6：双空分支合并（两条件渲染同一文案）+ EmptyState 收编 */
              <EmptyState
                className="usage-empty-compact"
                desc={getString("hub-settings-no-shortcuts")}
              />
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
                        <span className="hub-shortcut-key">{formatKey(s.currentKey)}</span>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setEditing(s)}
                        >
                          {getString("hub-settings-shortcut-edit")}
                        </Button>
                        {!isDefault && (
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => handleResetOne(s.id)}
                            tooltip={getString("hub-settings-reset-to-default")}
                            aria-label={getString(
                              "hub-settings-reset-to-default",
                            )}
                          >
                            <RefreshIconSvg size={ICON.sm} />
                          </Button>
                        )}
                      </div>
                    );
                  })}
                </div>
              ))
            )}
          </div>
        </Card>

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
 * Escape 取消；Enter 保留当前；其它任意键即捕获（含 modifier 单击则等待主键)。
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
    <Dialog
      open
      modal
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        className="hub-shortcut-capture-modal"
        ariaLabel={shortcut.name}
      >
        <div className="hub-shortcut-capture-title">{shortcut.name}</div>
        <div className="hub-shortcut-capture-prompt">
          {captured ? (
            /* 原型 dlg-capture cap-combo 制式：逐键 kbd 大号组合，+ 连接 */
            <span className="flex items-center justify-center gap-[var(--space-2)]">
              {formatKey(captured)
                .split("+")
                .map((k, i, arr) => (
                  <React.Fragment key={i}>
                    <kbd className="inline-flex items-center justify-center min-h-[var(--space-6)] px-[var(--space-2-5)] rounded-[var(--radius-sm)] border border-[var(--border-subtle)] font-[family-name:var(--font-mono)] text-[length:var(--text-md)] font-semibold text-[color:var(--text-primary)]">
                      {k}
                    </kbd>
                    {i < arr.length - 1 && (
                      <span className="text-[color:var(--text-tertiary)]">+</span>
                    )}
                  </React.Fragment>
                ))}
            </span>
          ) : (
            getString("hub-settings-shortcut-capture-prompt")
          )}
        </div>
        <div className="hub-shortcut-capture-hint">
          {getString("hub-settings-shortcut-capture-hint")}
        </div>
        <div className="hub-shortcut-capture-actions">
          <Button variant="ghost" size="sm" onClick={onClose}>
            {getString("hub-settings-shortcut-cancel")}
          </Button>
          <Button
            variant="default"
            size="sm"
            onClick={() => captured && onSave(captured)}
            disabled={!captured}
          >
            {getString("hub-settings-save")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
