import re

filepath = 'src/bridge/handlers/sendMessage.ts'
with open(filepath, 'r', encoding='utf-8') as f:
    content = f.read()

# 1. Insert helper functions before handleSendMessage
helpers = '''
/** Validate send payload — reject empty content with no attachments. */
function validateSendPayload(content: string, attachments: any[] | undefined): boolean {
  if (!content?.trim() && !(attachments?.length)) return false;
  return true;
}

/** Handle busy-session case: save user message best-effort, then error out. */
async function handleBusySession(
  ctx: BridgeContext, engine: any, activeSid: string, state: any,
  api: any, content: string, attachments: any[] | undefined,
): Promise<boolean> {
  if (engine.getState().status !== "executing") return false;
  try {
    if (activeSid !== state.sessionId) {
      ctx.setState({ sessionId: activeSid });
      const session = await api.session.getSession(activeSid).catch((): null => null);
      ctx.setState({ sessionPersisted: !!session });
      PermissionManager.clearSessionCache(activeSid);
    }
    await ctx.ensureSessionPersisted();
    await api.chat.addMessage(activeSid, ctx.getState().soulId, 'user', content, {
      attachments: attachments?.length ? attachments : undefined,
    });
    ctx.notify('progress', { type: 'user_message_added', sessionId: activeSid });
  } catch { /* best-effort save */ }
  ctx.notify('progress', { type: 'error', sessionId: activeSid, error: getString('multi-agent-busy-in-session') });
  return true;
}

/** Sync sessionId into ctx state when React switched sessions. */
async function syncSessionIfNeeded(ctx: BridgeContext, activeSid: string, state: any, api: any): Promise<void> {
  if (activeSid !== state.sessionId) {
    ctx.setState({ sessionId: activeSid });
    const session = await api.session.getSession(activeSid).catch((): null => null);
    ctx.setState({ sessionPersisted: !!session });
    PermissionManager.clearSessionCache(activeSid);
  }
}

/** Persist the user message and emit progress events. */
async function persistUserMessage(
  ctx: BridgeContext, api: any, activeSid: string, soulId: string, content: string, attachments: any[] | undefined,
): Promise<void> {
  await api.chat.addMessage(activeSid, soulId, 'user', content, {
    attachments: attachments?.length ? attachments : undefined,
  });
  ctx.notify('progress', { type: 'user_message_added', sessionId: activeSid });
}

/** Load and resolve session context (mode-aware item/collection injection, lazy PDF structure). */
export async function loadSessionContext(ctx: BridgeContext, activeSid: string, api?: any): Promise<any> {
  let sessionContext: any = undefined;
  if (api) {
    try {
      const session = await api.session.getSession(activeSid);
      if (session?.context) sessionContext = session.context;
    } catch { /* session may not exist yet */ }
  }

  // Real-time context resolution: item context only in sidebar mode
  // Collection context is resolved in BOTH modes
  try {
    const { resolve: resolveContext } = await import("../../core/context/CurrentContextResolver");
    const liveCtx = resolveContext();

    if (ctx.isSidebarMode()) {
      // Item context only in sidebar mode (standalone window should not auto-fetch reader context)
      if (!sessionContext?.itemId && liveCtx.primaryItemId) {
        sessionContext = sessionContext || {};
        sessionContext.itemId = liveCtx.primaryItemId;
      }
      if (!sessionContext?.selectedItems?.length && liveCtx.selectedItemIds.length > 0) {
        sessionContext = sessionContext || {};
        sessionContext.selectedItems = liveCtx.selectedItemIds;
      }
    } else {
      // Standalone mode: clear persisted item context so it only comes from explicit chip attachments
      if (sessionContext) {
        delete sessionContext.itemId;
        delete sessionContext.selectedItems;
      }
    }

    // Collection context in BOTH modes
    if (!sessionContext?.collectionId && liveCtx.collection) {
      sessionContext = sessionContext || {};
      sessionContext.collectionId = liveCtx.collection.id;
    }
  } catch {
    // Context resolution is best-effort
  }

  // --- Lazy PDF structure extraction (Reader sidebar only) ---
  if (sessionContext?.itemId) {
    try {
      const { default: sectionTreeCache } = await import("../../core/pdf/SectionTreeCache");
      await sectionTreeCache.getOrBuild(sessionContext.itemId);
    } catch { /* structure extraction is best-effort */ }
  }

  return sessionContext;
}

/** Parse attachments into enriched content + agent images, returning mutated sessionContext separately. */
async function parseAttachments(
  attachments: any[] | undefined, content: string, sessionContext: any,
): Promise<{ enrichedContent: string; agentImages: Array<{ type: 'image_url'; dataUrl: string }>; sessionContext: any }> {
  let enrichedContent = content;
  const agentImages: Array<{ type: 'image_url'; dataUrl: string }> = [];

  if (!attachments?.length) return { enrichedContent, agentImages, sessionContext };

  // 1. Images → AgentInput.images
  const imageAtts = attachments.filter((a: any) => a.type === 'image');
  if (imageAtts.length > 0) {
    agentImages.push(...imageAtts.map((a: any) => ({ type: 'image_url' as const, dataUrl: a.content })));
  }

  // 2. Zotero items → extract metadata and append to content
  const itemAtts = attachments.filter((a: any) => a.type === 'zotero-item');
  if (itemAtts.length > 0) {
    const itemParts: string[] = [];
    for (const att of itemAtts) {
      try {
        const item = await Zotero.Items.getAsync(parseInt(att.content));
        if (item) {
          const title = item.getField('title') || '';
          const authors = item.getField('firstCreator') || '';
          const year = item.getField('year') || item.getField('date') || '';
          const abstractNote = item.getField('abstractNote') || '';
          const doi = item.getField('DOI') || '';
          const itemType = item.itemType || '';
          const abstract = truncate(abstractNote, 800);
          itemParts.push(
            `---\\nAttached Item: ${title}\\n` +
            `Type: ${itemType}\\n` +
            `Authors: ${authors}\\n` +
            `Year: ${year}\\n` +
            `DOI: ${doi || 'N/A'}\\n` +
            `Abstract: ${abstract || 'N/A'}\\n---`
          );
        }
      } catch { /* item not found */ }
    }
    if (itemParts.length > 0) {
      enrichedContent += '\\n\\n' + itemParts.join('\\n\\n');
    }
  }

  // 3. Quotes → inject quoted text with metadata
  const quoteAtts = attachments.filter((a: any) => a.type === 'quote');
  if (quoteAtts.length > 0) {
    for (const att of quoteAtts) {
      try {
        const q = JSON.parse(att.content);
        if (q.text) {
          const meta: string[] = [];
          if (q.title) meta.push(q.title);
          meta.push(`p.${q.page}`);
          if (q.chapter) meta.push(q.chapter);
          enrichedContent += `\\n\\n> ${q.text}\\n> — ${meta.join(', ')}`;
        }
      } catch { /* malformed quote JSON */ }
    }
  }

  // 4. Zotero collection → inject collection context
  const collectionAtts = attachments.filter((a: any) => a.type === 'zotero-collection');
  if (collectionAtts.length > 0) {
    const colAtt = collectionAtts[collectionAtts.length - 1];
    const count = colAtt.itemCount ?? '?';
    enrichedContent += `\\n\\n[Active Collection: ${colAtt.name} (ID: ${colAtt.content}, ${count} items)]`;
    if (!sessionContext) sessionContext = {};
    sessionContext.collectionId = parseInt(colAtt.content);
  }

  // 5. file-path attachments → reveal absolute paths
  const filePathAtts = attachments.filter((a: any) => a.type === 'file-path');
  if (filePathAtts.length > 0) {
    const lines = filePathAtts.map((a: any) => {
      const size = a.size ? ` (${formatSize(a.size)})` : '';
      return `- ${a.content}${size}`;
    });
    enrichedContent += '\\n\\n[Attached files for this turn — use read-file/parse-csv/parse-json tools to read them]\\n' + lines.join('\\n');
  }

  // 6. Legacy PDF/text files (drag-drop, no path) → filename hint
  const legacyFileAtts = attachments.filter((a: any) =>
    (a.type === 'pdf' || a.type === 'text' || a.type === 'other' || a.type === 'file') &&
    a.type !== 'file-path'
  );
  if (legacyFileAtts.length > 0) {
    const fileNames = legacyFileAtts.map((a: any) => a.name || a.content).filter(Boolean);
    if (fileNames.length > 0) {
      enrichedContent += '\\n\\n[Attached files (no path available): ' + fileNames.join(', ') + ']';
    }
  }

  return { enrichedContent, agentImages, sessionContext };
}

/** Resolve agent routing configuration for a given agentId / mode. */
function resolveRoutingConfig(ctx: BridgeContext, isReaderWithItem: boolean, agentId: string | undefined): {
  allowedTools: string[] | undefined;
  autoApprove: string[] | undefined;
  alwaysConfirm: string[] | undefined;
  soulId: string | undefined;
  temperature: number | undefined;
} {
  try {
    const config = resolveAgentConfig(ctx, isReaderWithItem ? 'reader-copilot' : (agentId || ''));
    if (config) {
      return {
        allowedTools: config.routedAllowedTools,
        autoApprove: config.routedAutoApprove,
        alwaysConfirm: config.routedAlwaysConfirm,
        soulId: config.routedSoulId,
        temperature: config.routedTemperature,
      };
    }
  } catch (e) {
    Zotero.debug("[Leadero] Agent lookup failed: " + e);
  }
  return { allowedTools: undefined, autoApprove: undefined, alwaysConfirm: undefined, soulId: undefined, temperature: undefined };
}

/** Save assistant result: content, timeline, progress, title generation. */
async function saveAssistantResult(
  ctx: BridgeContext, api: any, activeSid: string, soulId: string, result: any,
): Promise<void> {
  const isCancelled = (result as any)?.cancelled === true;
  const hasToolActions = (result?.actions?.length ?? 0) > 0;
  let saveContent = result?.content || '';
  if (!saveContent && hasToolActions && !isCancelled) {
    saveContent = getString('agent-tool-only-response');
  }
  // Surface metadata fabrication warnings inline (MetadataVerifier result).
  // Skipped on cancel/empty to avoid appending to a placeholder.
  if (saveContent && !isCancelled) {
    saveContent = appendMetadataWarnings(saveContent, (result as any)?.metadataMismatches);
  }
  if (saveContent) {
    const timeline = buildTimeline(result!.actions ?? [], result!.thinkingSteps ?? []);
    const progressSteps: ProgressStep[] = timeline.map((t: any) => ({
      type: t.type,
      content: t.content ?? '',
      name: t.name,
      args: t.args,
      result: t.result,
      success: t.success,
      status: t.status,
      subTimeline: t._subTimeline,
    }));
    await api.chat.addMessage(activeSid, soulId, 'assistant', saveContent, {
      model: result!.modelId || undefined,
      tokens: result!.usage ? {
        prompt: result!.usage.promptTokens,
        completion: result!.usage.completionTokens,
        total: result!.usage.totalTokens,
        cacheRead: (result!.usage as any).cacheReadTokens,
        cacheWrite: (result!.usage as any).cacheWriteTokens,
        reasoning: (result!.usage as any).reasoningTokens,
      } : undefined,
      timeline,
      progressSteps,
    });
  }

  // Auto-generate session title
  chatHistoryStore.generateSessionTitle(activeSid).then((title: any) => {
    if (title) {
      ctx.notify('progress', { type: 'session_title_updated', sessionId: activeSid, title });
    }
  }).catch(() => {});

  ctx.notify('progress', { type: 'execution_end', sessionId: activeSid });
}

/** Handle sendMessage execution errors (abort/cancel vs unexpected). */
async function handleSendMessageError(ctx: BridgeContext, api: any, activeSid: string, err: any): Promise<void> {
  if (err?.message?.includes('abort') || err?.message?.includes('cancel')) {
    ctx.notify('progress', { type: 'execution_end', sessionId: activeSid });
    ctx.notify('progress', { type: 'execution_cancelled', sessionId: activeSid });
    return;
  }
  // Error event MUST fire regardless of whether addMessage succeeds,
  // otherwise the UI stays stuck in executing state.
  try { await api.chat.addMessage(activeSid, ctx.getState().soulId, 'error', `Error: ${err.message}`); } catch { /* best-effort */ }
  ctx.notify('progress', { type: 'error', sessionId: activeSid, error: err.message, info: { message: err.message } });
}

'''

