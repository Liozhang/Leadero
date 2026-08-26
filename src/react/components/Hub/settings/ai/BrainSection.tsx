/**
 * BrainSection — brain.* 13 字段 + token warning 门控级联。
 *
 * 门控逻辑（对齐原生 preferenceScript.ts:128-181）：
 *  - brain.tokenWarningAccepted 未勾选 → brain.enabled 禁用且强制 false
 *  - brain.enabled 关 → 子项（manualOnly/sources/extractL1/inferRelations/batch/confidence/abstraction）禁用
 *
 * 消费时机：A 类（BrainTriggers / BrainContextBuilder 实时读），不需要 reload，
 * 仅 broadcastPrefChanged（setBrainParam 已实现）。
 *
 * 双门控：BrainTriggers.isBrainAuthorized() 同时检查 enabled AND tokenWarningAccepted，
 * 防止通过 about:config 绕过 UI。所以即使 Hub UI bug 让 enabled=true 但 tokenAccepted=false，
 * 运行时仍不会触发 Brain。
 *
 * v1.52（2026-08-22 审计批）：13 字段单卡巨石 → 四卡拆节
 * （门控/触发与来源/抽取参数/知识库管理；v1.49 登记 deferred 项落地）；
 * token 警告不再挪用 RestartHint（语义通道 misuse）。
 */
import { Card } from "@/components/ui/card";
import React, { useCallback, useState } from "react";
import { getString } from "../../../../utils/locale";
import ErrorBoundary from "@/components/ui/ErrorBoundary";
import { SettingsSectionHeader } from "../shared/SectionHeader";
import {
  ToggleField,
  NumberField,
  ToggleGroupField,
  TextAreaField,
} from "../shared/PrefFields";
import { usePref } from "../../../../hooks/usePref";
import { hubRequest } from "../../../../utils/hubBridge";
import { toErrorMessage } from "../../../../utils/error";
import { useToast } from "@/components/ui/toast";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/ConfirmDialog";

const ABSTRACTION_OPTIONS = [
  { value: "L2", label: getString("brain-level-L2") || "L2" },
  { value: "L1", label: getString("brain-level-L1") || "L1" },
  { value: "L3", label: getString("brain-level-L3") || "L3" },
  { value: "L4", label: getString("brain-level-L4") || "L4" },
  { value: "L5", label: getString("brain-level-L5") || "L5" },
];

