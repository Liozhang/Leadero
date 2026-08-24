/**
 * SettingsPane — Hub 设置功能区（Phase 1 起迁移自 Zotero 原生偏好面板)。
 *
 * ============ 重新设计（R1+) ============
 * 主布局：左侧分类导航 + 右侧内容区（VS Code / Discord / Linear 模式)，
 * 取代原顶部 tab。原因：Phase 2+ 会加 Brain/Discovery/Automation/Security/
 * Shortcuts 至少 5 个分类，顶部 tab 会撑爆；左导航可平滑扩展。
 *
 * v1.53 审计批 C2：NAV_GROUPS / SECTION_RENDERERS / 图标 / 类型全部下沉至
 * settings/settingsRegistry.tsx（新增 section 一处注册），本文件只保留
 * 布局 / keep-alive / 深链逻辑。
 *
 * 原生 Zotero 偏好面板作为 fallback 保留——两端写同一 pref，最后写者生效。
 *
 * @module react/components/Hub/SettingsPane
 */
import React, { useEffect, useState } from "react";
import { getString } from "../../utils/locale";
import ErrorBoundary from "@/components/ui/ErrorBoundary";
import { KeepAliveSlot } from "./KeepAliveSlot";
import {
  NAV_GROUPS,
  SECTION_RENDERERS,
  type SettingsCategoryId,
} from "./settings/settingsRegistry";
import { useKeepAlive } from "../../hooks/useKeepAlive";
import { onSettingsSectionFocus, consumePendingSectionFocus } from "./settingsNavigation";
import { SidebarMenuButton } from "@/components/ui/sidebar";
import { ICON } from "../../utils/iconSizes";

export interface SettingsPaneProps {
  /** keep-alive 下告知本 pane 是否为当前激活 func */
  isActive?: boolean;
}

export function SettingsPane({
  isActive,
}: SettingsPaneProps): React.ReactElement {
  // 默认落地「AI 模型」分区：导航设计将其定位为首次使用的起点
  // （QuickStartWizard + 功能指派都在这，见 settingsRegistry NAV_GROUPS 注释）。
  const [activeCategory, setActiveCategory] =
    useState<SettingsCategoryId>("ai-models");

  // lazy mount：首次切到某分类才挂载对应 section，之后用 display 切换保留 state。
  const { mounted } = useKeepAlive<SettingsCategoryId>(activeCategory);

  const handleSelectCategory = (id: SettingsCategoryId) => {
    setActiveCategory(id);
  };

  // 深链：Home 就绪清单等外部调用方经 settingsNavigation 聚焦到具体分区。
  // keep-alive 保证本组件隐藏时订阅仍然存活，调用顺序无关；挂载时再消费一次
  // pending 槽位，覆盖"聚焦先于首次挂载"的首运行场景。
  useEffect(() => {
    const pending = consumePendingSectionFocus();
    if (pending) {
      const valid = SECTION_RENDERERS.some(
        ({ id }) => id === (pending as SettingsCategoryId),
      );
      if (valid) handleSelectCategory(pending as SettingsCategoryId);
    }
    return onSettingsSectionFocus((sectionId) => {
      const valid = SECTION_RENDERERS.some(
        ({ id }) => id === (sectionId as SettingsCategoryId),
      );
      if (valid) handleSelectCategory(sectionId as SettingsCategoryId);
    });
  }, []);

  return (
    <div className="hub-settings-pane" data-active={isActive ? "1" : "0"}>
      {/* ---- 主布局：左导航 + 右内容 ---- */}
      <div className="hub-settings-layout">
        <nav
          className="hub-settings-nav"
          aria-label={getString("hub-tab-settings")}
        >
          {NAV_GROUPS.map((group) => {
            return (
              <div className="hub-settings-nav-group" key={group.labelKey}>
                <div className="hub-settings-nav-group-label">
                  {getString(group.labelKey)}
                </div>
                {group.items.map((item) => {
                  const active = item.id === activeCategory;
                  const Icon = item.icon;
                  return (
                    <SidebarMenuButton
                      key={item.id}
                      variant="lean"
                      isActive={active}
                      className="hub-settings-nav-item"
                      aria-current={active ? "page" : undefined}
                      onClick={() => handleSelectCategory(item.id)}
                    >
                      <Icon className="hub-settings-nav-item-icon" size={ICON.md} />
                      <span className="hub-settings-nav-item-label">
                        {getString(item.labelKey)}
                      </span>
                    </SidebarMenuButton>
                  );
                })}
              </div>
            );
          })}
        </nav>

        {/*
          ErrorBoundary 只包裹 <main>（内容区），不包裹 <nav>。
          这样内容区渲染崩溃时左导航仍可用——用户可以切到其他分类或离开设置页。
          各 section 组件自身也有内部 ErrorBoundary（先于本层接住 section 内部错误）。
        */}
        <ErrorBoundary>
          <main className="hub-settings-content">
            {/* lazy mount + keep-alive：
                  - 仅 activeCategory 可见，其余 mounted 的 slot hidden 保留 state
                  - v1.53：双分支手写 hidden 切换收编 KeepAliveSlot（与 HubMainArea/
                    SearchPane/BrainPane 同构；.hub-settings-section-slot.hidden
                    显式覆盖约定由该组件的字符串拼接保持） */}
            {SECTION_RENDERERS.map(({ id, Comp }) =>
              mounted.has(id) ? (
                <KeepAliveSlot
                  key={id}
                  active={activeCategory === id}
                  className="hub-settings-section-slot"
                >
                  <Comp />
                </KeepAliveSlot>
              ) : null,
            )}
          </main>
        </ErrorBoundary>
      </div>
    </div>
  );
}