# Find the handleSendMessage function
start_marker = '/** Handle sendMessage action */\nexport async function handleSendMessage(ctx: BridgeContext, payload: any): Promise<void> {'
end_marker = '\n}\n\n/** Handle regenerateMessage action */'

start_idx = content.find(start_marker)
if start_idx == -1:
    print("ERROR: Could not find handleSendMessage start marker")
    exit(1)

end_idx = content.find(end_marker, start_idx)
if end_idx == -1:
    print("ERROR: Could not find handleSendMessage end marker")
    exit(1)

# Build new function
new_function = '''/** Handle sendMessage action */
export async function handleSendMessage(ctx: BridgeContext, payload: any): Promise<void> {
  const { content, sessionId: sid, attachments, _options, customInstructions, agentId } = payload;
  const api = ctx.getApi();
  if (!api) return;

  const state = ctx.getState();
  const activeSid = sid || state.sessionId;

  // 1. Validate payload
  if (!validateSendPayload(content, attachments)) return;

  // 2. Check execution status
  const engine = agentEngineFactory.create(activeSid);
  if (await handleBusySession(ctx, engine, activeSid, state, api, content, attachments)) return;

  try {
    // 3. Sync session if React switched
    await syncSessionIfNeeded(ctx, activeSid, state, api);
    await ctx.ensureSessionPersisted();

    // 4. Save user message
    await persistUserMessage(ctx, api, activeSid, ctx.getState().soulId, content, attachments);
    ctx.notify('progress', { type: 'execution_start', sessionId: activeSid });

    // 5. Load history
    const history: ChatMessage[] = await api.chat.getMessages(activeSid);

    // 6. Resolve session context
    const sessionContext = await loadSessionContext(ctx, activeSid, api);

    // 7. Parse attachments
    const attachResult = await parseAttachments(attachments, content, sessionContext);
    const enrichedContent = attachResult.enrichedContent;
    const agentImages = attachResult.agentImages;
    const finalSessionContext = attachResult.sessionContext;

    // 8. Resolve agent routing
    const isReaderWithItem = ctx.isSidebarMode() && finalSessionContext?.itemId && !agentId;
    const {
      routedAllowedTools,
      routedAutoApprove,
      routedAlwaysConfirm,
      routedSoulId,
      routedTemperature,
    } = resolveRoutingConfig(ctx, isReaderWithItem, agentId);

    // Set agent-specific permissions for this execution
    PermissionManager.setAgentPermissions(routedAutoApprove, routedAlwaysConfirm);
    PermissionManager.setActiveSession(activeSid);

    // 9. Execute agent
    const result = await executeAgent(
      ctx, activeSid, enrichedContent,
      history
        .filter((m: ChatMessage) => m.role === 'user' || m.role === 'assistant')
        .map((m: ChatMessage) => ({ role: m.role, content: m.content })),
      finalSessionContext,
      agentImages.length > 0 ? agentImages : undefined,
      customInstructions,
      routedAllowedTools,
      routedAutoApprove,
      routedAlwaysConfirm,
      routedSoulId,
      routedTemperature,
      "chat",
    );

    // 10. Save assistant result
    await saveAssistantResult(ctx, api, activeSid, ctx.getState().soulId, result);
  } catch (err: any) {
    await handleSendMessageError(ctx, api, activeSid, err);
  } finally {
    // Always clear agent-specific permissions after execution
    PermissionManager.clearAgentPermissions();
  }
}

/** Handle regenerateMessage action */'''

