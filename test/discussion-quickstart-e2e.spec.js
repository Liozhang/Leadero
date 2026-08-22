/**
 * Discussion quickStart E2E — 真实 Zotero 实例内全链测试。
 *
 * 背景（2026-08-21 用户现场）：点击开始后 UI 持续"正在召集…"，召集链
 * fire-and-forget 部分既不完成也不报错。本测试直接调用真实编排器跑
 * quickStart → finishQuickStart（召集 LLM/兜底）→ 播报 → 路由 → 首轮执行，
 * 以事件时间线判定链路在哪一步停摆——不依赖 UI、不需要人工点击。
 *
 * 判定口径（链路级，而非 LLM 输出级）：
 *   1. participants ≥ 2（召集完成，含兜底路径）
 *   2. 出现召集播报或任一 assistant/error 消息（轮次链执行过）
 *   3. 终态回到 paused/ended（自动流动有出口）
 * 测试 profile 无模型配置时 facilitator 全部失败 → 走降级路径，链路仍应
 * 完整走通（这正是本测试要守护的"兜底完整性"）。
 */
const expect = window.expect;

// writeDiag 文件模式：mocha reporter 会吞跨 realm 错误（历史教训，
// 见 split-view-zotero-integration.spec.js），诊断必须落文件
const DIAG_FILE = "D:\\github_code\\leadero\\.scaffold\\discussion-e2e-diag.txt";

describe("Discussion quickStart E2E", function () {
  this.timeout(180000);

  // 等待 testAccess 访问口就绪（servicesInit 3.7 阶段挂载，晚于 mocha 启动）
  async function waitForTestAccess() {
    for (let i = 0; i < 60; i++) {
      const ta = Zotero.Leadero && Zotero.Leadero.testAccess;
      if (ta && ta.getDiscussionOrchestrator) return ta;
      await new Promise((r) => setTimeout(r, 500));
    }
    throw new Error("testAccess.getDiscussionOrchestrator 未就绪（servicesInit 3.7 未完成？）");
  }

  it("quickStart 全链：召集 → 播报 → 路由 → 首轮执行 → 终态", async function () {
    let diagBuf = "";
    const writeDiag = (s) => {
      diagBuf += s;
      try {
        IOUtils.writeUTF8(DIAG_FILE, diagBuf);
      } catch (_e) { /* ignore */ }
    };
    const ta = await waitForTestAccess();
    const orchestrator = ta.getDiscussionOrchestrator();
    const store = ta.getDiscussionStore();
    const bus = ta.getAgentEventBus();
    const EV = ta.getDiscussionEvents();
    writeDiag(`[e2e] start ${new Date().toISOString()}\n`);

    // ── 事件时间线（诊断核心：停摆点 = 最后一条事件的下一步） ──
    const timeline = [];
    const unsubs = [];
    const watched = [
      EV.SPEAKER_START, EV.SPEAKER_END, EV.STATUS_CHANGE,
      EV.MESSAGE_SAVED, EV.TURN_ERROR, EV.APPROVAL_REQUEST, EV.TURN_PROGRESS,
    ];
    const t0 = Date.now();
    for (const ev of watched) {
      unsubs.push(
        bus.on(ev, (payload) => {
          const dt = Date.now() - t0;
          let summary;
          if (ev === EV.MESSAGE_SAVED) {
            summary = `${payload?.message?.role}/${payload?.message?.soulId?.slice(0, 24)}`;
          } else if (ev === EV.STATUS_CHANGE) {
            summary = String(payload?.status);
          } else if (ev === EV.TURN_PROGRESS) {
            summary = `iter${payload?.iteration}/${payload?.status ?? ""}`;
          } else {
            summary = String(payload?.soulId ?? payload?.turnIndex ?? "");
          }
          timeline.push({ dt, event: ev, summary });
          writeDiag(`[e2e] +${dt}ms ${ev} ${summary}\n`);
        }),
      );
    }
    let sessionId = null;
    try {
      // ── 发起（同 hero：RPC 返回即回） ──
      const session = await orchestrator.quickStart({
        text: "E2E 全链测试：请围绕研究方法可靠性展开讨论",
      });
      sessionId = session.id;
      expect(sessionId).to.be.a("string");
      writeDiag(`[e2e] session=${sessionId} created, status=${session.status}\n`);

      // ── 轮询链路进度（最长 150s，覆盖 120s facilitator 超时兜底） ──
      const deadline = Date.now() + 150000;
      let last = null;
      while (Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 2000));
        const s = await store.getSession(sessionId);
        if (!s) break; // 已删
        const msgs = await store.getMessages(sessionId, 50);
        const state = {
          participants: s.participants.length,
          status: s.status,
          messages: msgs.length,
          hasBroadcast: msgs.some((m) => m.role === "system" && /加入|joined/i.test(m.content)),
          hasSpeech: msgs.some((m) => m.role === "assistant"),
          hasTerminal: msgs.some((m) => m.role === "error"),
        };
        last = state;
        writeDiag(`[e2e] poll ${JSON.stringify(state)}\n`);
        const done =
          state.participants >= 2 &&
          state.messages >= 3 && // 用户消息 + 播报 + 至少一条轮次产物
          (state.hasSpeech || state.hasTerminal) &&
          (s.status === "paused" || s.status === "ended");
        if (done) break;
      }

      writeDiag(`[e2e] final=${JSON.stringify(last)}\n`);
      writeDiag(
        `[e2e] timeline=${timeline.map((x) => `${x.event}(${x.summary})`).join(" -> ")}\n`,
      );

      // ── 断言：链路完整性 ──
      expect(last, "150s 内链路未完成——见 timeline 的最后一条事件").to.exist;
      expect(last.participants, "召集未完成（participants<2，召集 LLM 与兜底均未落地）").to.be.at.least(2);
      expect(
        last.hasBroadcast || last.hasSpeech || last.hasTerminal,
        "无任何播报/发言/错误消息落地",
      ).to.be.true;
      expect(
        last.status === "paused" || last.status === "ended",
        `终态卡在 ${last.status}（无出口）`,
      ).to.be.true;
      writeDiag("[e2e] PASS\n");
    } catch (e) {
      writeDiag(`[e2e] FAIL ${e?.message ?? e}\n${e?.stack ?? ""}\n`);
      throw e;
    } finally {
      unsubs.forEach((u) => {
        try { u(); } catch (_e) { /* ignore */ }
      });
      if (sessionId) {
        try {
          await store.deleteSession(sessionId);
          writeDiag("[e2e] cleanup done\n");
        } catch (e) {
          writeDiag(`[e2e] cleanup skipped: ${e}\n`);
        }
      }
    }
  });
});
