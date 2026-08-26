/**
 * PrefFields — Hub Settings 通用字段组件库（B1+ 批 section 共享)。
 *
 * 设计目的：避免每个 section 手写"拉 pref → 渲染 input → 写 pref → 反馈"的样板。
 * 所有字段组件统一：
 *  - 通过 prefsGetDynamic/prefsSetDynamic（hubRequest 走 host) 读写 pref
 *  - 写入走 usePref 响应式 hook，自动跨窗口同步
 *  - 复用 .hub-settings-form-* CSS 类（已在 leadero-hub.css 定义)
 *
 * 字段写入语义：
 *  - 所有字段都用 hubRequest('settings.setGlobalParam') 触发 HubPrefWriter 的跨窗口广播
 *    （B1 全是 A 类消费时机，无需 reload，但需要广播让其他窗口 React 同步)
 *  - Toggle/TextField/TextArea/Select：onChange 即时写入（轻量，单次操作)
 *  - NumberField：本地 draft + onBlur/Enter 提交（避免数字逐键广播抖动)
 *  - 所有写入经 usePrefWriter 包 try/catch + toast.error
 *
 * @module react/components/Hub/settings/PrefFields
 */
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { getString } from "../../../../utils/locale";
import { usePref } from "../../../../hooks/usePref";
import { hubRequest } from "../../../../utils/hubBridge";
import { toErrorMessage } from "../../../../utils/error";
import { useToast } from "@/components/ui/toast";
import { Toggle } from "@/components/ui/switch";
import { Select } from "@/components/ui/select";
import { NumberField as BaseNumberField } from "@/components/ui/number-field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import Button from "@/components/ui/button";
import {
  EyeIconSvgIfPresent,
  EyeOffIconSvgIfPresent,
  CheckIconSvg,
} from "../shared/icons";
import { ICON } from "../../../../utils/iconSizes";
import { safeDebug } from "../../../../../utils/logger";

/** 可用的写入 case（对应 HubPrefWriter 的不同副作用路径)。 */
export type PrefWriteCase =
  | "settings.setGlobalParam" // 默认：裸 setPrefDynamic + 广播
  | "settings.setAutoAnalyzerParam" // AutoAnalyzer.reloadFromPrefs
  | "settings.setAutoActionsParam" // AutoActions.reloadFromPrefs
  | "settings.setBrainParam" // Brain：仅广播
  | "settings.setToolsDisabled"; // Tools.disabled：JSON 数组写入

/** 内部工具：写 pref（走指定 HubPrefWriter case 触发对应副作用)。
 *  返回 success 让调用方在失败时回滚本地 draft（usePrefWriter 自身只 toast，
 *  不触碰 draft)。 */
function usePrefWriter(writeCase: PrefWriteCase = "settings.setGlobalParam") {
  const toast = useToast();
  return useCallback(
    async (key: string, value: any): Promise<boolean> => {
      try {
        await hubRequest(writeCase, { key, value });
        return true;
      } catch (e) {
        toast.error(toErrorMessage(e, getString("hub-settings-save-failed")));
        return false;
      }
    },
    [toast, writeCase],
  );
}

/** 字符串安全 getString：缺失 key 时返回 key 本身，对外 fallback 空串。 */
function safeText(key: string): string {
  const v = getString(key);
  return v === key ? "" : v;
}

// ==================== ToggleField（checkbox 字段)====================

export interface ToggleFieldProps {
  /** Dynamic pref key（不含 prefsPrefix)。 */
  prefKey: string;
  /** Fluent message id for label。 */
  labelKey: string;
  /** 默认值（pref 未设置时)。 */
  defaultValue?: boolean;
  /** 可选描述（label 下方次要文本)。 */
  descKey?: string;
  /** 父开关关闭时禁用（gating 子项用)。 */
  disabled?: boolean;
  /** 写入路径（默认 setGlobalParam；改走 reload 触发用 setAutoAnalyzerParam 等)。 */
  writeCase?: PrefWriteCase;
}