# Replace in content
new_content = content[:start_idx] + helpers + new_function + content[end_idx + len(end_marker):]

# 2. Replace session context logic in handleRegenerateMessage with loadSessionContext
old_regen = '''    // Resolve session context with same mode-aware logic as sendMessage
    let sessionContext: any = undefined;
    try {
      const session = await api.session.getSession(sessionId);
      if (session?.context) sessionContext = session.context;
    } catch { /* session may not exist */ }

    try {
      const { resolve: resolveContext } = await import("../../core/context/CurrentContextResolver");
      const liveCtx = resolveContext();

      if (ctx.isSidebarMode()) {
        if (!sessionContext?.itemId && liveCtx.primaryItemId) {
          sessionContext = sessionContext || {};
          sessionContext.itemId = liveCtx.primaryItemId;
        }
        if (!sessionContext?.selectedItems?.length && liveCtx.selectedItemIds.length > 0) {
          sessionContext = sessionContext || {};
          sessionContext.selectedItems = liveCtx.selectedItemIds;
        }
      } else {
        if (sessionContext) {
          delete sessionContext.itemId;
          delete sessionContext.selectedItems;
        }
      }

      // Collection context in BOTH modes (same as sendMessage)
      if (!sessionContext?.collectionId && liveCtx.collection) {
        sessionContext = sessionContext || {};
        sessionContext.collectionId = liveCtx.collection.id;
      }
    } catch { /* context resolution is best-effort */ }

    // Lazy PDF structure extraction (same as sendMessage)
    if (sessionContext?.itemId) {
      try {
        const { default: sectionTreeCache } = await import("../../core/pdf/SectionTreeCache");
        await sectionTreeCache.getOrBuild(sessionContext.itemId);
      } catch { /* structure extraction is best-effort */ }
    }'''

new_regen = '''    const sessionContext = await loadSessionContext(ctx, sessionId, api);'''

if old_regen in new_content:
    new_content = new_content.replace(old_regen, new_regen)
else:
    print("WARNING: Could not find regenerate block to replace")

with open(filepath, 'w', encoding='utf-8') as f:
    f.write(new_content)

print("Done. Modified sendMessage.ts")
