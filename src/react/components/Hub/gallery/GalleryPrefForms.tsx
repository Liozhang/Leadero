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
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { NumberField } from "@/components/ui/number-field";
import { Toggle } from "@/components/ui/switch";
import { Select } from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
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
        <span className="text-[length:var(--text-2xs)] text-[color:var(--accent-red-strong)]">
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