export function ToggleField({
  prefKey,
  labelKey,
  defaultValue = false,
  descKey,
  disabled = false,
  writeCase,
}: ToggleFieldProps): React.ReactElement {
  const [value] = usePref<boolean>(prefKey, defaultValue);
  const write = usePrefWriter(writeCase);
  const label = safeText(labelKey) || prefKey;
  return (
    <label className={`hub-settings-form-row${disabled ? " is-disabled" : ""}`}>
      <span className="hub-settings-form-label">
        {label}
        {descKey && (
          <span className="hub-settings-form-desc">{safeText(descKey)}</span>
        )}
      </span>
      <Toggle
        checked={!!value}
        onChange={(v) => write(prefKey, v)}
        disabled={disabled}
        ariaLabel={label}
      />
    </label>
  );
}

// ==================== NumberField ====================

export interface NumberFieldProps {
  prefKey: string;
  labelKey: string;
  defaultValue?: number;
  min?: number;
  max?: number;
  step?: number;
  descKey?: string;
  disabled?: boolean;
  writeCase?: PrefWriteCase;
}

export function NumberField({
  prefKey,
  labelKey,
  defaultValue = 0,
  min,
  max,
  step,
  descKey,
  disabled,
  writeCase,
}: NumberFieldProps): React.ReactElement {
  const [prefValue] = usePref<number>(prefKey, defaultValue);
  const write = usePrefWriter(writeCase);
  const label = safeText(labelKey) || prefKey;

  // 本地受控 draft：编辑期间只更新本地 state，失焦/回车时才提交 pref。
  // 原因：pref 写入会触发 broadcastPrefChanged 跨窗口广播 + usePref 回读，
  // 若每个按键都写（onChange)，数字 "2000" 会触发 4 次广播 + 远程回读抖动。
  // clamp 也只在提交时执行，避免输入中间态（如清空到 "") 被强制 clamp。
  const [draft, setDraft] = useState<string>(String(prefValue ?? defaultValue));
  // editing 守卫：用户正在编辑时，外部 pref 变更（如另一窗口改了同一 pref
  // 触发 broadcast) 不覆盖 draft，避免输入中途被清空。参照 ApiKeyInput 模式。
  const [editing, setEditing] = useState(false);
  // pref 远端变更同步回 draft——仅当用户未在编辑时（防 draft 被覆盖)。
  // 同时 clamp 到 [min, max]，保证显示值与提交值一致（修 #20)。
  useEffect(() => {
    if (editing) return;
    let synced = String(prefValue ?? defaultValue);
    const n = Number(synced);
    if (!Number.isNaN(n)) {
      if (typeof min === "number") synced = String(Math.max(min, n));
      if (typeof max === "number") synced = String(Math.min(max, n));
    }
    setDraft(synced);
  }, [prefValue, defaultValue, editing, min, max]);

  const commit = useCallback(() => {
    setEditing(false);
    const v = Number(draft);
    if (Number.isNaN(v)) {
      // 空串或非法输入：回滚到当前 pref 值（保持 draft 与 pref 一致，
      // 之前静默丢弃导致 draft 残留非法文本，修 UX-L14)
      setDraft(String(prefValue ?? defaultValue));
      return;
    }
    let clamped = v;
    if (typeof min === "number") clamped = Math.max(min, clamped);
    if (typeof max === "number") clamped = Math.min(max, clamped);
    if (clamped !== v) setDraft(String(clamped)); // 回显 clamp 后的值
    // 写入失败时回滚 draft 到当前 pref 值（修 #6/#22：假保存)。
    write(prefKey, clamped).then((ok) => {
      if (!ok) setDraft(String(prefValue ?? defaultValue));
    });
  }, [draft, min, max, prefKey, write, prefValue, defaultValue]);

  return (
    <label className={`hub-settings-form-row${disabled ? " is-disabled" : ""}`}>
      <span className="hub-settings-form-label">
        {label}
        {descKey && (
          <span className="hub-settings-form-desc">{safeText(descKey)}</span>
        )}
      </span>
      <BaseNumberField
        className="hub-settings-form-input hub-settings-form-input--sm"
        value={draft === "" ? null : Number(draft)}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        onChange={(v) => {
          setEditing(true);
          setDraft(v == null ? "" : String(v));
        }}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            (e.target as HTMLInputElement).blur();
          }
        }}
      />
    </label>
  );
}

