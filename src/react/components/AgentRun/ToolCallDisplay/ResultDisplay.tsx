/**
 * ResultDisplay — Routes tool call results to specialized renderers.
 * Detects tool name and result structure to pick the right component.
 */

import React from 'react';
import { SearchResultDisplay } from './SearchResultDisplay';
import { NotePreview } from './NotePreview';
import { CodeResultDisplay } from './CodeResultDisplay';
import { PdfExcerptDisplay } from './PdfExcerptDisplay';
import { KeyValueTable } from './KeyValueTable';
import { TextPreview } from './TextPreview';
import { ImageResultDisplay } from './ImageResultDisplay';
import { PaperImagesDisplay } from './PaperImagesDisplay';
import { DiffDisplay } from './DiffDisplay';
import { MetricsDisplay } from './MetricsDisplay';
import { safeDebug } from "../../../../utils/logger";

interface ResultDisplayProps {
  toolName: string;
  result: any;
  /** Parsed tool arguments (for diff display) */
  args?: Record<string, any>;
  /** Pre-execution state for diff display */
  preState?: any;
}

/** Tool names that should use DiffDisplay for result rendering */
const DIFF_TOOLS = new Set([
  'replace-in-note',
  'replace-note-content',
  'append-to-note',
  'insert-at-heading',
  'mark-pdf-text',
  'update-annotation',
  'delete-annotation',
]);

/** Attempt to parse a JSON string result into an object.
 *  AgentEngine JSON.stringify()'s object results for AI context,
 *  but downstream renderers need the original object structure. */
function tryParseResult(result: any): any {
  if (typeof result !== 'string') return result;
  const trimmed = result.trim();
  if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) return result;
  try {
    return JSON.parse(trimmed);
  } catch (e) {
    safeDebug("[Leadero] ResultDisplay: " + e);
    return result;
  }
}

export const ResultDisplay: React.FC<ResultDisplayProps> = ({ toolName, result, args, preState }) => {
  if (result === undefined || result === null) return null;

  // Parse stringified JSON so downstream renderers receive structured data
  result = tryParseResult(result);

  const name = toolName.toLowerCase();

  // Diff tools — specialized before/after display
  if (DIFF_TOOLS.has(toolName)) {
    return (
      <DiffDisplay
        toolName={toolName}
        args={args || {}}
        result={typeof result === 'object' && !Array.isArray(result) ? result : {}}
        preState={preState}
      />
    );
  }

  // SVG content from any tool result
  if (typeof result === 'string' && result.trim().startsWith('<svg')) {
    return <ImageResultDisplay result={{ svgContent: result }} />;
  }
  if (result?.svg && typeof result.svg === 'string') {
    return <ImageResultDisplay result={{ svgContent: result.svg, prompt: result.prompt }} />;
  }

  // Paper image extraction (has images array) → grid display
  if (result?.images && Array.isArray(result.images)) {
    return <PaperImagesDisplay result={result} />;
  }

  // Image result with direct content (base64/url/svg)
  if (result?.base64 || result?.url) {
    return <ImageResultDisplay result={result} />;
  }

  // Metrics extraction (C4) → key-numbers card
  if (name === 'extract-paper-metrics' && result?.metrics) {
    return <MetricsDisplay metrics={result.metrics} method={result.method} />;
  }

  // Search tools → check for array of results
  if (/search|find|recommend|discover/.test(name)) {
    const results = extractResults(result);
    if (Array.isArray(results) && results.length > 0) {
      return <SearchResultDisplay results={results} />;
    }
  }

  // Note tools (create-note, etc.)
  if (/note/.test(name) && /create|update|append|write/.test(name)) {
    return <NotePreview result={result} />;
  }

  // Code execution
  if (/execute|run/.test(name) && /code/.test(name)) {
    return <CodeResultDisplay result={result} />;
  }

  // PDF text extraction
  if (/pdf|text/.test(name) && /get|extract|parse/.test(name)) {
    return <PdfExcerptDisplay result={result} />;
  }

  // JSON array with title field → likely search results
  if (Array.isArray(result) && result.length > 0 && result[0]?.title) {
    return <SearchResultDisplay results={result} />;
  }

  // Object → key-value table
  if (typeof result === 'object' && !Array.isArray(result)) {
    return <KeyValueTable data={result} />;
  }

  // String → text preview
  if (typeof result === 'string') {
    return <TextPreview content={result} />;
  }

  // Fallback: try to stringify
  return <TextPreview content={String(result)} />;
};

/** Extract results array from various response shapes */
function extractResults(result: any): any[] | null {
  if (Array.isArray(result)) return result;
  if (result?.results && Array.isArray(result.results)) return result.results;
  if (result?.data && Array.isArray(result.data)) return result.data;
  if (result?.items && Array.isArray(result.items)) return result.items;
  if (result?.papers && Array.isArray(result.papers)) return result.papers;
  return null;
}
