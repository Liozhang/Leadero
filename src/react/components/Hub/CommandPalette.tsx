/**
 * CommandPalette — ⌘K 命令面板（全局 overlay）。
 *
 * 设计文档 hub-design-spec.md：Search 从一级导航降级为 overlay；⌘K 随时可
 * 触达任何 Hub 功能区。面板列出全部命令（含从导航移除的 search），按语义
 * 模式分组（回顾/探索/行动/设置），支持过滤 + 键盘导航。
 *
 * 架构：镜像 ConfirmDialog 的 Provider 命令式模式——
 *   <CommandPaletteProvider onNavigate={handleSwitchFunc}>
 *     ...任意子组件经 useCommandPalette().open() 唤起...
 *   </CommandPaletteProvider>
 *
 * 复用：
 *   - useDialogFocus：打开时 focus trap + 关闭时还原焦点
 *   - SlashMenu 的匹配器（lowercase-includes）+ 键盘导航（capture-phase
 *     keydown + scrollIntoView）模式
 *   - .leadero-dialog-overlay（backdrop）+ 新 .hub-command-palette 容器
 *
 * 无 fuse.js 依赖：命令集仅 8 项，子串匹配足够。
 *
 * @module react/components/Hub/CommandPalette
 */

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { HubFunc } from "./hubTypes";
import { paletteCommands } from "./hubCommands";
import type { HubCommand, HubCommandGroupKey } from "./hubCommands";
import { getString } from "../../utils/locale";
import { focusSettingsSection } from "./settingsNavigation";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import EmptyState from "@/components/ui/EmptyState";

interface PaletteApi {
  open: () => void;
  close: () => void;
}

const PaletteContext = createContext<PaletteApi | null>(null);

/** 唤起/关闭命令面板。必须在 <CommandPaletteProvider> 内使用。 */
export function useCommandPalette(): PaletteApi {
  const api = useContext(PaletteContext);
  if (!api)
    throw new Error(
      "useCommandPalette must be used within <CommandPaletteProvider>",
    );
  return api;
}

// ---- 分组标题本地化 key（无标题组=设置总入口，不渲染标题） ----
const GROUP_LABEL: Record<HubCommandGroupKey, string> = {
  "hub-nav-mode-review": "hub-nav-mode-review",
  "hub-nav-mode-discover": "hub-nav-mode-discover",
  "hub-nav-mode-work": "hub-nav-mode-work",
  // UX-M20：设置分区命令的分组标题，复用 hub-tab-settings
  "hub-tab-settings": "hub-tab-settings",
};

/** 匹配：命令 label（已本地化）或分组标题（已本地化）含查询串。 */
function commandMatches(
  label: string,
  groupLabel: string | undefined,
  q: string,
): boolean {
  const ql = q.toLowerCase();
  if (label.toLowerCase().includes(ql)) return true;
  if (groupLabel && groupLabel.toLowerCase().includes(ql)) return true;
  return false;
}

interface FlatItem {
  cmd: HubCommand;
  label: string;
  groupLabel: string | undefined;
}

export interface CommandPaletteProviderProps {
  onNavigate: (func: HubFunc) => void;
  onAction?: (action: string) => void;
  children: React.ReactNode;
}

export function CommandPaletteProvider({
  onNavigate,
  onAction,
  children,
}: CommandPaletteProviderProps): React.ReactElement {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const onNavigateRef = useRef(onNavigate);
  onNavigateRef.current = onNavigate;
  const onActionRef = useRef(onAction);
  onActionRef.current = onAction;

  const openPalette = useCallback(() => {
    setQuery("");
    setOpen(true);
  }, []);
  const closePalette = useCallback(() => setOpen(false), []);

  const value = useMemo<PaletteApi>(
    () => ({ open: openPalette, close: closePalette }),
    [openPalette, closePalette],
  );

  const handleSelect = useCallback(
    (func: HubFunc, settingsSectionId?: string, action?: string) => {
      closePalette();
      if (action) {
        onActionRef.current?.(action);
      } else {
        onNavigateRef.current(func);
        // UX-M20：设置分区命令——切到 settings 后深链激活对应分区。
        // focusSettingsSection 与切换顺序无关（listener + pending 槽位双保险，
        // 见 settingsNavigation 注释）。
        if (func === "settings" && settingsSectionId) {
          focusSettingsSection(settingsSectionId);
        }
      }
    },
    [closePalette],
  );

  return (
    <PaletteContext.Provider value={value}>
      {children}
      {open && (
        <CommandPaletteOverlay
          query={query}
          onQueryChange={setQuery}
          onSelect={handleSelect}
          onClose={closePalette}
        />
      )}
    </PaletteContext.Provider>
  );
}

