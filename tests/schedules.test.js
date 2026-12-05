const test = require("node:test");
const assert = require("node:assert/strict");
const schedules = require("../src/schedules");
const { normalizeClaudeUsage } = require("../electron/provider-usage");

const at = (iso) => new Date(iso);

test("daily schedules run at the next matching time", () => {
  const item = schedules.normalize({ frequency: "daily", time: "09:30" });
  const before = new Date(2026, 11, 4, 8, 0);
  const after = new Date(2026, 11, 4, 10, 0);
  assert.equal(new Date(schedules.nextRun(item, before)).getTime(), new Date(2026, 11, 4, 9, 30).getTime());
  assert.equal(new Date(schedules.nextRun(item, after)).getTime(), new Date(2026, 11, 5, 9, 30).getTime());
});

test("weekday and weekly schedules skip non-matching days", () => {
  const friday = new Date(2026, 11, 4, 12, 0); // 4 Dec 2026 is a Friday
  const weekdays = schedules.normalize({ frequency: "weekdays", time: "08:00" });
  assert.equal(new Date(schedules.nextRun(weekdays, friday)).getDay(), 1);
  const weekly = schedules.normalize({ frequency: "weekly", time: "08:00", weekday: 3 });
  const next = new Date(schedules.nextRun(weekly, friday));
  assert.equal(next.getDay(), 3);
  assert.ok(next > friday);
});

test("hourly schedules use the minute of the configured time", () => {
  const item = schedules.normalize({ frequency: "hourly", time: "00:15" });
  const next = new Date(schedules.nextRun(item, new Date(2026, 11, 4, 10, 20)));
  assert.equal(next.getHours(), 11);
  assert.equal(next.getMinutes(), 15);
});

test("one-off schedules switch off after running; recurring ones advance", () => {
  const now = new Date(2026, 11, 4, 9, 0);
  const once = schedules.withNextRun({ frequency: "once", date: "2026-12-04", time: "08:00" }, now);
  assert.ok(schedules.isDue(once, now), "a missed one-off run is still due once");
  const ran = schedules.markRan(once, now);
  assert.equal(ran.enabled, false);
  assert.equal(ran.nextRunAt, "");
  const daily = schedules.withNextRun({ frequency: "daily", time: "08:00" }, at("2026-12-01T00:00:00Z"));
  const advanced = schedules.markRan(daily, now);
  assert.ok(new Date(advanced.nextRunAt) > now);
  assert.equal(advanced.lastStatus, "queued");
});

test("disabled schedules are never due", () => {
  const item = schedules.withNextRun({ frequency: "hourly", enabled: false });
  assert.equal(item.nextRunAt, "");
  assert.equal(schedules.isDue(item, new Date(2099, 0, 1)), false);
});

test("Claude usage maps OAuth utilization to remaining limits", () => {
  const result = normalizeClaudeUsage({
    installed: true,
    credentials: { claudeAiOauth: { accessToken: "x", subscriptionType: "max", rateLimitTier: "default_claude_max_5x" } },
    usage: { five_hour: { utilization: 25, resets_at: "2026-12-04T15:00:00Z" }, seven_day: { utilization: 60, resets_at: null }, seven_day_opus: null }
  });
  assert.equal(result.available, true);
  assert.equal(result.planType, "Claude Max");
  assert.deepEqual(result.windows.map((w) => [w.id, w.remainingPercent]), [["five_hour", 75], ["seven_day", 40]]);
  assert.equal(result.windows[0].resetsAt, Math.round(Date.parse("2026-12-04T15:00:00Z") / 1000));
});

test("Claude usage explains why limits are missing", () => {
  assert.match(normalizeClaudeUsage({ installed: false }).message, /bulunamadı/);
  assert.match(normalizeClaudeUsage({ installed: true }).message, /giriş/);
  assert.equal(normalizeClaudeUsage({ installed: true, credentials: { claudeAiOauth: { accessToken: "x" } }, error: "HTTP 500" }).message, "HTTP 500");
});
