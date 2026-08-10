/**
 * validate-data atomic tool — classify parsed rows into 4 buckets
 * against target datasource schema.
 *
 * Buckets:
 *   - valid: passes all checks directly
 *   - autoFixed: low-risk deterministic fixes applied (ISSN format, whitespace, etc.)
 *   - needConfirm: business-judgment fixes (missing fields, abnormal values)
 *   - rejected: unrecoverable (missing required field, all-null)
 *
 * Does NOT write to DB. Used by datasource-manager agent before dryRun/import.
 */

export type ValidateTarget =
  | 'jcr' | 'cass'
  | 'bealls-journals' | 'bealls-publishers' | 'bealls-metrics'
  | 'warning';

export interface ValidateDataArgs {
  target: ValidateTarget;
  rows: Array<Record<string, unknown>>;
  columnMapping?: Record<string, string>; // e.g. { '刊物名': 'journal_name' }
}

export interface ValidateDataResult {
  success: boolean;
  valid: Array<Record<string, unknown>>;
  autoFixed: Array<{ row: Record<string, unknown>; fixes: string[] }>;
  needConfirm: Array<{ row: Record<string, unknown>; reason: string; suggestion?: unknown }>;
  rejected: Array<{ row: Record<string, unknown>; reason: string }>;
  summary: { valid: number; autoFixed: number; needConfirm: number; rejected: number };
  error?: string;
  message?: string;
}

interface SchemaRule {
  requiredColumns: string[];
  columnAliases?: Record<string, string>; // canonical ← alias
  numericColumns?: string[];
  yearColumn?: string;
  validYearRange?: [number, number];
  // per-column normalizers that auto-fix (return undefined = no fix)
  autoFixes?: Record<string, (v: unknown) => unknown>;
  // per-column sanity checks that need user confirmation
  needConfirmChecks?: Array<{
    column: string;
    check: (v: unknown, row: Record<string, unknown>) => boolean;
    reason: string;
    suggestion?: (v: unknown) => unknown;
  }>;
}

const SCHEMA_RULES: Record<ValidateTarget, SchemaRule> = {
  jcr: {
    requiredColumns: ['jcr_year', 'journal_name'],
    columnAliases: {
      journal_name: 'journal_name',
      '刊物名': 'journal_name',
      'Journal Name': 'journal_name',
    },
    numericColumns: ['jif', 'five_year_jif', 'jif_without_self', 'jci', 'jif_rank', 'total_cites'],
    yearColumn: 'jcr_year',
    validYearRange: [1990, new Date().getFullYear() - 1],
    autoFixes: {
      issn: (v) => typeof v === 'string' ? v.replace(/[-\s]/g, '').toUpperCase() : v,
      eissn: (v) => typeof v === 'string' ? v.replace(/[-\s]/g, '').toUpperCase() : v,
      jif: (v) => typeof v === 'string' ? parseFloat(v.replace(/[^0-9.]/g, '')) || v : v,
    },
  },
  cass: {
    requiredColumns: ['cass_year', 'journal_name', 'major_category', 'major_quartile'],
    columnAliases: { '刊物名': 'journal_name' },
    numericColumns: ['major_quartile', 'major_rank', 'major_total'],
    yearColumn: 'cass_year',
    validYearRange: [1990, new Date().getFullYear() - 1],
    autoFixes: {
      issn: (v) => typeof v === 'string' ? v.replace(/[-\s]/g, '').toUpperCase() : v,
      eissn: (v) => typeof v === 'string' ? v.replace(/[-\s]/g, '').toUpperCase() : v,
    },
    needConfirmChecks: [{
      column: 'major_quartile',
      check: (v) => typeof v === 'number' && (v < 1 || v > 4),
      reason: 'major_quartile out of range [1,4]',
      suggestion: () => 4,
    }],
  },
  warning: {
    requiredColumns: ['journal_name', 'warning_year'],
    numericColumns: ['warning_year'],
    yearColumn: 'warning_year',
    validYearRange: [1990, new Date().getFullYear() - 1],
  },
  'bealls-journals': {
    requiredColumns: ['journal_name'],
    autoFixes: {
      journal_name: (v) => typeof v === 'string' ? v.trim() : v,
    },
  },
  'bealls-publishers': {
    requiredColumns: ['publisher_name'],
    autoFixes: {
      publisher_name: (v) => typeof v === 'string' ? v.trim() : v,
    },
  },
  'bealls-metrics': {
    requiredColumns: ['metric_name'],
    autoFixes: {
      metric_name: (v) => typeof v === 'string' ? v.trim() : v,
    },
  },
};