// ==================== TextField（含 ASCII 校验 + 密码显示切换)====================

export interface TextFieldProps {
  prefKey: string;
  labelKey: string;
  defaultValue?: string;
  placeholderKey?: string;
  /** password 模式（含 ASCII 校验提示 + 显示/隐藏切换 + 行内保存反馈)。 */
  password?: boolean;
  /** 是否做 ASCII 校验（password 字段默认 true)。 */
  asciiCheck?: boolean;
  disabled?: boolean;
  /** 宽度：full 撑满 / sm 100px。 */
  width?: "full" | "sm";
  writeCase?: PrefWriteCase;
}

type SaveState = "idle" | "saving" | "saved";

export function TextField({
  prefKey,
  labelKey,
  defaultValue = "",
  placeholderKey,
  password = false,
  asciiCheck = false,
  disabled,
  width = "full",
  writeCase,
}: TextFieldProps): React.ReactElement {
  const [value] = usePref<string>(prefKey, defaultValue);
  const write = usePrefWriter(writeCase);
  const label = safeText(labelKey) || prefKey;
  const placeholder = placeholderKey ? safeText(placeholderKey) : "";
  const doAsciiCheck = asciiCheck || password;

  // 本地受控 draft：编辑期间只更新本地 state，失焦/回车时才提交 pref。
  // 与 NumberField 一致——避免每个按键触发 broadcastPrefChanged 跨窗口广播。
  const [draft, setDraft] = useState<string>(value ?? defaultValue);
  // editing 守卫：防止外部 pref 变更在用户编辑中途覆盖 draft（修 #3)。
  const [editing, setEditing] = useState(false);
  // revealed：password 模式下的显示/隐藏切换
  const [revealed, setRevealed] = useState(false);
  // saveState：保存反馈（saving → saved → idle）
  const [saveState, setSaveState] = useState<SaveState>("idle");
  useEffect(() => {
    if (saveState !== "saved") return;
    const t = setTimeout(() => setSaveState("idle"), 1200);
    return () => clearTimeout(t);
  }, [saveState]);

  useEffect(() => {
    if (!editing) setDraft(value ?? defaultValue);
  }, [value, defaultValue, editing]);

  const commit = useCallback(() => {
    setEditing(false);
    setSaveState("saving");
    write(prefKey, draft).then((ok) => {
      if (!ok) setDraft(value ?? defaultValue);
      setSaveState("saved");
    }).catch(() => {
      // 写入失败：回滚 draft + 复位 saveState，避免卡死在 "saving"
      setDraft(value ?? defaultValue);
      setSaveState("idle");
    });
  }, [draft, prefKey, write, value, defaultValue]);

  const badAscii = doAsciiCheck && !!draft && /[^\x20-\x7E]/.test(draft);
  const hasActions = password; // password 模式下显示 toggle；后续可扩展 copy 按钮
  const widthClass = width === "sm" ? " hub-settings-form-input--sm" : "";

  const inputElement = (
    <Input
      className={`hub-settings-form-input${widthClass}`}
      type={password && !revealed ? "password" : "text"}
      value={draft}
      placeholder={placeholder}
      spellCheck={false}
      autoComplete="off"
      disabled={disabled}
      onChange={(e) => {
        setEditing(true);
        setDraft(e.target.value);
      }}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          (e.target as HTMLInputElement).blur();
        }
      }}
    />
  );

  return (
    <label
      className={`hub-settings-form-row${disabled ? " is-disabled" : ""}${badAscii ? " is-invalid" : ""}`}
    >
      <span className="hub-settings-form-label">{label}</span>
      {password ? (
        <span className="hub-api-key-control" style={{ position: "relative", display: "flex", flex: 1, gap: "var(--space-1)" }}>
          <Input
            className={`hub-settings-form-input${widthClass} hub-api-key-input`}
            style={{ paddingRight: hasActions ? 64 : undefined }}
            type={password && !revealed ? "password" : "text"}
            value={draft}
            placeholder={placeholder}
            spellCheck={false}
            autoComplete="off"
            disabled={disabled}
            onChange={(e) => {
              setEditing(true);
              setDraft(e.target.value);
            }}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                (e.target as HTMLInputElement).blur();
              }
            }}
          />
          <Button
            variant="ghost"
            size="icon"
            className="hub-api-key-toggle"
            aria-label={revealed ? getString("hub-settings-key-hide") : getString("hub-settings-key-show")}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setRevealed((r) => !r)}
            disabled={disabled}
          >
            {revealed ? (
              <EyeOffIconSvgIfPresent size={ICON.base} />
            ) : (
              <EyeIconSvgIfPresent size={ICON.base} />
            )}
          </Button>
          {saveState !== "idle" && (
            <span className="hub-field-saved" role="status">
              <CheckIconSvg size={ICON.sm} />
              {getString("hub-settings-saved")}
            </span>
          )}
        </span>
      ) : (
        inputElement
      )}
      {badAscii && (
        <span className="hub-api-key-warn">
          {getString("hub-settings-bad-ascii")}
        </span>
      )}
    </label>
  );
}

