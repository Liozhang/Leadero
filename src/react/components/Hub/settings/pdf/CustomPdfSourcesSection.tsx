/**
 * CustomPdfSourcesSection — STRUCTURED editor for pdfFinder.customSources.
 *
 * The pref storage stays a JSON string (pdfFinder.customSources — consumed by
 * PDFFinder.queryCustomSources), but users no longer hand-write JSON: the
 * list renders one row per source with an inline form (enabled/name/
 * urlTemplate/priority) and per-field validation with inline errors. A
 * malformed entry used to be silently dropped by queryCustomSources
 * (filter on urlTemplate.includes("{doi}") + sort), which is exactly the
 * silent-failure class the settings redesign set out to eliminate.
 *
 * Consumption timing: class A (PDFFinder reads on every lookup) — changes
 * take effect immediately, so no restart hint is shown.
 *
 * Mirrors McpSection: parse-with-error → rows → validate-on-change →
 * persist-only-when-valid.
 */
import { Card } from "@/components/ui/card";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { getString } from "../../../../utils/locale";
import { XIconSvg, PlusIconSvg } from "../../../../utils/icons";
import { ICON } from "../../../../utils/iconSizes";
import ErrorBoundary from "@/components/ui/ErrorBoundary";
import { SettingsSectionHeader } from "../shared/SectionHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/Toast";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { Toggle } from "@/components/ui/switch";
import { NumberField as BaseNumberField } from "@/components/ui/number-field";
import { prefsGetDynamic } from "../../../../utils/prefsHelpers";
import { createSerialPrefWriter } from "../../../../utils/serialPrefWriter";
import { safeDebug } from "../../../../../utils/logger";

/** FIFO 序列化 pref 写入：快速连续编辑时保证写入顺序（压测 H3 修复）。 */
const writePref = createSerialPrefWriter();

interface CustomPdfSourceRow {
  id: string;
  name: string;
  urlTemplate: string;
  enabled: boolean;
  priority: number;
}

interface FieldErrors {
  name?: string;
  urlTemplate?: string;
}

function parseSources(raw: string | undefined | null): {
  sources: CustomPdfSourceRow[];
  parseError: string | null;
} {
  if (typeof raw !== "string" || !raw.trim())
    return { sources: [], parseError: null };
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed))
      return { sources: [], parseError: "not-an-array" };
    const sources: CustomPdfSourceRow[] = parsed.map((s: any, i: number) => ({
      id: typeof s?.id === "string" && s.id ? s.id : `src-${Date.now()}-${i}`,
      name: typeof s?.name === "string" ? s.name : "",
      urlTemplate: typeof s?.urlTemplate === "string" ? s.urlTemplate : "",
      enabled: s?.enabled !== false,
      priority:
        typeof s?.priority === "number" && Number.isFinite(s.priority)
          ? s.priority
          : 0,
    }));
    return { sources, parseError: null };
  } catch (e) {
    safeDebug("[Leadero] CustomPdfSourcesSection: " + e);
    return { sources: [], parseError: "invalid-json" };
  }
}

/** Validate one row; returns field-level errors (empty = valid). */
function validateRow(row: CustomPdfSourceRow): FieldErrors {
  const errors: FieldErrors = {};
  if (!row.name.trim()) errors.name = getString("hub-custom-pdf-name-required");
  const tpl = row.urlTemplate.trim();
  if (!tpl) {
    errors.urlTemplate = getString("hub-custom-pdf-template-required");
  } else if (!tpl.includes("{doi}")) {
    errors.urlTemplate = getString("hub-custom-pdf-template-invalid");
  } else {
    try {
      const u = new URL(tpl);
      if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error();
    } catch (e) {
      safeDebug("[Leadero] CustomPdfSourcesSection: " + e);
      errors.urlTemplate = getString("hub-custom-pdf-template-invalid");
    }
  }
  return errors;
}