export async function validateData(args: ValidateDataArgs): Promise<ValidateDataResult> {
  const rule = SCHEMA_RULES[args.target];
  if (!rule) {
    return {
      success: false,
      valid: [], autoFixed: [], needConfirm: [], rejected: [],
      summary: { valid: 0, autoFixed: 0, needConfirm: 0, rejected: 0 },
      error: 'UNKNOWN_TARGET',
      message: `Unknown target: ${args.target}`,
    };
  }

  const valid: ValidateDataResult['valid'] = [];
  const autoFixed: ValidateDataResult['autoFixed'] = [];
  const needConfirm: ValidateDataResult['needConfirm'] = [];
  const rejected: ValidateDataResult['rejected'] = [];

  for (const rawRow of args.rows) {
    // 1. Apply column alias mapping (custom overrides built-in)
    const row: Record<string, unknown> = { ...rawRow };
    const aliasMap = { ...(rule.columnAliases ?? {}), ...(args.columnMapping ?? {}) };
    for (const [alias, canonical] of Object.entries(aliasMap)) {
      if (alias in row && !(canonical in row)) {
        row[canonical] = row[alias];
      }
    }

    // 2. Required fields check
    let rejectedReason: string | null = null;
    for (const col of rule.requiredColumns) {
      const v = row[col];
      if (v === undefined || v === null || v === '') {
        rejectedReason = `Missing required field: ${col}`;
        break;
      }
    }
    if (rejectedReason) {
      rejected.push({ row, reason: rejectedReason });
      continue;
    }

    // 3. Auto-fixes
    const fixes: string[] = [];
    for (const [col, fixer] of Object.entries(rule.autoFixes ?? {})) {
      if (col in row) {
        const original = row[col];
        const fixed = fixer(original);
        if (fixed !== original) {
          row[col] = fixed;
          fixes.push(`${col}: ${JSON.stringify(original)} → ${JSON.stringify(fixed)}`);
        }
      }
    }

    // 4. Year range check
    if (rule.yearColumn && rule.validYearRange) {
      const y = Number(row[rule.yearColumn]);
      const [min, max] = rule.validYearRange;
      if (!isNaN(y) && (y < min || y > max)) {
        needConfirm.push({
          row,
          reason: `year out of range [${min}, ${max}]: ${y}`,
          suggestion: max,
        });
        continue;
      }
    }

    // 5. needConfirmChecks
    let pendingConfirm: ValidateDataResult['needConfirm'][number] | null = null;
    for (const check of rule.needConfirmChecks ?? []) {
      if (check.check(row[check.column], row)) {
        pendingConfirm = {
          row,
          reason: check.reason,
          suggestion: check.suggestion ? check.suggestion(row[check.column]) : undefined,
        };
        break;
      }
    }
    if (pendingConfirm) {
      needConfirm.push(pendingConfirm);
      continue;
    }

    // 6. Final routing
    if (fixes.length > 0) {
      autoFixed.push({ row, fixes });
    } else {
      valid.push(row);
    }
  }

  return {
    success: true,
    valid,
    autoFixed,
    needConfirm,
    rejected,
    summary: {
      valid: valid.length,
      autoFixed: autoFixed.length,
      needConfirm: needConfirm.length,
      rejected: rejected.length,
    },
  };
}