interface CommandPaletteOverlayProps {
  query: string;
  onQueryChange: (q: string) => void;
  onSelect: (func: HubFunc, settingsSectionId?: string, action?: string) => void;
  onClose: () => void;
}

function CommandPaletteOverlay({
  query,
  onQueryChange,
  onSelect,
  onClose,
}: CommandPaletteOverlayProps): React.ReactElement {
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  // 分组 → 扁平可选项（保留分组顺序）
  const { groups, flatItems } = useMemo(() => {
    const allGroups = paletteCommands();
    const out: { labelKey?: HubCommandGroupKey; items: FlatItem[] }[] = [];
    const flat: FlatItem[] = [];
    for (const g of allGroups) {
      const groupLabel = g.labelKey
        ? getString(GROUP_LABEL[g.labelKey])
        : undefined;
      const items: FlatItem[] = g.items.map((cmd) => {
        const it: FlatItem = {
          cmd,
          label: getString(cmd.labelKey),
          groupLabel,
        };
        flat.push(it);
        return it;
      });
      out.push({ labelKey: g.labelKey, items });
    }
    return { groups: out, flatItems: flat };
  }, []);

  // 过滤后的扁平项（用于键盘导航焦点索引）
  const filtered = useMemo(() => {
    const q = query.trim();
    if (!q) return flatItems;
    return flatItems.filter((it) => commandMatches(it.label, it.groupLabel, q));
  }, [query, flatItems]);

  const [focusedIndex, setFocusedIndex] = useState(0);
  const focusedRef = useRef(0);

  // 查询变化时重置焦点到首项
  useEffect(() => {
    focusedRef.current = 0;
    setFocusedIndex(0);
  }, [query]);

  // 聚焦 input（Base UI Dialog modal 会自动聚焦首个可聚焦元素，
  // 但命令面板要求焦点落在 input 而非首个按钮，故显式聚焦兜底）。
  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  // 列表键盘导航：ArrowUp/Down/Enter（Escape 由 Base UI Dialog modal 接管，
  // 自动触发 onOpenChange(false) → onClose）。
  // 用 capture 阶段监听，确保在 Base UI focus trap 之前拿到事件。
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      const items = filtered;
      switch (e.key) {
        case "ArrowDown":
          e.preventDefault();
          e.stopPropagation();
          focusedRef.current = items.length
            ? Math.min(focusedRef.current + 1, items.length - 1)
            : 0;
          setFocusedIndex(focusedRef.current);
          break;
        case "ArrowUp":
          e.preventDefault();
          e.stopPropagation();
          focusedRef.current = items.length
            ? Math.max(focusedRef.current - 1, 0)
            : 0;
          setFocusedIndex(focusedRef.current);
          break;
        case "Enter":
          e.preventDefault();
          e.stopPropagation();
          if (items[focusedRef.current]) {
            const cmd = items[focusedRef.current].cmd;
            onSelectRef.current(cmd.func, cmd.settingsSectionId);
          }
          break;
      }
    }
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [filtered]);

  // 焦点项滚入视口（选择器必须限定 ="true"：非焦点项也渲染 data-focused="false"，
  // 裸 [data-focused] 恒命中第 0 项——曾致滚轮滚动被 onMouseEnter 焦点变更
  // 触发 scrollIntoView(第0项) 拉回顶端，键盘导航同样滚不对）
  useEffect(() => {
    const el = listRef.current?.querySelector('[data-focused="true"]');
    el?.scrollIntoView({ block: "nearest" });
  }, [focusedIndex]);

  // 过滤后分组（带扁平索引），用 useMemo 保持纯函数——避免渲染时 mutate。
  // idx 是键盘导航用的连续索引，与 filtered 数组顺序一致。
  const filteredGroups = useMemo(() => {
    const idxByItem = new Map<FlatItem, number>();
    filtered.forEach((it, i) => idxByItem.set(it, i));
    return groups
      .map((group) => ({
        labelKey: group.labelKey,
        items: group.items
          .filter((it) => idxByItem.has(it))
          .map((it) => ({ it, idx: idxByItem.get(it)! })),
      }))
      .filter((g) => g.items.length > 0);
  }, [filtered, groups]);

  // Base UI Dialog modal：open=true 时自动 focus trap + scroll lock + Escape 关闭。
  // onOpenChange(false) 即 onClose（Escape / 点击 Backdrop 均触发）。
  const handleOpenChange = useCallback(
    (nextOpen: boolean) => {
      if (!nextOpen) onClose();
    },
    [onClose],
  );

  return (
    <Dialog open onOpenChange={handleOpenChange} modal>
      <DialogContent
        className="hub-command-palette"
        showCloseButton={false}
        ariaLabel={getString("hub-palette-aria-label")}
      >
        <div className="py-[var(--space-3)] px-[var(--space-4)] border-b border-[var(--hub-hairline)] shrink-0">
          <Input
            ref={inputRef}
            type="text"
            className="w-full h-auto px-0 py-0 bg-transparent border-none shadow-none text-[color:var(--text-primary)] placeholder:text-[color:var(--text-tertiary)] focus-visible:ring-0 focus-visible:border-none"
            placeholder={getString("hub-palette-placeholder")}
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            autoComplete="off"
            spellCheck={false}
            role="combobox"
            aria-expanded="true"
            aria-controls="hub-palette-list"
            aria-activedescendant={
              filtered[focusedIndex]
                ? `hub-palette-opt-${focusedIndex}`
                : undefined
            }
          />
        </div>

        <div
          className="flex-1 overflow-y-auto [scrollbar-width:thin] py-[var(--space-1-5)]"
          id="hub-palette-list"
          ref={listRef}
          role="listbox"
          aria-label={getString("hub-palette-aria-label")}
        >
          {filtered.length === 0 ? (
            <EmptyState
              className="usage-empty-compact"
              desc={getString("hub-palette-empty")}
            />
          ) : (
            filteredGroups.map((group) => (
              <div
                className="py-[var(--space-1)] border-t border-[var(--hub-row-divider)] first:border-t-0"
                key={group.labelKey ?? "tail"}
              >
                {group.labelKey && (
                  <div className="hub-overline pt-[var(--space-1-5)] px-[var(--space-4)] pb-[var(--space-1)]">
                    {getString(GROUP_LABEL[group.labelKey])}
                  </div>
                )}
                {group.items.map(({ it, idx }) => {
                  const Icon = it.cmd.icon;
                  const isFocused = idx === focusedIndex;
                  const optionId = `hub-palette-opt-${idx}`;
                  return (
                    /* v1.53 审计批 B3：视觉规则提取至 .hub-palette-option（theme.css）；
                       className 里 group 必须保留——子图标依赖 group-hover/group-data 修饰符 */
                    <div
                      id={optionId}
                      key={it.cmd.settingsSectionId ?? it.cmd.func}
                      className="group flex items-center hub-palette-option"
                      data-focused={isFocused}
                      role="option"
                      aria-selected={isFocused}
                      onClick={() =>
                        onSelect(
                        it.cmd.func,
                        it.cmd.settingsSectionId,
                        it.cmd.action,
                      )
                      }
                      onMouseEnter={() => {
                        focusedRef.current = idx;
                        setFocusedIndex(idx);
                      }}
                    >
                      <Icon className="w-[var(--icon-md)] h-[var(--icon-md)] shrink-0 opacity-[var(--opacity-secondary)] group-hover:opacity-100 group-data-[focused=true]:opacity-100" />
                      <span className="flex-1 whitespace-nowrap overflow-hidden text-ellipsis">
                        {it.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            ))
          )}
        </div>

        {/* v1.62 用户裁决：页脚条目间距 6→14px(--space-3-5)、内距对齐原型 8/14（.palette-foot 法值） */}
        <div className="flex items-center gap-[var(--space-3-5)] py-[var(--space-2)] px-[var(--space-3-5)] border-t border-[var(--hub-hairline)] [font:var(--ui-font-caption)] text-[color:var(--text-tertiary)] shrink-0">
          <kbd className="inline-flex items-center justify-center min-w-[var(--space-5)] h-[var(--space-5)] px-[var(--space-1)] rounded-[var(--radius)] border border-[var(--border-subtle)] font-[family-name:var(--font-mono)] text-[length:var(--text-3xs)] font-semibold text-[color:var(--text-secondary)]">
            ↑↓
          </kbd>
          <span>{getString("hub-palette-navigate")}</span>
          <kbd className="inline-flex items-center justify-center min-w-[var(--space-5)] h-[var(--space-5)] px-[var(--space-1)] rounded-[var(--radius)] border border-[var(--border-subtle)] font-[family-name:var(--font-mono)] text-[length:var(--text-3xs)] font-semibold text-[color:var(--text-secondary)]">
            ↵
          </kbd>
          <span>{getString("hub-palette-select")}</span>
          <kbd className="inline-flex items-center justify-center min-w-[var(--space-5)] h-[var(--space-5)] px-[var(--space-1)] rounded-[var(--radius)] border border-[var(--border-subtle)] font-[family-name:var(--font-mono)] text-[length:var(--text-3xs)] font-semibold text-[color:var(--text-secondary)]">
            esc
          </kbd>
          <span>{getString("common-cancel")}</span>
          <span className="ml-auto">{getString("hub-palette-hint")}</span>
        </div>
      </DialogContent>
    </Dialog>
  );
}
