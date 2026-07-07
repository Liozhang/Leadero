/* eslint-disable no-undef, no-restricted-globals */
/**
 * Cron Dialog — vanilla JS controller for cronDialog.xhtml.
 *
 * Reads initial data + l10n strings from window.arguments[0].
 * Accesses CRUD API via window.opener.__leaderoCronApi.
 */
var CronDialog = (function () {
  "use strict";

  // ── State ──
  var jobs = [];
  var souls = [];
  var S = {};    // l10n strings
  var api = null;
  var editingJobId = null;
  var _feedbackTimerId = null;

  // ── DOM helpers ──
  function $(id) { return document.getElementById(id); }
  function el(tag, className, text) {
    var e = document.createElement(tag);
    if (className) e.className = className;
    if (text) e.textContent = text;
    return e;
  }

  // ── Init ──
  function init() {
    var args = (window.arguments && window.arguments[0]) || {};
    jobs = args.jobs || [];
    souls = args.souls || [];
    S = args.strings || {};
    api = window.opener && window.opener.__leaderoCronApi;

    // Apply l10n to static elements
    applyStaticL10n();

    // Add button
    $("cron-add-btn").addEventListener("click", function () { showForm(null); });

    // Form buttons
    $("cron-form-save").addEventListener("click", saveJob);
    $("cron-form-cancel").addEventListener("click", hideForm);
    $("cron-form-test").addEventListener("click", testRun);

    // Schedule type toggle
    var radios = document.getElementsByName("schedule-type");
    for (var i = 0; i < radios.length; i++) {
      radios[i].addEventListener("change", onScheduleTypeChange);
    }

    // Ctrl+W / Cmd+W to close
    window.addEventListener("keydown", function (e) {
      var isMac = /Mac/.test(navigator.platform || "");
      var isClose = isMac
        ? (e.key === "w" && e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey)
        : (e.key === "w" && e.ctrlKey && !e.altKey && !e.shiftKey);
      if (isClose) { e.preventDefault(); window.close(); }
    });

    populateSouls();
    populateDaySelect();
    renderJobList();
  }

  /** Apply localized strings to static XHTML elements */
  function applyStaticL10n() {
    document.title = S.title || document.title;
    setText("cron-title", S.title);
    setText("cron-add-btn", S.btnAdd);
    setText("cron-empty-title", S.emptyTitle);
    setText("cron-empty-desc", S.emptyDesc);
    setText("cron-form-save", S.saveBtn);
    setText("cron-form-cancel", S.cancelBtn);
    setText("cron-form-test", S.testBtn);
  }

  function setText(id, text) {
    if (text) { var e = $(id); if (e) e.textContent = text; }
  }

  // ── Soul dropdown ──
  function populateSouls() {
    var sel = $("cron-form-soul");
    // First option is default soul
    if (sel.options.length > 0) {
      sel.options[0].textContent = S.defaultSoul;
    }
    for (var i = 0; i < souls.length; i++) {
      var opt = document.createElement("option");
      opt.value = souls[i].id;
      opt.textContent = souls[i].name;
      sel.appendChild(opt);
    }
  }

  // ── Day select (weekly schedule) ──
  function populateDaySelect() {
    var sel = $("cron-day-weekly");
    var days = S.dayNames;
    for (var i = 0; i < days.length; i++) {
      var opt = document.createElement("option");
      opt.value = String(i);
      opt.textContent = days[i];
      sel.appendChild(opt);
    }
  }

  // ── Schedule type toggle ──
  function onScheduleTypeChange() {
    var val = getSelectedScheduleType();
    $("cron-schedule-daily").style.display = val === "daily" ? "flex" : "none";
    $("cron-schedule-weekly").style.display = val === "weekly" ? "flex" : "none";
    $("cron-schedule-interval").style.display = val === "interval" ? "flex" : "none";
    $("cron-schedule-cron").style.display = val === "cron" ? "flex" : "none";
  }

  function getSelectedScheduleType() {
    var radios = document.getElementsByName("schedule-type");
    for (var i = 0; i < radios.length; i++) {
      if (radios[i].checked) return radios[i].value;
    }
    return "daily";
  }

  function setScheduleType(val) {
    var radios = document.getElementsByName("schedule-type");
    for (var i = 0; i < radios.length; i++) {
      radios[i].checked = radios[i].value === val;
    }
    onScheduleTypeChange();
  }

  // ── Render job list ──
  function renderJobList() {
    var listEl = $("cron-list");
    var emptyEl = $("cron-empty");

    listEl.innerHTML = "";

    if (jobs.length === 0) {
      listEl.style.display = "none";
      emptyEl.style.display = "flex";
      return;
    }

    listEl.style.display = "flex";
    emptyEl.style.display = "none";

    for (var i = 0; i < jobs.length; i++) {
      listEl.appendChild(createJobCard(jobs[i]));
    }
  }

  function createJobCard(job) {
    var card = el("div", "leadero-cron-job-card");
    card.setAttribute("data-job-id", job.id);

    // ── Top row: dot + name + buttons ──
    var topRow = el("div", "leadero-cron-job-card-top");

    // Status dot
    var dot = el("span", "leadero-cron-job-dot " + (job.enabled ? "leadero-cron-job-dot--enabled" : "leadero-cron-job-dot--disabled"));
    topRow.appendChild(dot);

    // Name
    var nameEl = el("span", "leadero-cron-job-name", job.name);
    topRow.appendChild(nameEl);

    // Action buttons
    var actions = el("div", "leadero-cron-card-actions");

    var toggleBtn = el("button", "variant-outline", job.enabled ? S.btnDisable : S.btnEnable);
    toggleBtn.addEventListener("click", function (e) { e.stopPropagation(); toggleJob(job); });
    actions.appendChild(toggleBtn);

    var editBtn = el("button", "variant-outline", S.btnEdit);
    editBtn.addEventListener("click", function (e) { e.stopPropagation(); showForm(job.id); });
    actions.appendChild(editBtn);

    var runBtn = el("button", "variant-outline", S.btnRun);
    runBtn.addEventListener("click", function (e) { e.stopPropagation(); runJobNow(job.id, runBtn); });
    actions.appendChild(runBtn);

    var delBtn = el("button", "variant-outline danger", S.btnDelete);
    delBtn.addEventListener("click", function (e) { e.stopPropagation(); deleteJob(job); });
    actions.appendChild(delBtn);

    topRow.appendChild(actions);
    card.appendChild(topRow);

    // ── Info row ──
    var infoRow = el("div", "leadero-cron-job-card-info");

    var scheduleText = api && api.formatSchedule ? api.formatSchedule(job.schedule) : "-";
    infoRow.appendChild(el("span", "", scheduleText));

    if (job.state.lastRunAt) {
      var ok = job.state.lastStatus === "ok";
      var lastEl = el("span", "leadero-cron-job-status--" + (ok ? "ok" : "error"));
      lastEl.textContent = S.lastRunPrefix + (ok ? "✓" : "✗") + " " + new Date(job.state.lastRunAt).toLocaleString();
      infoRow.appendChild(lastEl);
    }

    if (job.state.nextRunAt) {
      infoRow.appendChild(el("span", "", S.nextRunPrefix + new Date(job.state.nextRunAt).toLocaleString()));
    }

    if (job.state.lastError) {
      var errEl = el("span", "leadero-cron-job-status--error");
      errEl.textContent = S.errorPrefix + job.state.lastError;
      errEl.title = job.state.lastError;
      infoRow.appendChild(errEl);
    }

    card.appendChild(infoRow);
    return card;
  }

  // ── CRUD ──
  async function toggleJob(job) {
    if (!api) return;
    try {
      var updated = await api.updateJob(job.id, { enabled: !job.enabled });
      if (updated) await refresh();
    } catch (e) {
      showFeedback(S.errorPrefix + (e.message || String(e)), true);
    }
  }

  function deleteJob(job) {
    if (!api) return;
    var msg = S.deleteConfirm.replace("{ $name }", job.name);
    if (!window.confirm(msg)) return;
    api.removeJob(job.id)
      .then(function () { return refresh(); })
      .catch(function (e) {
        showFeedback(S.errorPrefix + (e.message || String(e)), true);
      });
  }

  async function runJobNow(jobId, btn) {
    if (!api) return;
    var origText = btn.textContent;
    btn.textContent = "...";
    btn.disabled = true;
    try {
      var result = await api.runJob(jobId);
      if (result.success) {
        window.alert(S.alertSuccessPrefix + " " + (result.content || ""));
      } else {
        window.alert(S.alertErrorPrefix + " " + (result.error || ""));
      }
      await refresh();
    } catch (e) {
      window.alert(S.errorPrefix + " " + (e.message || String(e)));
    } finally {
      btn.textContent = origText;
      btn.disabled = false;
    }
  }

  async function refresh() {
    if (!api) return;
    try {
      jobs = await api.listJobs();
      renderJobList();
    } catch (e) {
      showFeedback(S.errorPrefix + (e.message || String(e)), true);
    }
  }

  // ── Build schedule from form inputs ──
  function buildSchedule() {
    var type = getSelectedScheduleType();
    switch (type) {
      case "daily": {
        var timeVal = $("cron-time-daily").value || "09:00";
        var parts = timeVal.split(":");
        var min = parseInt(parts[1], 10) || 0;
        var hour = parseInt(parts[0], 10) || 9;
        return { kind: "cron", expr: min + " " + hour + " * * *" };
      }
      case "weekly": {
        var timeValW = $("cron-time-weekly").value || "09:00";
        var partsW = timeValW.split(":");
        var minW = parseInt(partsW[1], 10) || 0;
        var hourW = parseInt(partsW[0], 10) || 9;
        var dow = $("cron-day-weekly").value;
        return { kind: "cron", expr: minW + " " + hourW + " * * " + dow };
      }
      case "interval": {
        var h = parseInt($("cron-interval-hours").value, 10) || 6;
        var ms = Math.max(60000, h * 3600000);
        return { kind: "every", everyMs: ms };
      }
      case "cron": {
        var expr = ($("cron-expr").value || "").trim();
        if (!expr) expr = "0 9 * * *";
        return { kind: "cron", expr: expr };
      }
      default:
        return { kind: "cron", expr: "0 9 * * *" };
    }
  }

  /** Populate form from an existing job's schedule (for editing) */
  function parseScheduleToForm(schedule) {
    if (!schedule) { setScheduleType("daily"); return; }

    if (schedule.kind === "every") {
      setScheduleType("interval");
      var h = Math.round(schedule.everyMs / 3600000) || 1;
      $("cron-interval-hours").value = h;
      return;
    }

    if (schedule.kind === "cron" && schedule.expr) {
      var fields = schedule.expr.trim().split(/\s+/);
      if (fields.length === 5) {
        // Daily: minute & hour are single ints; * for dom/month/dow.
        // Rejects complex expr like "0,30 9 * * *" (list/range in minute).
        if (/^\d+$/.test(fields[0]) && /^\d+$/.test(fields[1])
            && fields[2] === "*" && fields[3] === "*" && fields[4] === "*") {
          setScheduleType("daily");
          setTimeInput("cron-time-daily", fields[0], fields[1]);
          return;
        }
        // Weekly: single int minute & hour; * for dom/month; single 0-6 DOW.
        if (/^\d+$/.test(fields[0]) && /^\d+$/.test(fields[1])
            && fields[2] === "*" && fields[3] === "*" && /^[0-6]$/.test(fields[4])) {
          setScheduleType("weekly");
          $("cron-day-weekly").value = fields[4];
          setTimeInput("cron-time-weekly", fields[0], fields[1]);
          return;
        }
      }
      // Fallback: show raw cron
      setScheduleType("cron");
      $("cron-expr").value = schedule.expr;
      return;
    }

    setScheduleType("daily");
  }

  function setTimeInput(id, minuteStr, hourStr) {
    $(id).value = String(minuteStr).padStart(2, "0") + ":" + String(hourStr).padStart(2, "0");
  }

  // ── Form show/hide ──
  function showForm(jobId) {
    editingJobId = jobId;
    var form = $("cron-form");
    var title = $("cron-form-title");
    clearFeedback();

    if (jobId) {
      title.textContent = S.formTitleEdit;
      var job = null;
      for (var i = 0; i < jobs.length; i++) {
        if (jobs[i].id === jobId) { job = jobs[i]; break; }
      }
      if (job) {
        $("cron-form-name").value = job.name || "";
        $("cron-form-message").value = (job.payload && job.payload.message) || "";
        $("cron-form-soul").value = job.soulId || (job.payload && job.payload.soulId) || "";
        parseScheduleToForm(job.schedule);
      }
    } else {
      title.textContent = S.formTitleNew;
      $("cron-form-name").value = "";
      $("cron-form-message").value = "";
      $("cron-form-soul").value = "";
      $("cron-time-daily").value = "09:00";
      $("cron-time-weekly").value = "09:00";
      $("cron-day-weekly").value = "1";
      $("cron-interval-hours").value = "6";
      $("cron-expr").value = "";
      setScheduleType("daily");
    }

    // Apply l10n to form labels (only once, but idempotent)
    applyFormL10n();

    form.style.display = "block";
    $("cron-empty").style.display = "none";
    $("cron-list").style.display = "none";
    form.scrollIntoView({ behavior: "smooth", block: "nearest" });
    $("cron-form-name").focus();
  }

  function applyFormL10n() {
    // Labels and placeholders — idempotent
    setLabelText("cron-form-name", S.nameLabel, S.namePlaceholder);
    // Schedule label
    var schedGroup = $("cron-schedule-type-group");
    if (schedGroup) {
      var labels = schedGroup.querySelectorAll("label");
      var schedLabels = [S.scheduleDaily, S.scheduleWeekly, S.scheduleInterval, S.scheduleCron];
      for (var i = 0; i < labels.length && i < schedLabels.length; i++) {
        if (schedLabels[i]) {
          // Preserve the radio input, only update text node
          var textNodes = getTextNodes(labels[i]);
          if (textNodes.length > 0) textNodes[0].textContent = schedLabels[i];
        }
      }
    }
    // Prefix spans in schedule value rows
    setChildSpan($("cron-schedule-daily"), 0, S.timeDailyPrefix);
    setChildSpan($("cron-schedule-weekly"), 0, S.timeWeeklyPrefix);
    setChildSpan($("cron-schedule-interval"), 0, S.intervalPrefix);
    setChildSpan($("cron-schedule-interval"), 2, S.intervalSuffix);
    // Message
    setLabelText("cron-form-message", S.messageLabel, S.messagePlaceholder);
    // Cron expression placeholder
    if (S.exprPlaceholder) { var exprEl = $("cron-expr"); if (exprEl) exprEl.placeholder = S.exprPlaceholder; }
    // Soul label (id-based, no position dependency)
    if (S.soulLabel) { var soulLabelEl = $("cron-form-soul-label"); if (soulLabelEl) soulLabelEl.textContent = S.soulLabel; }
    // Schedule group label (id-based)
    if (S.scheduleLabel) { var schedLabelEl = $("cron-form-schedule-label"); if (schedLabelEl) schedLabelEl.textContent = S.scheduleLabel; }
    // Form buttons (save/cancel/test already set in applyStaticL10n)
  }

  function setLabelText(inputId, labelText, placeholderText) {
    var input = $(inputId);
    if (!input) return;
    if (placeholderText) input.placeholder = placeholderText;
    // Find associated label
    var label = document.querySelector('label[for="' + inputId + '"]');
    if (label && labelText) label.textContent = labelText;
  }

  function setChildSpan(parent, index, text) {
    if (!parent || !text) return;
    var spans = parent.querySelectorAll("span");
    if (spans[index]) spans[index].textContent = text;
  }

  function getTextNodes(el) {
    var nodes = [];
    for (var i = 0; i < el.childNodes.length; i++) {
      if (el.childNodes[i].nodeType === 3) nodes.push(el.childNodes[i]);
    }
    return nodes;
  }

  function hideForm() {
    $("cron-form").style.display = "none";
    editingJobId = null;
    clearFeedback();
    renderJobList();
  }

  // ── Save ──
  async function saveJob() {
    if (!api) { showFeedback(S.apiUnavailable, true); return; }

    var name = ($("cron-form-name").value || "").trim();
    if (!name) { showFeedback(S.nameRequired, true); return; }

    var message = ($("cron-form-message").value || "").trim();
    if (!message) { showFeedback(S.messageRequired, true); return; }

    var soulId = $("cron-form-soul").value || undefined;
    var schedule = buildSchedule();

    var payload = { kind: "agentTurn", message: message };
    if (soulId) payload.soulId = soulId;

    showFeedback(S.saving, false);

    try {
      if (editingJobId) {
        await api.updateJob(editingJobId, {
          name: name, schedule: schedule, payload: payload, soulId: soulId,
        });
      } else {
        await api.addJob({
          name: name, enabled: true, schedule: schedule,
          payload: payload, soulId: soulId, context: "library",
        });
      }
      showFeedback(S.saveSuccess, false, true);
      hideForm();
      await refresh();
    } catch (e) {
      showFeedback(S.saveFailed + ": " + (e.message || String(e)), true);
    }
  }

  // ── Test run ──
  async function testRun() {
    if (!api) { showFeedback(S.apiUnavailable, true); return; }

    var message = ($("cron-form-message").value || "").trim();
    if (!message) { showFeedback(S.messageRequired, true); return; }

    var soulId = $("cron-form-soul").value || undefined;
    var testBtn = $("cron-form-test");

    showFeedback(S.testRunning, false);
    testBtn.disabled = true;

    var tempJobId = null;
    var runCompleted = false;
    try {
      var schedule = buildSchedule();
      var payload = { kind: "agentTurn", message: message };
      if (soulId) payload.soulId = soulId;

      var tempJob = await api.addJob({
        name: "[Test] " + (($("cron-form-name").value || "").trim() || "temp"),
        enabled: false, schedule: schedule, payload: payload,
        soulId: soulId, context: "library", deleteAfterRun: true,
      });
      tempJobId = tempJob.id;

      var result = await api.runJob(tempJob.id);
      // runJob returned (resolve or reject-with-result); finalizeJob already
      // honored deleteAfterRun, so the temp job is gone.
      runCompleted = true;

      if (result.success) {
        showFeedback(S.testSuccess, false, true);
        window.alert(S.alertSuccessPrefix + " " + (result.content || ""));
      } else {
        showFeedback(S.testFailed + ": " + (result.error || ""), true);
      }
    } catch (e) {
      showFeedback(S.testFailed + ": " + (e.message || String(e)), true);
    } finally {
      // Clean up the temp job only if runJob threw before finalizeJob ran.
      // (addJob succeeded but runJob rejected, or addJob itself threw —
      // in the latter case tempJobId is null and we skip.)
      if (tempJobId && !runCompleted) {
        try { await api.removeJob(tempJobId); } catch (_) {}
      }
      testBtn.disabled = false;
    }
  }

  // ── Feedback ──
  function showFeedback(msg, isError, autoClear) {
    var el = $("cron-form-feedback");
    el.textContent = msg;
    el.className = "leadero-cron-form-feedback" + (isError ? " leadero-cron-form-feedback--error" : " leadero-cron-form-feedback--success");
    clearTimeout(_feedbackTimerId);
    _feedbackTimerId = null;
    if (autoClear) _feedbackTimerId = setTimeout(clearFeedback, 2500);
  }

  function clearFeedback() {
    var el = $("cron-form-feedback");
    el.textContent = "";
    el.className = "leadero-cron-form-feedback";
  }

  // ── Cleanup ──
  window.addEventListener("unload", function () {
    clearTimeout(_feedbackTimerId);
    if (window.opener && window.opener.__leaderoCronApi) {
      try { delete window.opener.__leaderoCronApi; } catch (_) {}
    }
  });

  return { init: init };
})();

window.addEventListener("load", function () {
  CronDialog.init();
}, { once: true });