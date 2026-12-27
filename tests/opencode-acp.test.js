const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { startOpenCodeAcpRun, openCodeRunConfig, describePermission } = require("../electron/opencode-acp");

// Speaks the same messages as OpenCode 1.19.6 "acp", recorded from the real CLI.
const FIXTURE = `
let buffer = ""; const say = (m) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", ...m }) + "\\n");
const update = (u) => say({ method: "session/update", params: { sessionId: "s", update: u } }); let promptId;
process.stdin.on("data", (chunk) => { buffer += chunk; const lines = buffer.split("\\n"); buffer = lines.pop(); for (const line of lines) {
  const m = JSON.parse(line);
  if (m.method === "initialize") say({ id: m.id, result: { protocolVersion: 1 } });
  if (m.method === "session/new") say({ id: m.id, result: { sessionId: "s" } });
  if (m.method === "session/set_model") m.params.modelId === "bad" ? say({ id: m.id, error: { code: 1, message: "model yok" } }) : say({ id: m.id, result: {} });
  if (m.method === "session/prompt") { promptId = m.id; if (process.env.SILENT) return;
    update({ sessionUpdate: "tool_call", toolCallId: "c1", title: "bash", kind: "execute", status: "pending", rawInput: {} });
    say({ id: 0, method: "session/request_permission", params: { toolCall: { toolCallId: "c1", title: "touch out.txt", kind: "execute", rawInput: { command: "touch out.txt" } }, options: [] } }); }
  if (m.id === 0 && m.result) { const ok = m.result.outcome.optionId === "once";
    update({ sessionUpdate: "tool_call_update", toolCallId: "c1", status: ok ? "completed" : "failed", title: "touch out.txt", rawInput: { command: "touch out.txt" }, rawOutput: ok ? { output: "tamam" } : { error: "rejected" } });
    for (const text of ["bit", "ti"]) update({ sessionUpdate: "agent_message_chunk", messageId: "m", content: { type: "text", text } });
    say({ id: promptId, result: { stopReason: "end_turn", usage: { totalTokens: 7 } } }); }
} });`;

async function run(options = {}, onEvent = () => {}) {
  const events = [];
  let controller, done;
  const finished = new Promise((resolve) => { done = resolve; });
  const start = startOpenCodeAcpRun({
    invocation: { command: process.execPath, prefix: ["-e", FIXTURE] }, engineId: "opencode", projectPath: process.cwd(), prompt: "yap", env: { ...process.env, ...options.env },
    register: (value) => { controller = value; },
    emit: (event) => { events.push(event); onEvent(event, controller); if (event.type === "finished") done(); },
    ...options.run
  });
  return { start, finished, events, controller: () => controller };
}

for (const [decision, status] of [["accept", "completed"], ["decline", "error"]]) {
  test(`ask mode waits for the user: ${decision}`, async () => {
    const result = await run({ run: { model: "ok" } }, (event, controller) => {
      if (event.type === "approval-request") setTimeout(() => assert.equal(controller.respondApproval(event.requestId, decision), true), 20);
    });
    await result.start; await result.finished;
    const approval = result.events.find((event) => event.type === "approval-request").approval;
    assert.equal(approval.kind, "command");
    assert.equal(approval.command, "touch out.txt");
    const data = result.events.filter((event) => event.type === "output").map((event) => event.event.data);
    assert.equal(data[0].part.tool, "bash");
    assert.equal(data[0].part.state.status, status);
    assert.deepEqual(data[1], { type: "text", part: { type: "text", text: "bitti" } });
    assert.deepEqual(result.events.at(-1), { type: "finished", code: 0, usage: { totalTokens: 7 } });
  });
}

test("stop, a rejected model and a silent engine all end the run once", async () => {
  const stopped = await run({}, (event, controller) => { if (event.type === "approval-request") controller.stop(); });
  await stopped.start; await stopped.finished;
  assert.equal(stopped.events.at(-1).code, null);
  assert.ok(!stopped.events.some((event) => event.type === "error"));

  const bad = await run({ run: { model: "bad" } });
  await assert.rejects(bad.start, /model yok/);
  assert.equal(bad.events.filter((event) => event.type === "finished").length, 1);

  const silent = await run({ env: { SILENT: "1" }, run: { idleTimeoutMs: 300 } });
  await silent.start; await silent.finished;
  assert.equal(silent.events.find((event) => event.type === "error").code, "MODEL_TIMEOUT");
});

test("read-only and ask rules cover the built-in agents a project file could loosen", () => {
  const inline = { mcp: { x: {} }, permission: { "taxcli-x_*": "ask" } };
  const plan = openCodeRunConfig(inline, "plan");
  assert.equal(plan.permission["*"], "deny");
  assert.equal(plan.agent.plan.permission.bash, undefined);
  assert.equal(plan.agent.plan.permission["*"], "deny");
  assert.equal(plan.permission["taxcli-x_*"], undefined);
  assert.deepEqual(openCodeRunConfig({}, "plan", { noTools: true }).permission, { "*": "deny" });
  const ask = openCodeRunConfig(inline, "ask");
  assert.equal(ask.agent.build.permission.bash, "ask");
  assert.equal(ask.permission["taxcli-x_*"], "ask");
  assert.equal(openCodeRunConfig(inline, "auto_edit"), inline);
});

test("file approvals name project files relatively and outside files in full", () => {
  const root = path.resolve("/work/project");
  const paths = (file) => describePermission({ kind: "edit", locations: [{ path: file }] }, root).changes[0].path;
  assert.equal(paths(path.join(root, "src", "a.js")), path.join("src", "a.js"));
  assert.equal(paths(path.resolve("/etc/hosts")), path.resolve("/etc/hosts"));
});
