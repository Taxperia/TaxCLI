const { spawn } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");

// "opencode run" answers its own permission questions: it allows edits and commands
// by default and rejects them when told to ask. The Agent Client Protocol (stdio
// JSON-RPC) forwards each question instead, so "Her işlemde sor" can really ask.

const START_TIMEOUT_MS = 45000;
const IDLE_TIMEOUT_MS = 5 * 60 * 1000;
const READ_ONLY = Object.freeze({ "*": "deny", read: "allow", glob: "allow", grep: "allow", list: "allow", todowrite: "allow", todoread: "allow" });
const ASK = Object.freeze({ edit: "ask", bash: "ask", task: "ask", webfetch: "ask", websearch: "ask", external_directory: "ask" });
const BUILT_IN_AGENTS = ["build", "plan", "general", "explore"];

/**
 * Inline config for one run. A project's own opencode.json may grant its agents
 * more than the global rules, so the same rules are set on every built-in agent.
 */
function openCodeRunConfig(inline = {}, approvalMode, { noTools = false } = {}) {
  if (approvalMode === "auto_edit") return inline;
  const rules = approvalMode === "plan" ? (noTools ? { "*": "deny" } : READ_ONLY) : { ...ASK, ...(inline.permission || {}) };
  const agent = { ...(inline.agent || {}) };
  for (const name of BUILT_IN_AGENTS) agent[name] = { ...(agent[name] || {}), permission: { ...rules } };
  // Avoids an extra model call that only names the session.
  if (approvalMode !== "plan") agent.title = { ...(agent.title || {}), disable: true };
  return { ...inline, permission: { ...rules }, agent, default_agent: approvalMode === "plan" ? "plan" : "build" };
}

function describePermission(toolCall = {}, projectPath) {
  const input = toolCall.rawInput && typeof toolCall.rawInput === "object" ? toolCall.rawInput : {};
  if (toolCall.kind === "execute") {
    return { kind: "command", title: "Terminal komutu için onay", command: String(input.command || toolCall.title || ""), cwd: projectPath, changes: [] };
  }
  if (["edit", "delete", "move"].includes(toolCall.kind)) {
    const paths = (toolCall.locations || []).map((item) => item?.path).filter(Boolean);
    const files = paths.length ? paths : [input.filepath || input.filePath || toolCall.title || "Dosya"];
    return {
      kind: "file-change", title: "Dosya değişikliği için onay", command: "", cwd: projectPath,
      changes: files.map((file) => {
        const relative = path.relative(projectPath, String(file));
        return { path: relative && !relative.startsWith("..") && !path.isAbsolute(relative) ? relative : String(file), kind: toolCall.kind === "delete" ? "delete" : "update" };
      })
    };
  }
  return { kind: "command", title: "Araç kullanımı için onay", command: `${toolCall.title || "araç"}\n${JSON.stringify(input, null, 2)}`.slice(0, 8000), cwd: "", changes: [] };
}

/** Turns ACP updates into the events "opencode run --format json" produces. */
function createEventMapper(emitData) {
  const tools = new Map();
  let buffer = { type: "", id: "", text: "" };
  const flush = () => {
    if (buffer.text.trim()) emitData({ type: buffer.type, part: { type: buffer.type, text: buffer.text } });
    buffer = { type: "", id: "", text: "" };
  };
  const chunk = (type, update) => {
    const id = String(update.messageId || "");
    if (buffer.type !== type || buffer.id !== id) flush();
    buffer = { type, id, text: buffer.text + String(update.content?.text || "") };
  };
  return {
    flush,
    update(update = {}) {
      if (update.sessionUpdate === "agent_message_chunk") return chunk("text", update);
      if (update.sessionUpdate === "agent_thought_chunk") return chunk("reasoning", update);
      if (update.sessionUpdate !== "tool_call" && update.sessionUpdate !== "tool_call_update") return;
      flush();
      const known = tools.get(update.toolCallId) || { name: String(update.title || "tool"), input: {} };
      if (update.rawInput && Object.keys(update.rawInput).length) known.input = update.rawInput;
      tools.set(update.toolCallId, known);
      if (!["completed", "failed"].includes(update.status)) return;
      emitData({
        type: "tool_use",
        part: {
          type: "tool", tool: known.name, callID: update.toolCallId,
          state: { status: update.status === "failed" ? "error" : "completed", input: known.input, title: update.title || known.name, output: String(update.rawOutput?.output || update.rawOutput?.error || "").slice(0, 20000) }
        }
      });
    }
  };
}

const IMAGE_TYPES = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif" };

