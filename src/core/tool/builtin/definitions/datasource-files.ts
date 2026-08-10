/**
 * Datasource file tool definitions.
 *
 * Backs the datasource-management agent: read raw text, parse CSV / JSON
 * into structured rows, and validate rows against target schemas before
 * dry-run / import. Handlers live in ./atomic/ and are registered in
 * ../registry.ts.
 *
 * @module core/tool/builtin/definitions/datasource-files
 */

import type { ToolConfig } from "../../../../types/tool";

const now = Date.now();

const definitions: ToolConfig[] = [
  {
    id: "read-file",
    name: "Read File",
    description:
      "Read text content from an absolute file path. Use for txt/md/small json. " +
      "Auto-strips UTF-8 BOM. Rejects xlsx (use CSV instead). " +
      "Hard cap: 5MB. Default: 1MB (use maxBytes to override).",
    category: "datasource",
    parameters: [
      {
        name: "path",
        type: "string",
        description: "Absolute file path",
        required: true,
      },
      {
        name: "maxBytes",
        type: "number",
        description: "Max bytes to read (default 1048576, hard cap 5242880)",
        required: false,
        minimum: 1024,
        maximum: 5242880,
      },
    ],
    handler: "readFile",
    isPreset: true,
    createdAt: now,
    updatedAt: now,
  },
  {
    id: "parse-csv",
    name: "Parse CSV File",
    description:
      "Parse CSV file into structured rows. Handles quoted fields, multi-line, BOM, " +
      "auto-detects delimiter (comma/semicolon/tab/pipe). Use for CSV imports.",
    category: "datasource",
    parameters: [
      {
        name: "path",
        type: "string",
        description: "Absolute file path",
        required: true,
      },
      {
        name: "delimiter",
        type: "string",
        description: "Delimiter: ',' ';' '\\t' '|' or 'auto' (default)",
        required: false,
        enum: [",", ";", "\\t", "|", "auto"],
      },
      {
        name: "hasHeader",
        type: "boolean",
        description: "Whether first row is header (default true)",
        required: false,
      },
      {
        name: "maxRows",
        type: "number",
        description: "Max rows to return (hard cap 50000)",
        required: false,
        minimum: 1,
        maximum: 50000,
      },
    ],
    handler: "parseCsvFile",
    isPreset: true,
    createdAt: now,
    updatedAt: now,
  },
  {
    id: "parse-json",
    name: "Parse JSON File",
    description:
      "Parse JSON file. Validates structure. Optional RFC 6901 jsonPointer extracts sub-section " +
      "(e.g. '/data' extracts array from { year, data: [...] }).",
    category: "datasource",
    parameters: [
      {
        name: "path",
        type: "string",
        description: "Absolute file path",
        required: true,
      },
      {
        name: "jsonPointer",
        type: "string",
        description: "RFC 6901 pointer, e.g. '/data'",
        required: false,
      },
    ],
    handler: "parseJsonFile",
    isPreset: true,
    createdAt: now,
    updatedAt: now,
  },
  {
    id: "validate-data",
    name: "Validate Datasource Rows",
    description:
      "Validate parsed rows against target datasource schema. Returns 4-bucket classification: " +
      "valid/autoFixed/needConfirm/rejected. Does NOT write to DB.",
    category: "datasource",
    parameters: [
      {
        name: "target",
        type: "string",
        description: "Target datasource",
        required: true,
        enum: [
          "jcr",
          "cass",
          "bealls-journals",
          "bealls-publishers",
          "bealls-metrics",
          "warning",
        ],
      },
      {
        name: "rows",
        type: "array",
        description: "Rows from parse-csv or parse-json",
        required: true,
      },
      {
        name: "columnMapping",
        type: "object",
        description:
          "Override default column alias mapping, e.g. { '刊物名': 'journal_name' }",
        required: false,
      },
    ],
    handler: "validateData",
    isPreset: true,
    createdAt: now,
    updatedAt: now,
  },
];

export default definitions;
