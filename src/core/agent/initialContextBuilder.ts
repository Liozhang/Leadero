import type { AIMessage } from "../../types/ai";
import type { AgentInput, AgentMode } from "../../types/agent";
import { truncate } from "../../utils/truncate";
import { extractItemIds } from "../../utils/extractItemIds";
import { getPref } from "../../utils/prefs";
import chatHistoryStore from "../memory/ChatHistoryStore";
import contextCompactor from "./ContextTruncator";
import ContextBuilder from "./ContextBuilder";
import { sanitizeExternalContent } from "../security/InputSanitizer";
import { PdfParseError } from "../pdf/PdfParseError";

/**
 * Initial message construction + context injection logic, extracted from
 * AgentEngine.executeInternal.
 *
 * These helpers are pure functions of (input, soulId, mode) — they do not
 * require access to AgentEngine state, so no `engine` parameter is needed.
 */

/**
 * Build the initial message list:
 *   1. Load session summary (best-effort)
 *   2. ContextBuilder.buildMessages
 *   3. Time-gap micro-compact when resuming after idle
 */
export async function buildInitialMessages(
  input: AgentInput,
  soulId: string,
  mode: AgentMode,
): Promise<{ messages: AIMessage[]; systemBlocks: any }> {
  let sessionSummary: string | undefined;
  if (input.context?.sessionId) {
    try {
      const session = await chatHistoryStore.getSession(
        input.context.sessionId,
      );
      if (session?.summary) sessionSummary = session.summary;
    } catch (e) {
      Zotero.debug("[Leadero] buildInitialMessages: getSession(" + input.context.sessionId + ") failed: " + e);
    }
  }

  const built = await ContextBuilder.buildMessages(
    soulId,
    input.conversationHistory,
    {
      maxRounds: undefined,
      mode,
      customInstructions: input.customInstructions,
      sessionSummary,
    },
  );
  const messages = built.messages;
  const systemBlocks = built.systemBlocks;

  // Time-gap micro-compact: when resuming a long conversation after idle,
  // compress old tool results to reclaim context space
  if (messages.length > 10 && input.context?.sessionId) {
    try {
      const session = await chatHistoryStore.getSession(
        input.context.sessionId,
      );
      if (session) {
        const gap = Date.now() - session.updatedAt;
        // Configurable thresholds (defaults: 5 min normal, 30 min aggressive)
        const normalThresholdMs =
          (getPref("context.idleCompactThresholdMin") as number) ?? 5;
        const aggressiveThresholdMs =
          (getPref("context.idleAggressiveThresholdMin") as number) ?? 30;
        if (gap > normalThresholdMs * 60 * 1000) {
          contextCompactor.compact(messages, {
            iteration: 0,
            aggressive: gap > aggressiveThresholdMs * 60 * 1000,
          });
        }
      }
    } catch (e) {
      Zotero.debug("[Leadero] buildInitialMessages: time-gap compact failed: " + e);
    }
  }

  return { messages, systemBlocks };
}

/**
 * Append the user message to `messages`, with context injection:
 *   - itemId + auto-injected paper metadata, page text, section index
 *   - selectedText
 *   - collectionId / researchCollectionId / selectedItems
 *   - items-in-context manifest (extracted from earlier tool results)
 */
export async function appendUserMessageWithContext(
  input: AgentInput,
  messages: AIMessage[],
): Promise<void> {
  // Sanitize user-supplied message to defend against prompt injection.
  // (User content may include copy-pasted text from external sources.)
  let userContent = sanitizeExternalContent(input.message);

  userContent = await injectItemsManifest(messages, userContent);

  if (input.context) {
    userContent = await injectContextParts(input, userContent);
  }

  messages.push({
    role: "user",
    content: userContent,
    ...(input.images?.length ? { images: input.images } : {}),
  });
}

/**
 * Build manifest of items seen via tools in earlier conversation rounds.
 * Appends `<items-in-context>` block to `userContent` if any items were seen.
 */
async function injectItemsManifest(
  messages: AIMessage[],
  userContent: string,
): Promise<string> {
  const seenItemIds = new Set<number>();
  for (const m of messages) {
    if (m.role !== "tool") continue;
    const text = m.content || "";
    // Extract [[itemId:N]] patterns (Set dedupes — extractItemIds safe here)
    for (const id of extractItemIds(text)) {
      seenItemIds.add(id);
    }
    // Extract "id":N JSON patterns
    const jsonIdPattern = /"id"\s*:\s*(\d+)/g;
    let match: RegExpExecArray | null;
    while ((match = jsonIdPattern.exec(text)) !== null) {
      const id = parseInt(match[1], 10);
      if (!isNaN(id)) seenItemIds.add(id);
    }
  }

  if (seenItemIds.size === 0) return userContent;

  const manifestLines = [`\n\n<items-in-context>`];
  manifestLines.push(
    `Items already retrieved this session (use these IDs for citations):`,
  );
  let addedCount = 0;
  const MAX_MANIFEST_ITEMS = 30;
  for (const id of seenItemIds) {
    if (addedCount >= MAX_MANIFEST_ITEMS) break; // Budget limit
    try {
      const item = Zotero.Items.get(id);
      if (item) {
        const title = item.getField("title");
        const creator = item.getField("firstCreator");
        const year = (item.getField("date") || "").match(/\d{4}/)?.[0] || "";
        manifestLines.push(
          `- [[itemId:${id}]] ${creator} (${year}) "${title}"`,
        );
        addedCount++;
      }
    } catch (e) {
      Zotero.debug("[Leadero] src\core\agent\initialContextBuilder: " + e);
      /* item may not be loaded */
    }
  }
  manifestLines.push(`</items-in-context>`);
  if (addedCount > 0) {
    userContent += manifestLines.join("\n");
  }
  return userContent;
}