// ==================== TextAreaField（含 JSON 校验选项)====================

export interface TextAreaFieldProps {
  prefKey: string;
  labelKey: string;
  defaultValue?: string;
  placeholderKey?: string;
  rows?: number;
  /** 是否做 JSON 校验（如 pdfFinder.customSources / discovery.blacklist)。 */
  jsonValidate?: boolean;
  disabled?: boolean;
  writeCase?: PrefWriteCase;
}

export function TextAreaField({
  prefKey,
  labelKey,
  defaultValue = "",
  placeholderKey,
  rows = 3,
  jsonValidate = false,
  disabled,
  writeCase,
}: TextAreaFieldProps): React.ReactElement {
  const [value] = usePref<string>(prefKey, defaultValue);
  const write = usePrefWriter(writeCase);
  const label = safeText(labelKey) || prefKey;
  const placeholder = placeholderKey ? safeText(placeholderKey) : "";

  // 本地受控 draft：编辑期间只更新本地 state，失焦/回车时才提交 pref。
  const [draft, setDraft] = useState<string>(value ?? defaultValue);
  // editing 守卫：防止外部 pref 变更在用户编辑中途覆盖 draft（修 #3)。
  const [editing, setEditing] = useState(false);
  // UX-M17：JSON 校验失败阻止提交时要复位 editing（恢复外部同步)，但保留
  // 用户输入以维持行内红字提示。此 ref 让紧随其后的一次 draft 同步 effect
  // 跳过（不立即覆盖非法 draft)，之后的真实外部变更仍正常同步。
  const skipNextDraftSyncRef = useRef(false);
  useEffect(() => {
    if (!editing) {
      if (skipNextDraftSyncRef.current) {
        skipNextDraftSyncRef.current = false;
        return;
      }
      setDraft(value ?? defaultValue);
    }
  }, [value, defaultValue, editing]);

  const commit = useCallback(() => {
    // JSON 校验失败时阻止提交，避免存储格式错误的 JSON。
    // UX-M17：不再静默吞——保留 draft（行内红字持续提示非法 JSON) +
    // 复位 editing（外部 pref 变更恢复同步，不再永久卡死编辑态)。
    if (jsonValidate && draft) {
      try {
        JSON.parse(draft);
      } catch (e) {
        safeDebug("[Leadero] PrefFields: " + e);
        skipNextDraftSyncRef.current = true;
        setEditing(false);
        return;
      }
    }
    setEditing(false);
    // 写入失败时回滚 draft 到当前 pref 值（修 #6/#22：假保存)。
    write(prefKey, draft).then((ok) => {
      if (!ok) setDraft(value ?? defaultValue);
    });
  }, [draft, prefKey, write, jsonValidate, value, defaultValue]);

  // JSON 校验结果：memoize 避免每次渲染都 JSON.parse（修 #35)。
  const badJson = useMemo(() => {
    if (!jsonValidate || !draft) return false;
    try {
      JSON.parse(draft);
      return false;
    } catch (e) {
      safeDebug("[Leadero] PrefFields: " + e);
      return true;
    }
  }, [jsonValidate, draft]);
  return (
    <label
      className={`hub-settings-form-field${disabled ? " is-disabled" : ""}${badJson ? " is-invalid" : ""}`}
    >
      <span className="hub-settings-form-label">{label}</span>
      <Textarea
        className="hub-settings-form-textarea"
        rows={rows}
        value={draft}
        placeholder={placeholder}
        spellCheck={false}
        disabled={disabled}
        onChange={(e) => {
          setEditing(true);
          setDraft(e.target.value);
        }}
        onBlur={commit}
      />
      {badJson && (
        <span className="hub-api-key-warn">
          {getString("ux3-settings-invalid-json")}
        </span>
      )}
    </label>
  );
}