export function BrainSection(): React.ReactElement {
  const writeCase = "settings.setBrainParam";
  const [tokenAccepted] = usePref<boolean>("brain.tokenWarningAccepted", false);
  const [enabled] = usePref<boolean>("brain.enabled", false);
  const toast = useToast();
  const confirm = useConfirm();
  const [knowledgeBusy, setKnowledgeBusy] = useState<"export" | "clear" | null>(
    null,
  );

  /** 导出知识库到 JSON 文件（迁移自原生面板 brainExportKnowledge）。 */
  const handleExportKnowledge = useCallback(async () => {
    setKnowledgeBusy("export");
    try {
      const res = await hubRequest<{
        success: boolean;
        path?: string;
        cancelled?: boolean;
      }>("brain.exportKnowledge");
      if (res?.success && res.path) {
        toast.success(getString("hub-settings-exported", { path: res.path }));
      } else if (!res?.cancelled) {
        toast.error(getString("pref-brain-export-failed", { error: "" }));
      }
    } catch (e) {
      toast.error(
        toErrorMessage(
          e,
          getString("pref-brain-export-failed", { error: String(e) }),
        ),
      );
    } finally {
      setKnowledgeBusy(null);
    }
  }, [toast]);

  /** 清空知识库（二次确认后走 brain.clearKnowledge RPC）。 */
  const handleClearKnowledge = useCallback(async () => {
    const ok = await confirm({
      title: getString("pref-brain-management"),
      message: getString("pref-brain-clear-confirm"),
      danger: true,
      confirmLabel: getString("pref-brain-clear"),
    });
    if (!ok) return;
    setKnowledgeBusy("clear");
    try {
      await hubRequest("brain.clearKnowledge");
      toast.success(getString("pref-brain-clear-success"));
    } catch (e) {
      toast.error(
        toErrorMessage(
          e,
          getString("pref-brain-clear-failed", { error: String(e) }),
        ),
      );
    } finally {
      setKnowledgeBusy(null);
    }
  }, [confirm, toast]);

  /**
   * 写 brain.enabled：如果 tokenAccepted=false 则强制 false（与原生 preferenceScript.ts:140 一致）。
   * 这里写之前再校验一次（防御性），即使 React UI 状态错乱也不会让 enabled 在未接受 token 时变 true。
   */
  const writeEnabled = useCallback(
    async (v: boolean) => {
      if (v && !tokenAccepted) {
        toast.warning(getString("pref-brain-token-warning"));
        return;
      }
      try {
        await hubRequest(writeCase, { key: "brain.enabled", value: v });
      } catch (e) {
        toast.error(toErrorMessage(e, getString("hub-settings-save-failed")));
      }
    },
    [tokenAccepted, toast],
  );

  // 子项 gating：enabled 关 → 所有子项 disabled
  const subDisabled = !enabled || !tokenAccepted;

  return (
    <ErrorBoundary>
      <section className="hub-settings-view hub-settings-brain">
        <SettingsSectionHeader
          title={getString("pref-brain-title")}
          desc={getString("hub-settings-desc-brain")}
        />

        {/* Token warning 文案（提示语义，非重启提示——v1.52 语义通道修正） */}
        <p className="hub-settings-hint m-0">
          {getString("pref-brain-token-warning")}
        </p>

        <Card className="hub-settings-card">
          <div className="hub-settings-card-title">
            {getString("hub-settings-brain-card-gate")}
          </div>
          <div className="hub-settings-card-body">
            {/* Token accept */}
            <ToggleField
              prefKey="brain.tokenWarningAccepted"
              labelKey="pref-brain-token-accepted"
              writeCase={writeCase}
            />

            {/* Master toggle：依赖 tokenAccepted */}
            <label
              className={`hub-settings-form-row${!tokenAccepted ? " is-disabled" : ""}`}
            >
              <span className="hub-settings-form-label">
                {getString("pref-brain-enabled")}
              </span>
              <ToggleFromHub
                prefKey="brain.enabled"
                onChange={writeEnabled}
                disabled={!tokenAccepted}
              />
            </label>
          </div>
        </Card>

        <Card className="hub-settings-card">
          <div className="hub-settings-card-title">
            {getString("hub-settings-brain-card-triggers")}
          </div>
          <div className="hub-settings-card-body">
            {/* Trigger mode / sources（子项，gated by enabled） */}
            <ToggleField
              prefKey="brain.manualOnly"
              labelKey="pref-brain-manual-only"
              defaultValue
              writeCase={writeCase}
              disabled={subDisabled}
            />
            <ToggleField
              prefKey="brain.source.papers"
              labelKey="pref-brain-source-papers"
              defaultValue
              writeCase={writeCase}
              disabled={subDisabled}
            />
            <ToggleField
              prefKey="brain.source.annotations"
              labelKey="pref-brain-source-annotations"
              defaultValue
              writeCase={writeCase}
              disabled={subDisabled}
            />
            <ToggleField
              prefKey="brain.source.notes"
              labelKey="pref-brain-source-notes"
              defaultValue
              writeCase={writeCase}
              disabled={subDisabled}
            />
            <ToggleField
              prefKey="brain.inferRelations"
              labelKey="pref-brain-infer-relations"
              writeCase={writeCase}
              disabled={subDisabled}
            />
            <ToggleField
              prefKey="brain.extractL1"
              labelKey="pref-brain-extractL1"
              descKey="pref-brain-extractL1-desc"
              writeCase={writeCase}
              disabled={subDisabled}
            />
          </div>
        </Card>

        <Card className="hub-settings-card">
          <div className="hub-settings-card-title">
            {getString("hub-settings-brain-card-params")}
          </div>
          <div className="hub-settings-card-body">
            {/* 数值参数 */}
            <NumberField
              prefKey="brain.batchLimit"
              labelKey="pref-brain-batch-limit"
              defaultValue={5}
              min={1}
              max={20}
              step={1}
              writeCase={writeCase}
              disabled={subDisabled}
            />
            <NumberField
              prefKey="brain.confidenceThreshold"
              labelKey="pref-brain-confidence"
              defaultValue={0.5}
              min={0}
              max={1}
              step={0.1}
              writeCase={writeCase}
              disabled={subDisabled}
            />
            <ToggleGroupField
              prefKey="brain.abstractionLevel"
              labelKey="pref-brain-abstraction"
              defaultValue="L2"
              options={ABSTRACTION_OPTIONS}
              writeCase={writeCase}
              disabled={subDisabled}
              size="sm"
            />

            {/* 排除标签（textarea，逗号分隔） */}
            <TextAreaField
              prefKey="brain.excludedTags"
              labelKey="pref-brain-excluded-label"
              placeholderKey="pref-brain-excluded-placeholder"
              rows={3}
              writeCase={writeCase}
              disabled={subDisabled}
            />
          </div>
        </Card>

        <Card className="hub-settings-card">
          <div className="hub-settings-card-title">
            {getString("hub-settings-brain-card-knowledge")}
          </div>
          <div className="hub-settings-card-body">
            {/* 知识库管理（迁移自原生面板） */}
            <div className="hub-settings-actions">
              <Button
                variant="outline"
                size="sm"
                disabled={knowledgeBusy !== null}
                onClick={handleExportKnowledge}
              >
                {knowledgeBusy === "export"
                  ? getString("common-loading")
                  : getString("pref-brain-export")}
              </Button>
              <Button
                variant="destructive"
                size="sm"
                disabled={knowledgeBusy !== null}
                onClick={handleClearKnowledge}
              >
                {knowledgeBusy === "clear"
                  ? getString("common-loading")
                  : getString("pref-brain-clear")}
              </Button>
            </div>
          </div>
        </Card>
      </section>
    </ErrorBoundary>
  );
}

/**
 * ToggleFromHub — 包装 Toggle + 自定义 onChange（绕过 ToggleField 的固定 writeCase 路径），
 * 用于 brain.enabled 这种"写之前要校验 token"的场景。
 */
import { Toggle } from "@/components/ui/switch";
function ToggleFromHub({
  prefKey,
  onChange,
  disabled,
}: {
  prefKey: string;
  onChange: (v: boolean) => void | Promise<void>;
  disabled?: boolean;
}): React.ReactElement {
  const [value] = usePref<boolean>(prefKey, false);
  return (
    <Toggle
      checked={!!value}
      onChange={onChange}
      disabled={disabled}
      ariaLabel={getString("pref-brain-enabled")}
    />
  );
}
