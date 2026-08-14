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
import React, { useCallback, useEffect, useState } from "react";
import { getString } from "../../../utils/locale";
import ErrorBoundary from "@/components/ui/ErrorBoundary";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/Toast";
import { prefsGetDynamic } from "../../../utils/prefsHelpers";
import { createSerialPrefWriter } from "../../../utils/serialPrefWriter";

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
      priority: typeof s?.priority === "number" && Number.isFinite(s.priority) ? s.priority : 0,
    }));
    return { sources, parseError: null };
  } catch {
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
    } catch {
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
      <label className="hub-mcp-server-enabled">
        <input
          type="checkbox"
          checked={row.enabled}
          onChange={(e) => onChange({ enabled: e.target.checked })}
        />
      </label>
      <div className="hub-mcp-server-field">
        <Input
          value={row.name}
          placeholder={getString("hub-custom-pdf-name-placeholder")}
          onChange={(e) => onChange({ name: e.target.value })}
          aria-invalid={!!errors.name}
        />
        {errors.name && (
          <span className="hub-mcp-field-error">{errors.name}</span>
        )}
      </div>
      <div className="hub-mcp-server-field">
        <Input
          value={row.urlTemplate}
          placeholder={getString("hub-custom-pdf-template-placeholder")}
          onChange={(e) => onChange({ urlTemplate: e.target.value })}
          aria-invalid={!!errors.urlTemplate}
        />
        {errors.urlTemplate && (
          <span className="hub-mcp-field-error">{errors.urlTemplate}</span>
        )}
      </div>
      <input
        className="hub-source-priority"
        type="number"
        value={Number.isFinite(row.priority) ? row.priority : 0}
        onChange={(e) =>
          onChange({ priority: Number(e.target.value) })
        }
      />
      <Button variant="ghost" size="sm" type="button" onClick={onRemove}>
        ×
      </Button>
    </div>
  );
}

export function CustomPdfSourcesSection(): React.ReactElement {
  const toast = useToast();
  const [sources, setSources] = useState<CustomPdfSourceRow[]>([]);
  const [errors, setErrors] = useState<Record<number, FieldErrors>>({});
  const [parseError, setParseError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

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
    async (next: CustomPdfSourceRow[], fieldErrors: Record<number, FieldErrors>) => {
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
      setSources((prev) => {
        const next = prev.map((r, i) => (i === index ? { ...r, ...patch } : r));
        setErrors((prevErr) => {
          const nextErrs = { ...prevErr };
          nextErrs[index] = validateRow(next[index]);
          void persist(next, nextErrs);
          return nextErrs;
        });
        return next;
      });
    },
    [persist],
  );

  const removeRow = useCallback(
    (index: number) => {
      setSources((prev) => {
        const next = prev.filter((_, i) => i !== index);
        setErrors((prevErr) => {
          const nextErrs: Record<number, FieldErrors> = {};
          for (const [k, v] of Object.entries(prevErr)) {
            const idx = Number(k);
            if (idx < index) nextErrs[idx] = v;
            else if (idx > index) nextErrs[idx - 1] = v;
          }
          void persist(next, nextErrs);
          return nextErrs;
        });
        return next;
      });
    },
    [persist],
  );

  const addRow = useCallback(() => {
    setSources((prev) => {
      const next = [
        ...prev,
        {
          id: `src-${Date.now()}`,
          name: "",
          urlTemplate: "",
          enabled: true,
          priority: prev.length,
        },
      ];
      // New empty row is invalid by design — errors guide the user; nothing
      // is persisted until the row passes validation.
      setErrors((prevErr) => ({
        ...prevErr,
        [next.length - 1]: validateRow(next[next.length - 1]),
      }));
      return next;
    });
  }, []);

  return (
    <ErrorBoundary>
      <section className="hub-settings-view hub-settings-custom-pdf-sources">
        <header className="hub-settings-view-header">
          <h2 className="hub-settings-view-title">
            {getString("hub-settings-section-custom-pdf-sources")}
          </h2>
        </header>
        <p className="hub-settings-view-desc">
          {getString("hub-settings-desc-custom-pdf-sources")}
        </p>
        <div className="hub-settings-card">
          <div className="hub-settings-card-body">
            <div className="hub-mcp-servers">
              {parseError && (
                <div className="hub-mcp-field-error hub-mcp-parse-error">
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
              <Button variant="outline" size="sm" type="button" onClick={addRow}>
                + {getString("hub-custom-pdf-add")}
              </Button>
            </div>
          </div>
        </div>
      </section>
    </ErrorBoundary>
  );
}