// ==================== ToggleGroupField（2-3 选项的按压式切换)====================

export interface ToggleGroupFieldProps {
  prefKey?: string;
  labelKey?: string;
  defaultValue?: string;
  options: SelectOption[];
  disabled?: boolean;
  writeCase?: PrefWriteCase;
  /** Compact segmented buttons for 4-5 options (e.g. L1–L5). */
  size?: "default" | "sm";
  /** Controlled mode: provide value/onValueChange to bypass usePref. */
  value?: string;
  onValueChange?: (v: string) => void;
  /** Hide the outer label/form-row wrapper (for inline use inside table rows etc.). */
  hideLabel?: boolean;
}

export function ToggleGroupField({
  prefKey = "",
  labelKey = "",
  defaultValue = "",
  options,
  disabled = false,
  writeCase,
  size = "default",
  value: controlledValue,
  onValueChange: controlledOnChange,
  hideLabel = false,
}: ToggleGroupFieldProps): React.ReactElement {
  const [prefValue] = usePref<string>(prefKey, defaultValue);
  const write = usePrefWriter(writeCase);

  const isControlled = controlledValue !== undefined;
  const currentValue = isControlled ? controlledValue : prefValue ?? defaultValue;

  const handleChange = (v: string[]) => {
    if (v.length === 0) return;
    const next = v[0];
    if (isControlled) {
      controlledOnChange?.(next);
    } else {
      write(prefKey, next);
    }
  };

  const label = safeText(labelKey) || prefKey;
  const itemSizeClass =
    size === "sm"
      ? "text-[length:var(--text-xs)] px-[var(--space-2)] py-[var(--space-0-5)]"
      : "text-[length:var(--text-sm)] px-[var(--space-3)] py-[var(--space-1)]";

  const content = (
    <ToggleGroup
      variant="filter"
      multiple={false}
      value={currentValue ? [currentValue] : []}
      onValueChange={handleChange}
      disabled={disabled}
    >
      {options.map((opt) => (
        <ToggleGroupItem
          key={opt.value}
          value={opt.value}
          aria-label={opt.label}
          className={itemSizeClass}
        >
          {opt.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );

  if (hideLabel) {
    return <>{content}</>;
  }

  return (
    <label className={`hub-settings-form-row${disabled ? " is-disabled" : ""}`}>
      <span className="hub-settings-form-label">{label}</span>
      {content}
    </label>
  );
}

export interface SelectOption {
  value: string;
  /** 显示标签（可以是 FTL key 或直接文本)。 */
  label: string;
}

export interface SelectFieldProps {
  prefKey: string;
  labelKey: string;
  defaultValue?: string;
  options: SelectOption[];
  disabled?: boolean;
  writeCase?: PrefWriteCase;
}

export function SelectField({
  prefKey,
  labelKey,
  defaultValue = "",
  options,
  disabled,
  writeCase,
}: SelectFieldProps): React.ReactElement {
  const [value] = usePref<string>(prefKey, defaultValue);
  const write = usePrefWriter(writeCase);
  const label = safeText(labelKey) || prefKey;
  return (
    <label className={`hub-settings-form-row${disabled ? " is-disabled" : ""}`}>
      <span className="hub-settings-form-label">{label}</span>
      <Select
        className="hub-settings-form-select"
        options={options}
        value={value ?? defaultValue}
        disabled={disabled}
        ariaLabel={label}
        onChange={(v) => write(prefKey, v)}
      />
    </label>
  );
}
