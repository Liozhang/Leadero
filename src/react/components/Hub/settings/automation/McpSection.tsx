/**
 * McpSection — MCP client settings with a STRUCTURED server list editor.
 *
 * The pref storage stays a JSON string (mcp.client.servers — consumed by
 * MCPClient.loadServerConfigs), but users no longer hand-write JSON: the
 * list renders one row per server with an inline form (name/transport/url/
 * enabled) and save-time validation with inline errors — a malformed entry
 * used to fail silently downstream (loadServerConfigs returns [] on parse
 * error), which is exactly the silent-failure class the settings redesign
 * set out to eliminate.
 *
 * Consumption timing: class C (MCP connection lifecycle is not reversible at
 * runtime) — restart hint stays.
 */
import { Card } from "@/components/ui/card";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { getString } from "../../../../utils/locale";
import { XIconSvg, PlusIconSvg } from "../../../../utils/icons";
import { ICON } from "../../../../utils/iconSizes";
import ErrorBoundary from "@/components/ui/ErrorBoundary";
import { SettingsSectionHeader } from "../shared/SectionHeader";
import {
  ToggleField,
  TextField,
  NumberField,
  ToggleGroupField,
} from "../shared/PrefFields";
import { RestartHint } from "../shared/RestartHint";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Toggle } from "@/components/ui/switch";
import { useToast } from "@/components/ui/Toast";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { prefsGetDynamic } from "../../../../utils/prefsHelpers";
import { createSerialPrefWriter } from "../../../../utils/serialPrefWriter";
import { safeDebug } from "../../../../../utils/logger";

/** FIFO 序列化 pref 写入：快速连续编辑时保证写入顺序（压测 H3 修复）。 */
const writePref = createSerialPrefWriter();

interface McpServerRow {
  id: string;
  name: string;
  transport: "http" | "sse";
  url: string;
  enabled: boolean;
}

interface FieldErrors {
  name?: string;
  url?: string;
}

function parseServers(raw: string | undefined | null): {
  servers: McpServerRow[];
  parseError: string | null;
} {
  if (typeof raw !== "string" || !raw.trim())
    return { servers: [], parseError: null };
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed))
      return { servers: [], parseError: "not-an-array" };
    const servers: McpServerRow[] = parsed.map((s: any, i: number) => ({
      id: typeof s?.id === "string" && s.id ? s.id : `srv-${Date.now()}-${i}`,
      name: typeof s?.name === "string" ? s.name : "",
      transport: s?.transport === "sse" ? ("sse" as const) : ("http" as const),
      url: typeof s?.url === "string" ? s.url : "",
      enabled: s?.enabled !== false,
    }));
    return { servers, parseError: null };
  } catch (e) {
    safeDebug("[Leadero] McpSection: " + e);
    return { servers: [], parseError: "invalid-json" };
  }
}

/** Validate one row; returns field-level errors (empty = valid). */
function validateRow(row: McpServerRow): FieldErrors {
  const errors: FieldErrors = {};
  if (!row.name.trim()) errors.name = getString("hub-mcp-name-required");
  const url = row.url.trim();
  if (!url) {
    errors.url = getString("hub-mcp-url-required");
  } else {
    try {
      const u = new URL(url);
      if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error();
    } catch (e) {
      safeDebug("[Leadero] McpSection: " + e);
      errors.url = getString("hub-mcp-url-invalid");
    }
  }
  return errors;
}

function ServerRowEditor({
  row,
  errors,
  onChange,
  onRemove,
}: {
  row: McpServerRow;
  errors: FieldErrors;
  onChange: (patch: Partial<McpServerRow>) => void;
  onRemove: () => void;
}): React.ReactElement {
  return (
    <div className="hub-mcp-server-row">
      <label className="hub-mcp-server-enabled">
        <Toggle
          checked={row.enabled}
          ariaLabel={getString("hub-mcp-toggle-enabled-aria", {
            name: row.name,
          })}
          onChange={(v) => onChange({ enabled: v })}
        />
      </label>
      <div className="hub-mcp-server-field">
        <Input
          value={row.name}
          placeholder={getString("hub-mcp-name-placeholder")}
          onChange={(e) => onChange({ name: e.target.value })}
          aria-invalid={!!errors.name}
        />
        {errors.name && (
          <span className="hub-mcp-field-error">{errors.name}</span>
        )}
      </div>
      <ToggleGroupField
        value={row.transport}
        onValueChange={(v) => onChange({ transport: v as "http" | "sse" })}
        options={[
          { value: "http", label: "HTTP" },
          { value: "sse", label: "SSE" },
        ]}
        hideLabel
      />
      <div className="hub-mcp-server-field hub-mcp-url-field">
        <Input
          value={row.url}
          placeholder={getString("hub-mcp-url-placeholder")}
          onChange={(e) => onChange({ url: e.target.value })}
          aria-invalid={!!errors.url}
        />
        {errors.url && (
          <span className="hub-mcp-field-error">{errors.url}</span>
        )}
      </div>
      <Button
        variant="ghost"
        size="sm"
        type="button"
        aria-label={getString("ux3-settings-remove-row")}
        onClick={onRemove}
      >
        <XIconSvg size={ICON.xs} />
      </Button>
    </div>
  );
}

