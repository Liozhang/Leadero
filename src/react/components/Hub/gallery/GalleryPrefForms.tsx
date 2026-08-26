/**
 * GalleryPrefForms — 组件画廊 §9「设置表单族 · PrefFields 解剖」（dev-only）。
 *
 * ⚠ 为什么不是直接挂 PrefFields：六件套是 pref 绑定真件（usePref/usePrefWriter），
 *   挂进画廊即读写真实用户设置。本文件用**同款行制式类**
 *   （.hub-settings-form-row / -label / -desc / .hub-field-saved / .is-disabled，
 *   立法源 leadero-hub.css:2117+）+ 真实 ui 原语复刻解剖，零副作用。
 *   RestartHint 是纯展示组件，直接复用真实导出。
 *
 * @module react/components/Hub/gallery/GalleryPrefForms
 */

import * as React from "react";
import { ChevronUp, Trash2 } from "lucide-react";
import Button from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { NumberField } from "@/components/ui/number-field";
import { Toggle } from "@/components/ui/switch";
import { Select } from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogBody,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";
import { ApiKeyInput } from "../settings/models/ApiKeyInput";
import { RestartHint } from "../settings/shared/RestartHint";

function Row({
  label,
  desc,
  disabled,
  invalid,
  children,
}: {
  label: string;
  desc?: string;
  disabled?: boolean;
  invalid?: boolean;
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <label
      className={`hub-settings-form-row${disabled ? " is-disabled" : ""}${invalid ? " is-invalid" : ""}`}
    >
      <span>
        <span className="hub-settings-form-label">{label}</span>
        {desc && <span className="hub-settings-form-desc">{desc}</span>}
      </span>
      {children}
    </label>
  );
}

export function ToggleRowDemo(): React.ReactElement {
  const [on, setOn] = React.useState(true);
  return (
    <Row label="Auto backup (ToggleField)" desc="Upload a backup after every sync">
      <Toggle checked={on} onChange={setOn} ariaLabel="auto backup" />
    </Row>
  );
}

export function DisabledNumberRowDemo(): React.ReactElement {
  return (
    <Row label="Concurrent downloads (NumberField)" desc="Disabled while batch download is off" disabled>
      <NumberField value={4} onChange={() => {}} min={1} max={10} aria-label="concurrency" />
    </Row>
  );
}

export function InvalidTextRowDemo(): React.ReactElement {
  return (
    <Row label="Proxy address (TextField)" desc="Format http(s)://host:port" invalid>
      <span className="flex flex-col gap-[var(--space-0-5)]">
        <Input defaultValue="socks5:localhost" aria-label="proxy" className="max-w-[220px]" />
        <span className="text-[length:var(--text-2xs)] text-[color:var(--signal-red-strong)]">
          Unsupported protocol
        </span>
      </span>
    </Row>
  );
}

export function ChipGroupRowDemo(): React.ReactElement {
  const [v, setV] = React.useState<string[]>(["smart"]);
  return (
    <Row label="Result order (ToggleGroupField)">
      <ToggleGroup
        variant="filter"
        value={v}
        onValueChange={(nv) => setV([nv[0] ?? "smart"])}
        aria-label="result order"
      >
        <ToggleGroupItem value="smart">Smart</ToggleGroupItem>
        <ToggleGroupItem value="year">By year</ToggleGroupItem>
        <ToggleGroupItem value="cited">By citations</ToggleGroupItem>
      </ToggleGroup>
    </Row>
  );
}

export function SelectRowDemo(): React.ReactElement {
  return (
    <Row label="Default import category (SelectField)">
      <Select
        options={[
          { value: "toread", label: "To Read" },
          { value: "read", label: "Read" },
          { value: "archive", label: "Archive" },
        ]}
        value="toread"
        onChange={() => {}}
        ariaLabel="import category"
      />
    </Row>
  );
}

