(function initSchedules(globalObject) {
  "use strict";
  // Scheduled tasks are stored locally and handed to the existing task queue when due.
  const FREQUENCIES = Object.freeze(["once", "hourly", "daily", "weekdays", "weekly"]);
  const FREQUENCY_LABELS = Object.freeze({ once: "Bir kez", hourly: "Her saat", daily: "Her gün", weekdays: "Hafta içi her gün", weekly: "Her hafta" });
  const WEEKDAY_LABELS = Object.freeze(["Pazar", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi"]);

  function parseTime(value) {
    const match = /^(\d{1,2}):(\d{2})$/.exec(String(value || "").trim());
    if (!match) return { hours: 9, minutes: 0 };
    return { hours: Math.min(23, Number(match[1])), minutes: Math.min(59, Number(match[2])) };
  }

  function normalize(input = {}) {
    const frequency = FREQUENCIES.includes(input.frequency) ? input.frequency : "daily";
    const { hours, minutes } = parseTime(input.time);
    const weekday = Number.isInteger(Number(input.weekday)) ? Math.max(0, Math.min(6, Number(input.weekday))) : 1;
    return {
      id: String(input.id || `schedule-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`),
      title: String(input.title || "").trim().slice(0, 80) || "Zamanlanmış görev",
      prompt: String(input.prompt || "").trim().slice(0, 20000),
      projectId: String(input.projectId || ""),
      engineId: String(input.engineId || ""),
      model: String(input.model || ""),
      frequency,
      time: `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`,
      date: /^\d{4}-\d{2}-\d{2}$/.test(String(input.date || "")) ? input.date : "",
      weekday,
      enabled: input.enabled !== false,
      createdAt: input.createdAt || new Date().toISOString(),
      lastRunAt: input.lastRunAt || "",
      lastStatus: input.lastStatus || "",
      nextRunAt: input.nextRunAt || ""
    };
  }

  // Next run strictly after `from` (a Date). Returns "" when a one-off schedule is spent.
  function nextRun(schedule, from = new Date()) {
    const item = normalize(schedule);
    const { hours, minutes } = parseTime(item.time);
    const after = new Date(from.getTime());
    if (item.frequency === "once") {
      const base = item.date ? new Date(`${item.date}T00:00:00`) : new Date(after);
      base.setHours(hours, minutes, 0, 0);
      if (!item.date && base <= after) base.setDate(base.getDate() + 1);
      return base > after || (item.date && !item.lastRunAt) ? base.toISOString() : "";
    }
    if (item.frequency === "hourly") {
      const candidate = new Date(after);
      candidate.setMinutes(minutes, 0, 0);
      if (candidate <= after) candidate.setHours(candidate.getHours() + 1);
      return candidate.toISOString();
    }
    const candidate = new Date(after);
    candidate.setHours(hours, minutes, 0, 0);
    if (candidate <= after) candidate.setDate(candidate.getDate() + 1);
    for (let guard = 0; guard < 8; guard++) {
      const day = candidate.getDay();
      if (item.frequency === "daily") break;
      if (item.frequency === "weekdays" && day >= 1 && day <= 5) break;
      if (item.frequency === "weekly" && day === item.weekday) break;
      candidate.setDate(candidate.getDate() + 1);
    }
    return candidate.toISOString();
  }

  function withNextRun(schedule, from = new Date()) {
    const item = normalize(schedule);
    return { ...item, nextRunAt: item.enabled ? nextRun(item, from) : "" };
  }

  function isDue(schedule, now = new Date()) {
    return Boolean(schedule.enabled && schedule.nextRunAt && new Date(schedule.nextRunAt) <= now);
  }

  // After a run, one-off schedules switch off; recurring ones move to their next slot.
  function markRan(schedule, now = new Date(), status = "queued") {
    const item = normalize({ ...schedule, lastRunAt: now.toISOString(), lastStatus: status });
    if (item.frequency === "once") return { ...item, enabled: false, nextRunAt: "" };
    return { ...item, nextRunAt: nextRun(item, now) };
  }

  function describe(schedule) {
    const item = normalize(schedule);
    if (item.frequency === "once") return item.date ? `${item.date.split("-").reverse().join(".")} · ${item.time}` : `Bir kez · ${item.time}`;
    if (item.frequency === "hourly") return `Her saat :${item.time.slice(3)}`;
    if (item.frequency === "weekly") return `Her ${WEEKDAY_LABELS[item.weekday]} · ${item.time}`;
    return `${FREQUENCY_LABELS[item.frequency]} · ${item.time}`;
  }

  const api = { FREQUENCIES, FREQUENCY_LABELS, WEEKDAY_LABELS, normalize, nextRun, withNextRun, isDue, markRan, describe };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  globalObject.TaxCliSchedules = api;
})(typeof window !== "undefined" ? window : globalThis);
