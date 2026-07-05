/**
 * Cron Manager Dialog — opens the XUL dialog for managing cron jobs.
 *
 * The dialog (addon/content/cron/cronDialog.xhtml) handles its own UI logic.
 * We pass initial data + localized strings via window.arguments and expose
 * CRUD callbacks on the main window.
 */

import cronScheduler from "../core/cron/CronScheduler";
import SoulManager from "../core/soul/SoulManager";
import { formatSchedule } from "../core/cron/CronParser";
import { getString } from "../utils/locale";
import type { CronJobCreate, CronJobPatch, CronSchedule } from "../core/cron/types";

const DAY_L10N = ["usage-day-sun", "usage-day-mon", "usage-day-tue", "usage-day-wed", "usage-day-thu", "usage-day-fri", "usage-day-sat"];

export async function openCronManagerDialog(): Promise<void> {
  const wm = Components.classes["@mozilla.org/appshell/window-mediator;1"]
    .getService(Components.interfaces.nsIWindowMediator);
  const mainWindow = wm.getMostRecentWindow("navigator:browser");
  if (!mainWindow) return;

  const jobs = await cronScheduler.listJobs();
  const souls = SoulManager.listSouls().map((s) => ({ id: s.id, name: s.name }));

  // Localized strings for the vanilla-JS dialog
  const strings = {
    title: getString("cron-dialog-title"),
    btnAdd: getString("cron-btn-add"),
    btnEnable: getString("cron-btn-enable"),
    btnDisable: getString("cron-btn-disable"),
    btnEdit: getString("btn-edit"),
    btnRun: getString("cron-btn-run"),
    btnDelete: getString("btn-delete"),
    emptyTitle: getString("cron-empty-title"),
    emptyDesc: getString("cron-empty-desc"),
    formTitleNew: getString("cron-form-title-new"),
    formTitleEdit: getString("cron-form-title-edit"),
    nameLabel: getString("cron-form-name-label"),
    namePlaceholder: getString("cron-form-name-placeholder"),
    scheduleLabel: getString("cron-form-schedule-label"),
    scheduleDaily: getString("cron-form-schedule-daily"),
    scheduleWeekly: getString("cron-form-schedule-weekly"),
    scheduleInterval: getString("cron-form-schedule-interval"),
    scheduleCron: getString("cron-form-schedule-cron"),
    timeDailyPrefix: getString("cron-form-time-daily-prefix"),
    timeWeeklyPrefix: getString("cron-form-time-weekly-prefix"),
    intervalPrefix: getString("cron-form-interval-prefix"),
    intervalSuffix: getString("cron-form-interval-suffix"),
    messageLabel: getString("cron-form-message-label"),
    messagePlaceholder: getString("cron-form-message-placeholder"),
    exprPlaceholder: getString("cron-form-expr-placeholder"),
    soulLabel: getString("cron-form-soul-label"),
    saveBtn: getString("btn-save"),
    cancelBtn: getString("btn-cancel"),
    testBtn: getString("cron-form-test"),
    apiUnavailable: getString("cron-feedback-api-unavailable"),
    nameRequired: getString("cron-feedback-name-required"),
    messageRequired: getString("cron-feedback-message-required"),
    saving: getString("progress-saving"),
    saveSuccess: getString("cron-feedback-save-success"),
    saveFailed: getString("cron-feedback-save-failed"),
    testRunning: getString("cron-feedback-test-running"),
    testSuccess: getString("cron-feedback-test-success"),
    testFailed: getString("cron-feedback-test-failed"),
    deleteConfirm: getString("cron-delete-confirm"),
    defaultSoul: getString("cron-default-soul"),
    lastRunPrefix: getString("cron-last-run-prefix"),
    nextRunPrefix: getString("cron-next-run-prefix"),
    errorPrefix: getString("cron-error-prefix"),
    alertSuccessPrefix: getString("cron-alert-success-prefix"),
    alertErrorPrefix: getString("cron-alert-error-prefix"),
    dayNames: DAY_L10N.map((k) => getString(k as any)),
  };

  // Expose CRUD API on the main window so the vanilla-JS dialog can access it
  (mainWindow as any).__leaderoCronApi = {
    listJobs: () => cronScheduler.listJobs(),
    addJob: (input: CronJobCreate) => cronScheduler.addJob(input),
    updateJob: (id: string, patch: CronJobPatch) => cronScheduler.updateJob(id, patch),
    removeJob: (id: string) => cronScheduler.removeJob(id),
    runJob: (id: string) => cronScheduler.runJob(id),
    formatSchedule: (s: CronSchedule) => formatSchedule(s),
  };

  mainWindow.openDialog(
    "chrome://leadero/content/cron/cronDialog.xhtml",
    "leadero-cron-dialog",
    "chrome,resizable,centerscreen,dialog=no,width=680,height=580",
    { jobs, souls, strings },
  );
}