export function TextAreaStackedDemo(): React.ReactElement {
  return (
    <div className="flex flex-col gap-[var(--space-1)] w-full max-w-[420px]">
      <span className="hub-settings-form-label">Custom prompt (TextAreaField · stacked)</span>
      <Textarea rows={2} defaultValue={'{ "style": "academic" }'} aria-label="custom prompt" />
      {/* SaveMark 制式 = hub-field-saved（v1.49 单源）；AgentSection/ModelDialog 持私有副本 */}
      <span className="hub-field-saved">✓ Saved</span>
    </div>
  );
}

export function RestartHintDemo(): React.ReactElement {
  return <RestartHint>Restart Zotero to apply changes</RestartHint>;
}

/* ── §9+ Provider 卡解剖（v1.60 形态；真实 hub-provider-* 立法类 + 受控真件）──
   ApiKeyInput 为受控组件（onCommit noop 零副作用）；删除钮显影由
   .hub-provider-card-head:hover CSS 立法承担——悬停本卡即见。 */

export function ProviderCardAnatomyDemo(): React.ReactElement {
  const [apiKey] = React.useState("sk-demo-00000000f4a2");
  return (
    <div className="hub-provider-card w-full max-w-[420px]">
      <div className="hub-provider-card-head">
        <Button
          variant="ghost"
          size="sm"
          className="hub-provider-card-collapse"
          tabIndex={-1}
          aria-expanded={true}
        >
          <span className="hub-provider-card-chevron">
            <ChevronUp size={14} />
          </span>
          <span className="hub-provider-card-name">
            ModelScope
            <span className="hub-provider-card-adapter">openai</span>
          </span>
        </Button>
        <span className="hub-status" data-tone="ok">
          <span className="hub-status-dot" aria-hidden="true" />
          Configured
        </span>
        <div className="hub-provider-card-actions">
          {/* v1.73：收编 ghost+手写红字类 → danger-ghost 变体（原型第六变体落地） */}
          <Button
            variant="danger-ghost"
            size="icon"
            tooltip="Delete (hover reveal)"
            ariaLabel="delete provider demo"
          >
            <Trash2 size={14} />
          </Button>
        </div>
      </div>
      <div className="hub-provider-card-body">
        <div className="hub-provider-apikey-row">
          <ApiKeyInput labelText="API Key" value={apiKey} badAscii={false} onCommit={() => {}} />
        </div>
        <div className="hub-overline hub-provider-models-label">
          Models
          <span className="hub-section-count">2</span>
        </div>
        <div className="hub-model-list">
          {[
            { name: "deepseek-v3", caps: ["128K", "Tools"] },
            { name: "qwen-max", caps: ["32K"] },
          ].map((m) => (
            <Button
              key={m.name}
              variant="ghost"
              size="sm"
              className="hub-model-list-row"
              tabIndex={-1}
              aria-label={m.name}
            >
              <span className="hub-model-list-name">{m.name}</span>
              <span className="hub-model-list-caps">
                {m.caps.map((c) => (
                  <Badge key={c} tone="neutral">
                    {c}
                  </Badge>
                ))}
              </span>
            </Button>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ── §9+ QuickStartWizard 解剖（v1.60 入画；真实组件会发 RPC 不可挂载——
      hub-wizard-* 立法类 + 真实原语等形复刻，本地 state 零写入） ── */

export function QuickStartWizardDemo(): React.ReactElement {
  const [providerId, setProviderId] = React.useState("modelscope");
  const [modelId, setModelId] = React.useState("deepseek-v3");
  return (
    <div className="hub-wizard w-full max-w-[420px]">
      <h3 className="hub-wizard-title">QuickStart · first-run wizard</h3>
      <p className="hub-wizard-sub">One screen wires provider + key + model.</p>
      <label className="hub-wizard-field">
        <span className="hub-wizard-label">Provider</span>
        <Select
          ariaLabel="provider"
          value={providerId}
          onChange={(v) => setProviderId(v)}
          options={[
            { value: "modelscope", label: "ModelScope" },
            { value: "openai", label: "OpenAI" },
            { value: "copilot", label: "Copilot (OAuth)" },
          ]}
        />
      </label>
      <label className="hub-wizard-field">
        <span className="hub-wizard-label">Base URL</span>
        <Input defaultValue="https://api.modelscope.cn/v1" aria-label="base url" />
      </label>
      <label className="hub-wizard-field">
        <span className="hub-wizard-label">Model</span>
        <Select
          ariaLabel="model"
          value={modelId}
          onChange={(v) => setModelId(v)}
          options={[
            { value: "deepseek-v3", label: "deepseek-v3" },
            { value: "qwen-max", label: "qwen-max" },
          ]}
        />
      </label>
      <div className="hub-wizard-actions">
        <Button variant="outline" size="sm">Test connection</Button>
        <Button size="sm">Finish</Button>
      </div>
    </div>
  );
}

/* ── §9+ ModelDialog 解剖（v1.61 去盒后形态：caps 区通栏、透明底+行线分隔、
      overline 制式标题、4 能力可编辑 Toggle；v1.60 modelId 行在弹窗内）。
      Dialog 本地受控，零 pref 写入。 ── */

export function ModelDialogAnatomyDemo(): React.ReactElement {
  const [open, setOpen] = React.useState(false);
  const [caps, setCaps] = React.useState<string[]>(["chat", "translation"]);
  const [temperature, setTemperature] = React.useState<number | null>(0.7);
  const [context, setContext] = React.useState<number | null>(128000);
  const toggleCap = (c: string, on: boolean) =>
    setCaps((prev) =>
      on ? [...prev, c] : prev.filter((x) => x !== c),
    );
  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        Open ModelDialog anatomy
      </Button>
      <Dialog open={open} onOpenChange={setOpen} modal>
        <DialogContent ariaLabel="ModelDialog anatomy">
          <DialogTitle className="text-sm">ModelDialog anatomy</DialogTitle>
          <DialogBody>
          <div className="hub-model-dialog-form">
            <label className="hub-settings-form-field">
              <span className="hub-settings-form-label">Provider</span>
              <Select
                ariaLabel="provider"
                value="modelscope"
                onChange={() => {}}
                options={[{ value: "modelscope", label: "ModelScope" }]}
              />
            </label>
            <label className="hub-settings-form-field">
              <span className="hub-settings-form-label">Display name</span>
              <Input defaultValue="deepseek-v3" aria-label="display name" />
            </label>
            <label className="hub-settings-form-field">
              <span className="hub-settings-form-label">Model ID</span>
              <Input defaultValue="deepseek-v3" aria-label="model id" />
            </label>
            <label className="hub-settings-form-field">
              <span className="hub-settings-form-label">Temperature</span>
              <NumberField
                value={temperature}
                onChange={(v) => setTemperature(v ?? null)}
                min={0}
                max={2}
                step={0.1}
                aria-label="temperature"
              />
            </label>
            <label className="hub-settings-form-field">
              <span className="hub-settings-form-label">Context window</span>
              <NumberField
                value={context}
                onChange={(v) => setContext(v ?? null)}
                min={0}
                max={2000000}
                step={1024}
                aria-label="context window"
              />
            </label>
          </div>
          {/* v1.61 去盒形态：caps 区通栏、透明底 + 顶部行线、overline 制式标题 */}
          <Card className="hub-settings-caps">
            <div className="hub-settings-caps-title">Capabilities</div>
            <div className="hub-settings-caps-grid">
              {[
                { id: "chat", label: "Chat" },
                { id: "translation", label: "Translation" },
                { id: "agent", label: "Agent" },
                { id: "vision", label: "Vision" },
              ].map((f) => (
                <label key={f.id} className="hub-settings-cap">
                  <span>{f.label}</span>
                  <Toggle
                    checked={caps.includes(f.id)}
                    onChange={(on) => toggleCap(f.id, on)}
                    ariaLabel={f.label}
                  />
                </label>
              ))}
            </div>
          </Card>
          </DialogBody>
          <DialogFooter>
            <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button size="sm" onClick={() => setOpen(false)}>
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