export function McpSection(): React.ReactElement {
  const toast = useToast();
  const confirm = useConfirm();
  const [servers, setServers] = useState<McpServerRow[]>([]);
  const [errors, setErrors] = useState<Record<number, FieldErrors>>({});
  const [parseError, setParseError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  // refs tracking latest state to avoid stale closures / nested updater issues
  const serversRef = useRef(servers);
  serversRef.current = servers;
  const errorsRef = useRef(errors);
  errorsRef.current = errors;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const raw = await prefsGetDynamic("mcp.client.servers");
      if (cancelled) return;
      const { servers: parsed, parseError: pe } = parseServers(raw);
      setServers(parsed);
      setParseError(pe);
      setLoaded(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const persist = useCallback(
    async (next: McpServerRow[], fieldErrors: Record<number, FieldErrors>) => {
      // Refuse to persist invalid rows — errors stay inline until fixed.
      if (Object.values(fieldErrors).some((e) => e.name || e.url)) return false;
      try {
        await writePref("mcp.client.servers", JSON.stringify(next));
        return true;
      } catch (e) {
        toast.error(String(e));
        return false;
      }
    },
    [toast],
  );

  const updateRow = useCallback(
    (index: number, patch: Partial<McpServerRow>) => {
      const prev = serversRef.current;
      const next = prev.map((r, i) => (i === index ? { ...r, ...patch } : r));
      const nextErrs = { ...errorsRef.current };
      nextErrs[index] = validateRow(next[index]);
      setServers(next);
      setErrors(nextErrs);
      void persist(next, nextErrs);
    },
    [persist],
  );

  const removeRow = useCallback(
    async (index: number) => {
      // UX-M15：删除是不可撤销的破坏性操作，先确认（对齐 Agent/Tracker 的范式）。
      const row = serversRef.current[index];
      const ok = await confirm({
        title: getString("pref-mcp-client"),
        message: getString("hub-settings-delete-confirm", {
          name: row?.name?.trim() || getString("ux3-settings-mcp-server"),
        }),
        danger: true,
      });
      if (!ok) return;
      const prevServers = serversRef.current;
      const next = prevServers.filter((_, i) => i !== index);
      const nextErrs: Record<number, FieldErrors> = {};
      for (const [k, v] of Object.entries(errorsRef.current)) {
        const idx = Number(k);
        if (idx < index) nextErrs[idx] = v;
        else if (idx > index) nextErrs[idx - 1] = v;
      }
      setServers(next);
      setErrors(nextErrs);
      const persisted = await persist(next, nextErrs);
      if (persisted) toast.success(getString("hub-settings-removed"));
    },
    [confirm, persist, toast],
  );

  const addRow = useCallback(() => {
    // New empty row is invalid by design — errors guide the user; nothing
    // is persisted until the row passes validation. validateRow of the
    // constant empty row is deterministic, so errors are set outside the
    // servers updater (updaters must stay pure — StrictMode double-runs).
    const newIndex = servers.length;
    setServers((prev) => [
      ...prev,
      {
        id: `srv-${Date.now()}`,
        name: "",
        transport: "http" as const,
        url: "",
        enabled: true,
      },
    ]);
    setErrors((prevErr) => ({
      ...prevErr,
      [newIndex]: validateRow({
        id: "",
        name: "",
        transport: "http",
        url: "",
        enabled: true,
      }),
    }));
  }, [servers.length]);

  return (
    <ErrorBoundary>
      <section className="hub-settings-view hub-settings-mcp">
        <SettingsSectionHeader
          title={getString("pref-mcp-client")}
          desc={getString("hub-settings-desc-mcp")}
        />
        <RestartHint>{getString("hub-settings-need-restart")}</RestartHint>
        <Card className="hub-settings-card">
          <div className="hub-settings-card-title">
            {getString("hub-settings-mcp-client-title")}
          </div>
          <div className="hub-settings-card-body">
            <ToggleField
              prefKey="mcp.client.enabled"
              labelKey="pref-mcp-client-enabled"
            />

            <div className="hub-mcp-servers">
              <div className="hub-settings-form-label">
                {getString("pref-mcp-servers")}
              </div>
              {parseError && (
                <div className="hub-mcp-field-error hub-mcp-parse-error">
                  {getString("hub-mcp-parse-error")}
                </div>
              )}
              {loaded && servers.length === 0 && !parseError && (
                <p className="hub-settings-form-desc">
                  {getString("hub-mcp-empty")}
                </p>
              )}
              {servers.map((row, i) => (
                <ServerRowEditor
                  key={row.id}
                  row={row}
                  errors={errors[i] ?? {}}
                  onChange={(patch) => updateRow(i, patch)}
                  onRemove={() => removeRow(i)}
                />
              ))}
              <Button
                variant="ghost"
                size="sm"
                type="button"
                onClick={addRow}
              >
                <PlusIconSvg size={ICON.sm} />
                {getString("hub-mcp-add")}
              </Button>
            </div>

            <TextField
              prefKey="mcp.client.relayUrl"
              labelKey="pref-mcp-relay-url"
            />
          </div>
        </Card>

        <Card className="hub-settings-card">
          <div className="hub-settings-card-title">
            {getString("hub-settings-mcp-server-title")}
          </div>
          <div className="hub-settings-card-body">
            <ToggleField
              prefKey="mcp.server.enabled"
              labelKey="pref-mcp-server-enabled"
            />
            <NumberField
              prefKey="mcp.server.port"
              labelKey="pref-mcp-server-port"
              defaultValue={23124}
              min={1024}
              max={65535}
            />
            <TextField
              prefKey="mcp.server.token"
              labelKey="pref-mcp-server-token"
            />
            <ToggleField
              prefKey="mcp.server.allowWrite"
              labelKey="pref-mcp-server-allow-write"
            />
            <p className="hub-settings-form-desc hub-mcp-server-warning">
              {getString("pref-mcp-server-allow-write-warning")}
            </p>
          </div>
        </Card>
      </section>
    </ErrorBoundary>
  );
}