/**
 * Inject context parts (itemId metadata, page text, section tree,
 * selectedText, collectionId, etc.) into `userContent`.
 */
async function injectContextParts(
  input: AgentInput,
  userContent: string,
): Promise<string> {
  const contextParts: string[] = [];
  if (input.context!.itemId) {
    contextParts.push(`Current item ID: ${input.context!.itemId}`);

    // Auto-inject paper metadata when itemId is present (e.g. Reader Copilot)
    try {
      const item = await Zotero.Items.getAsync(input.context!.itemId);
      if (item) {
        const title = item.getField("title");
        const abstract = item.getField("abstractNote");
        const creatorsArr = item.getCreators?.() ?? [];
        const creators =
          creatorsArr.length > 0
            ? creatorsArr
                .map((c: any) => {
                  const last = c.lastName || "";
                  const first = c.firstName || "";
                  return first ? `${last}, ${first}` : last;
                })
                .join("; ")
            : "";
        const journal = item.getField("publicationTitle");
        const year = item.getField("date");
        const doi = item.getField("DOI");
        const numPages = item.getField("numPages");

        if (title) contextParts.push(`Paper: ${title}`);
        if (creators) contextParts.push(`Authors: ${creators}`);
        if (abstract) contextParts.push(`Abstract: ${abstract}`);
        const extras: string[] = [];
        if (journal) extras.push(journal);
        if (year) extras.push(year);
        if (doi) extras.push(`DOI: ${doi}`);
        if (numPages) extras.push(`${numPages} pages`);
        if (extras.length > 0) contextParts.push(extras.join(", "));
      }
    } catch (e) {
      Zotero.debug("[Leadero] injectContextParts: item lookup failed (itemId=" + input.context!.itemId + "): " + e);
    }

    // Auto-inject current page text if PDF reader is active
    try {
      const { getCurrentPageText } = await import("../pdf/PageExtractor");
      const pageCtx = await getCurrentPageText();
      if (pageCtx && pageCtx.itemId === input.context!.itemId) {
        // PDF text is external content — sanitize before injecting into prompt
        const sanitizedPageText = sanitizeExternalContent(pageCtx.text);
        // Truncate to 3000 chars to bound per-turn context cost. Most pages
        // fit within this; only unusually dense pages are trimmed.
        const truncatedPageText = truncate(sanitizedPageText, 3000);
        contextParts.push(
          `Current page (${pageCtx.pageNumber}): ${truncatedPageText}`,
        );
      }
    } catch (e) {
      if (e instanceof PdfParseError) {
        // Parse failures are surfaced in-band so the model can tell the user
        // why page context is missing (no silent degradation).
        contextParts.push(`Current page unavailable: ${e.message}`);
      } else {
        Zotero.debug("[Leadero] injectContextParts: page text extraction failed (itemId=" + input.context!.itemId + "): " + e);
      }
    }

    // Auto-inject section structure index from cached SectionTree
    try {
      const { default: sectionTreeCache } =
        await import("../pdf/SectionTreeCache");
      const tree = sectionTreeCache.get(input.context!.itemId);
      if (tree && tree.sections.length > 0) {
        const { buildSectionIndex } = await import("../pdf/SectionTreeBuilder");
        const index = buildSectionIndex(tree);
        // Truncate to 1500 chars to cover more sections
        const truncated = truncate(index, 1500, { suffix: "\n..." });
        const wordInfo =
          tree.totalPages > 0
            ? ` (${tree.totalPages} pages, ${tree.sections.reduce((s, n) => s + n.charCount, 0)} chars total)`
            : "";
        contextParts.push(
          `Paper sections${wordInfo}, use read-document (mode=section) to get full text instantly:\n${truncated}`,
        );
      }
    } catch (e) {
      Zotero.debug("[Leadero] injectContextParts: section tree unavailable (itemId=" + input.context!.itemId + "): " + e);
    }
  }
  if (input.context!.selectedText) {
    contextParts.push(`Selected text: "${input.context!.selectedText}"`);
  }
  if (input.context!.collectionId) {
    contextParts.push(`Current collection ID: ${input.context!.collectionId}`);
  }
  if (input.context!.researchCollectionId) {
    contextParts.push(
      `Research collection ID: ${input.context!.researchCollectionId} (IMPORTANT: all create-item, download-and-attach-pdf, and manage-attachments (download/snapshot actions) calls MUST include collectionId: ${input.context!.researchCollectionId})`,
    );
  }
  if (input.context!.selectedItems?.length) {
    contextParts.push(
      `Selected item IDs: [${input.context!.selectedItems.join(", ")}]`,
    );
  }
  if (contextParts.length > 0) {
    userContent += `\n\n[Context: ${contextParts.join("; ")}]`;
  }
  return userContent;
}