function SourceRowEditor({
  row,
  errors,
  onChange,
  onRemove,
}: {
  row: CustomPdfSourceRow;
  errors: FieldErrors;
  onChange: (patch: Partial<CustomPdfSourceRow>) => void;
  onRemove: () => void;
}): React.ReactElement {
  return (
    <div className="hub-source-row">
      <span className="hub-source-row-enabled">
        <Toggle
          checked={row.enabled}
          onChange={(v) => onChange({ enabled: v })}
          ariaLabel={row.name.trim() || getString("ux3-settings-pdf-source")}
        />
      </span>
      <div className="hub-source-row-field">
        <Input
          value={row.name}
          placeholder={getString("hub-custom-pdf-name-placeholder")}
          onChange={(e) => onChange({ name: e.target.value })}
          aria-invalid={!!errors.name}
        />
        {errors.name && (
          <span className="hub-source-field-error">{errors.name}</span>
        )}
      </div>
      <div className="hub-source-row-field">
        <Input
          value={row.urlTemplate}
          placeholder={getString("hub-custom-pdf-template-placeholder")}
          onChange={(e) => onChange({ urlTemplate: e.target.value })}
          aria-invalid={!!errors.urlTemplate}
        />
        {errors.urlTemplate && (
          <span className="hub-source-field-error">{errors.urlTemplate}</span>
        )}
      </div>
      <BaseNumberField
        className="hub-source-priority"
        value={Number.isFinite(row.priority) ? row.priority : 0}
        min={0}
        onChange={(v) => onChange({ priority: v ?? 0 })}
        aria-label={getString("ux3-settings-priority")}
      />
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

export function CustomPdfSourcesSection(): React.ReactElement {
  const toast = useToast();
  const confirm = useConfirm();
  const [sources, setSources] = useState<CustomPdfSourceRow[]>([]);
  const [errors, setErrors] = useState<Record<number, FieldErrors>>({});
  const [parseError, setParseError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  // refs tracking latest state to avoid stale closures / nested updater issues
  // (mirrors BackupSection.selectedRef pattern)
  const sourcesRef = useRef(sources);
  sourcesRef.current = sources;
  const errorsRef = useRef(errors);
  errorsRef.current = errors;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const raw = await prefsGetDynamic("pdfFinder.customSources");
      if (cancelled) return;
      const { sources: parsed, parseError: pe } = parseSources(raw);
      setSources(parsed);
      setParseError(pe);
      setLoaded(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const persist = useCallback(
    async (
      next: CustomPdfSourceRow[],
      fieldErrors: Record<number, FieldErrors>,
    ) => {
      // Refuse to persist invalid rows — errors stay inline until fixed.
      if (Object.values(fieldErrors).some((e) => e.name || e.urlTemplate))
        return false;
      try {
        await writePref("pdfFinder.customSources", JSON.stringify(next));
        return true;
      } catch (e) {
        toast.error(String(e));
        return false;
      }
    },
    [toast],
  );

  const updateRow = useCallback(
    (index: number, patch: Partial<CustomPdfSourceRow>) => {
      const prev = sourcesRef.current;
      const next = prev.map((r, i) => (i === index ? { ...r, ...patch } : r));
      const nextErrs = { ...errorsRef.current };
      nextErrs[index] = validateRow(next[index]);
      setSources(next);
      setErrors(nextErrs);
      void persist(next, nextErrs);
    },
    [persist],
  );

  const removeRow = useCallback(
    async (index: number) => {
      // UX-M15：删除是不可撤销的破坏性操作，先确认（对齐 Agent/Tracker 的范式）。
      const row = sourcesRef.current[index];
      const ok = await confirm({
        title: getString("hub-settings-section-custom-pdf-sources"),
        message: getString("hub-settings-delete-confirm", {
          name: row?.name?.trim() || getString("ux3-settings-pdf-source"),
        }),
        danger: true,
      });
      if (!ok) return;
      const prevSources = sourcesRef.current;
      const next = prevSources.filter((_, i) => i !== index);
      const nextErrs: Record<number, FieldErrors> = {};
      for (const [k, v] of Object.entries(errorsRef.current)) {
        const idx = Number(k);
        if (idx < index) nextErrs[idx] = v;
        else if (idx > index) nextErrs[idx - 1] = v;
      }
      setSources(next);
      setErrors(nextErrs);
      const persisted = await persist(next, nextErrs);
      if (persisted) toast.success(getString("hub-settings-removed"));
    },
    [confirm, persist, toast],
  );

  const addRow = useCallback(() => {
    // New empty row is invalid by design — errors guide the user; nothing
    // is persisted until the row passes validation. Errors are set outside
    // the sources updater (updaters must stay pure — StrictMode double-runs);
    // closure length equals prev.length absent interleaved updates.
    const newIndex = sources.length;
    setSources((prev) => [
      ...prev,
      {
        id: `src-${Date.now()}`,
        name: "",
        urlTemplate: "",
        enabled: true,
        priority: prev.length,
      },
    ]);
    setErrors((prevErr) => ({
      ...prevErr,
      [newIndex]: validateRow({
        id: "",
        name: "",
        urlTemplate: "",
        enabled: true,
        priority: newIndex,
      }),
    }));
  }, [sources.length]);

  return (
    <ErrorBoundary>
      <section className="hub-settings-view hub-settings-custom-pdf-sources">
        <SettingsSectionHeader
          title={getString("hub-settings-section-custom-pdf-sources")}
          desc={getString("hub-settings-desc-custom-pdf-sources")}
        />
        <Card className="hub-settings-card">
          <div className="hub-settings-card-body">
            <div className="hub-source-list">
              {parseError && (
                <div className="hub-source-field-error hub-source-parse-error">
                  {getString("hub-custom-pdf-parse-error")}
                </div>
              )}
              {loaded && sources.length === 0 && !parseError && (
                <p className="hub-settings-form-desc">
                  {getString("hub-custom-pdf-empty")}
                </p>
              )}
              {sources.map((row, i) => (
                <SourceRowEditor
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
                {getString("hub-custom-pdf-add")}
              </Button>
            </div>
          </div>
        </Card>
      </section>
    </ErrorBoundary>
  );
}
