const UPDATE_INTERVAL_MS = 6 * 60 * 60 * 1000;
const IDLE_CHECK_MS = 60 * 1000;

// Silent install ("sessiz güncelleme"): once an update is downloaded it installs when
// TaxCLI quits, or while the computer is idle and no agent task runs. Manual install stays available.
function createAppUpdates({ app, updater, emit, feedConfigured = true, canInstall = () => true, isIdle = () => false, timers = globalThis }) {
  const supported = Boolean(app.isPackaged && feedConfigured);
  let phase = "idle", version = "", percent = 0, error = "";
  let checking = null, downloading = null, started = false, silent = false;
  let startupTimer, intervalTimer, idleTimer;
  const listeners = [];
  const snapshot = () => ({ supported, currentVersion: app.getVersion(), latestVersion: version || app.getVersion(), version, phase, percent, error, silentInstall: silent,
    message: supported ? "GitHub sürümleri otomatik kontrol edilir." : "Bu sürüm elle güncellenir." });
  function notify(type) { emit({ type, ...snapshot() }); }
  function failed(reason) { error = String(reason?.message || reason || "Güncelleme başarısız.").slice(0, 1000); phase = "error"; notify("error"); }
  function listen(name, handler) { updater.on(name, handler); listeners.push([name, handler]); }
  async function check() {
    if (!supported || downloading || phase === "downloaded") return snapshot();
    if (checking) return checking;
    checking = Promise.resolve().then(() => updater.checkForUpdates()).then(() => snapshot()).catch((reason) => { failed(reason); throw reason; }).finally(() => { checking = null; });
    return checking;
  }
  async function download() {
    if (!supported) return snapshot();
    if (phase === "downloaded") return snapshot();
    if (downloading) return downloading;
    if (!version) throw new Error("Önce güncellemeleri kontrol edin.");
    phase = "downloading"; error = ""; percent = 0; notify("downloading");
    downloading = Promise.resolve().then(() => updater.downloadUpdate()).then(() => snapshot()).catch((reason) => { failed(reason); throw reason; }).finally(() => { downloading = null; });
    return downloading;
  }
  function armSilentInstall() {
    const ready = silent && phase === "downloaded";
    updater.autoInstallOnAppQuit = ready;
    if (ready && !idleTimer) {
      idleTimer = timers.setInterval(() => {
        if (!silent || phase !== "downloaded" || !canInstall() || !isIdle()) return;
        phase = "installing"; notify("installing");
        updater.quitAndInstall(true, true);
      }, IDLE_CHECK_MS);
      idleTimer?.unref?.();
    } else if (!ready && idleTimer) {
      timers.clearInterval(idleTimer);
      idleTimer = null;
    }
  }
  function setSilentInstall(enabled) {
    silent = Boolean(enabled);
    if (started) armSilentInstall();
    return snapshot();
  }
  function install() {
    if (!supported) return false;
    if (phase !== "downloaded") throw new Error("Güncelleme henüz indirilmedi.");
    if (!canInstall()) throw new Error("Çalışan ajan görevi var. Güncellemeyi kurmadan önce görevin tamamlanmasını bekleyin.");
    updater.quitAndInstall(false, true);
    return true;
  }
  function start() {
    if (started || !supported) return;
    started = true;
    // Own download retries and retain the ready installer across later checks.
    updater.autoDownload = false;
    updater.autoInstallOnAppQuit = false;
    updater.allowPrerelease = false;
    updater.allowDowngrade = false;
    listen("checking-for-update", () => { phase = "checking"; error = ""; notify("checking"); });
    listen("update-available", (info) => { version = info.version; phase = "available"; notify("available"); download().catch(() => {}); });
    listen("update-not-available", () => { version = ""; phase = "not-available"; percent = 0; notify("not-available"); });
    listen("download-progress", (progress) => { percent = Math.min(100, Math.max(0, Math.round(Number(progress.percent) || 0))); notify("progress"); });
    listen("update-downloaded", (info) => { version = info.version; phase = "downloaded"; percent = 100; error = ""; notify("downloaded"); armSilentInstall(); });
    listen("error", failed);
    const runCheck = () => check().catch(() => {});
    startupTimer = timers.setTimeout(runCheck, 15000);
    intervalTimer = timers.setInterval(runCheck, UPDATE_INTERVAL_MS);
    startupTimer?.unref?.(); intervalTimer?.unref?.();
  }
  function dispose() {
    timers.clearTimeout(startupTimer); timers.clearInterval(intervalTimer);
    if (idleTimer) { timers.clearInterval(idleTimer); idleTimer = null; }
    for (const [name, handler] of listeners) updater.removeListener(name, handler);
    listeners.length = 0; started = false;
  }
  return { start, check, download, install, snapshot, dispose, setSilentInstall };
}

module.exports = { createAppUpdates, UPDATE_INTERVAL_MS, IDLE_CHECK_MS };