async function startOpenCodeAcpRun({ invocation, engineId, projectPath, prompt, model = "", images = [], env, register, emit, startTimeoutMs = START_TIMEOUT_MS, idleTimeoutMs = IDLE_TIMEOUT_MS }) {
  const child = spawn(invocation.command, [...invocation.prefix, "acp", "--cwd", projectPath], { cwd: projectPath, shell: false, windowsHide: true, stdio: ["pipe", "pipe", "pipe"], env });
  const pendingRpc = new Map();
  const pendingApprovals = new Map();
  let nextId = 1, stdout = "", stderr = "", finished = false, stopped = false, lastActivity = Date.now();
  const mapper = createEventMapper((data) => emit({ type: "output", stream: "stdout", event: { kind: "json", engineId, data } }));

  const send = (message) => { if (!child.stdin.destroyed) child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`); };
  const request = (method, params, timeoutMs = 0) => new Promise((resolve, reject) => {
    const id = nextId++;
    const timer = timeoutMs ? setTimeout(() => { pendingRpc.delete(id); reject(new Error("OpenCode zamanında yanıt vermedi.")); }, timeoutMs) : null;
    pendingRpc.set(id, { resolve, reject, timer });
    send({ id, method, params });
  });
  const kill = () => {
    if (child.exitCode !== null) return;
    if (process.platform === "win32" && child.pid) spawn("taskkill.exe", ["/pid", String(child.pid), "/t", "/f"], { windowsHide: true });
    else child.kill("SIGTERM");
  };
  const finish = (code, details = {}) => {
    if (finished) return;
    finished = true;
    clearInterval(idleTimer);
    mapper.flush();
    for (const item of pendingRpc.values()) { clearTimeout(item.timer); item.reject(new Error("OpenCode kapandı.")); }
    pendingRpc.clear();
    pendingApprovals.clear();
    emit({ type: "finished", code: stopped ? null : code, ...details });
    kill();
  };
  const fail = (message, code = "AGENT_EXIT") => {
    if (finished) return;
    if (!stopped) emit({ type: "error", code, engineId, model, message });
    finish(1);
  };
  const idleTimer = setInterval(() => {
    // Waiting for the user's decision is not silence.
    if (pendingApprovals.size) lastActivity = Date.now();
    else if (Date.now() - lastActivity > idleTimeoutMs) fail("OpenCode uzun süredir yanıt vermiyor; çalışma durduruldu.", "MODEL_TIMEOUT");
  }, Math.min(2000, idleTimeoutMs));

  const controller = {
    kind: "opencode-acp", pid: child.pid, process: child,
    stop() { stopped = true; finish(null); },
    respondApproval(requestId, decision) {
      const rpcId = pendingApprovals.get(String(requestId));
      if (rpcId === undefined) return false;
      pendingApprovals.delete(String(requestId));
      lastActivity = Date.now();
      send({ id: rpcId, result: { outcome: decision === "accept" ? { outcome: "selected", optionId: "once" } : { outcome: "selected", optionId: "reject" } } });
      return true;
    }
  };

  const handle = (message) => {
    if (!message.method) {
      const item = pendingRpc.get(message.id);
      if (!item) return;
      clearTimeout(item.timer);
      pendingRpc.delete(message.id);
      if (message.error) item.reject(new Error(String(message.error.data?.message || message.error.message || "OpenCode hatası")));
      else item.resolve(message.result);
      return;
    }
    if (message.method === "session/update") return mapper.update(message.params?.update);
    if (message.method === "session/request_permission") {
      mapper.flush();
      const requestId = crypto.randomUUID();
      pendingApprovals.set(requestId, message.id);
      emit({ type: "approval-request", requestId, approval: { approvalMode: "ask", reviewer: "user", reason: "Ajan bu işlemi yapmak için iznini istiyor.", ...describePermission(message.params?.toolCall, projectPath) } });
      return;
    }
    if (message.id !== undefined) send({ id: message.id, error: { code: -32601, message: "Desteklenmiyor" } });
  };
  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (chunk) => {
    lastActivity = Date.now();
    const lines = (stdout + chunk).split(/\r?\n/);
    stdout = lines.pop();
    if (stdout.length > 20 * 1024 * 1024) return fail("Ajan çıktısı güvenlik sınırını aştı.", "OUTPUT_LIMIT");
    for (const line of lines) {
      if (!line.trim()) continue;
      let message;
      try { message = JSON.parse(line); } catch { continue; }
      handle(message);
    }
  });
  child.stderr.on("data", (chunk) => { stderr = `${stderr}${chunk}`.slice(-4000); });
  child.stdin.on("error", () => {});
  child.on("error", (error) => fail(error.message));
  child.on("close", (code) => fail(stderr.trim().slice(-600) || `OpenCode beklenmedik biçimde kapandı (${code ?? 1}).`));

  register(controller);
  emit({ type: "started", engineId });
  try {
    await request("initialize", { protocolVersion: 1, clientCapabilities: {}, clientInfo: { name: "taxcli", version: "1" } }, startTimeoutMs);
    const { sessionId } = await request("session/new", { cwd: projectPath, mcpServers: [] }, startTimeoutMs);
    if (model) await request("session/set_model", { sessionId, modelId: model }, startTimeoutMs);
    const blocks = [{ type: "text", text: prompt }];
    for (const image of images) {
      const mimeType = IMAGE_TYPES[path.extname(image).toLowerCase()];
      if (mimeType) blocks.push({ type: "image", mimeType, data: (await fs.readFile(image)).toString("base64") });
    }
    request("session/prompt", { sessionId, prompt: blocks }).then(
      (result) => finish(["end_turn", "max_tokens", "max_turn_requests"].includes(result?.stopReason) ? 0 : 1, result?.usage ? { usage: result.usage } : {}),
      (error) => fail(error.message)
    );
    return controller;
  } catch (error) {
    fail(error.message);
    throw error;
  }
}

module.exports = { startOpenCodeAcpRun, openCodeRunConfig, describePermission, createEventMapper };
