// Voice input for every engine: speech becomes ordinary prompt text, and answers are
// read by the computer's own voices. Approvals are never accepted by voice.
(function initVoiceUi() {
  "use strict";
  const voice = window.TaxCliVoice;
  const bar = $("#voiceBar");
  if (!voice || !bar) return;
  const defaults = { provider: "auto", autoSend: false, readAloud: false, voiceURI: "", rate: 1 };
  let settings = { ...defaults };
  try { settings = { ...defaults, ...JSON.parse(localStorage.getItem("taxcli:voice") || "{}") }; } catch { /* use defaults */ }

  const LABELS = {
    recording: "Dinliyorum… bitince ✓ düğmesine bas",
    transcribing: "Yazıya çevriliyor…",
    listening: "Seni dinliyorum…",
    thinking: "Yanıt hazırlanıyor…",
    speaking: "Yanıt okunuyor…"
  };
  let mode = ""; // "", "message" or "live"
  let state = "idle";
  let mic = null;
  let recorded = [];
  let detector = null;
  let lastReply = null;
  let session = 0; // stale async work checks this and stops

  const save = () => localStorage.setItem("taxcli:voice", JSON.stringify(settings));
  const language = () => window.TaxCliI18n?.current?.() || "tr";

  function setState(next) {
    state = next;
    bar.hidden = next === "idle";
    bar.dataset.state = next;
    $("#voiceBarLabel").textContent = LABELS[next] || "";
    $("#voiceDone").hidden = next !== "recording";
    $("#voiceSkip").hidden = next !== "speaking";
    $("#voiceMessage").classList.toggle("active", mode === "message");
    $("#voiceLive").classList.toggle("active", mode === "live");
    $("#voiceMessage").setAttribute("aria-pressed", String(mode === "message"));
    $("#voiceLive").setAttribute("aria-pressed", String(mode === "live"));
  }

  async function openMic(onChunk) {
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    } catch (error) {
      throw new Error(error?.name === "NotFoundError" ? "Mikrofon bulunamadı." : "Mikrofona erişilemedi. Windows Ayarlar → Gizlilik → Mikrofon iznini denetle.");
    }
    const context = new AudioContext({ sampleRate: voice.SAMPLE_RATE });
    const source = context.createMediaStreamSource(stream);
    // ScriptProcessor needs no separate worklet file, which the packaged app could not load from file://.
    const processor = context.createScriptProcessor(2048, 1, 1);
    processor.onaudioprocess = (event) => {
      const chunk = new Float32Array(event.inputBuffer.getChannelData(0));
      $("#voiceLevel").value = Math.min(1, voice.rms(chunk) * 8);
      onChunk(chunk);
    };
    source.connect(processor);
    processor.connect(context.destination);
    return {
      close() {
        processor.onaudioprocess = null;
        source.disconnect();
        processor.disconnect();
        stream.getTracks().forEach((track) => track.stop());
        context.close().catch(() => {});
      }
    };
  }

  function stop() {
    session += 1;
    mic?.close();
    mic = null;
    recorded = [];
    detector = null;
    mode = "";
    window.speechSynthesis?.cancel();
    setState("idle");
  }

  async function toText(chunks) {
    const result = await window.agentHub.transcribeVoice({
      provider: settings.provider,
      audio: voice.toBase64(voice.encodeWav(chunks)),
      language: language().slice(0, 2)
    });
    return result.text;
  }

  async function ensureProvider() {
    const providers = await window.agentHub.getVoiceStatus();
    const ready = settings.provider === "auto" ? providers.some((item) => item.configured) : providers.some((item) => item.id === settings.provider && item.configured);
    if (!ready) {
      toast("Önce ses tanıma için bir servis bağla.", "error");
      showView("userSettings");
      showSettingsSection("voice");
      return false;
    }
    if (localStorage.getItem("taxcli:voice-consent") === "1") return true;
    const accepted = await askUserConfirmation({
      title: "Sesin yazıya çevrilsin mi?",
      message: "Konuşman, yazıya çevrilmesi için seçtiğin servise gönderilir. TaxCLI ses kaydını saklamaz.",
      confirmLabel: "Sesi kullan",
      eyebrow: "SES",
      icon: "fa-solid fa-microphone"
    });
    if (accepted) localStorage.setItem("taxcli:voice-consent", "1");
    return accepted;
  }

  async function start(nextMode) {
    if (mode) return stop();
    const id = ++session;
    mode = nextMode;
    try {
      if (!(await ensureProvider()) || id !== session) { if (id === session) stop(); return; }
      const opened = await openMic((chunk) => (nextMode === "live" ? hearLive(chunk) : hearMessage(chunk)));
      if (id !== session) return opened.close();
      mic = opened;
      detector = new voice.SpeechDetector();
      recorded = [];
      setState(nextMode === "live" ? "listening" : "recording");
    } catch (error) {
      stop();
      toast(error.message, "error");
    }
  }

  // ── Voice message: record, transcribe, put the text in the prompt box ──
  function hearMessage(chunk) {
    if (state !== "recording") return;
    recorded.push(chunk);
    if (recorded.length * chunk.length >= voice.MAX_SECONDS * voice.SAMPLE_RATE) finishMessage();
  }

  async function finishMessage() {
    if (state !== "recording") return;
    const id = session;
    const chunks = recorded;
    mic?.close();
    mic = null;
    setState("transcribing");
    try {
      if (!chunks.some((chunk) => voice.rms(chunk) > 0.006)) throw new Error("Ses duyulmadı. Mikrofonunu denetleyip tekrar dene.");
      const text = await toText(chunks);
      if (id !== session) return;
      if (!text) throw new Error("Konuşma anlaşılamadı. Tekrar dene.");
      const prompt = $("#prompt");
      prompt.value = [prompt.value.trim(), text].filter(Boolean).join(" ");
      prompt.dispatchEvent(new Event("input", { bubbles: true }));
      prompt.focus();
      stop();
      if (settings.autoSend && !isRunning) await runPrompt();
    } catch (error) {
      if (id !== session) return;
      stop();
      toast(error.message, "error");
    }
  }

  // ── Live conversation: listen → run with the selected model → read the answer ──
  function hearLive(chunk) {
    if (state !== "listening") return;
    const result = detector.push(chunk);
    if (Array.isArray(result)) liveTurn(result);
  }

  async function liveTurn(chunks) {
    const id = session;
    setState("transcribing");
    try {
      const text = await toText(chunks);
      if (id !== session) return;
      if (voice.isEndPhrase(text)) return stop();
      if (text) {
        setState("thinking");
        await waitUntilIdle(id);
        if (id !== session) return;
        const draft = $("#prompt").value;
        $("#prompt").value = text;
        lastReply = null;
        await runPrompt();
        await waitUntilIdle(id);
        if (id !== session) return;
        // Nothing started (no project, no engine…): the toast says why, so end instead of looping.
        if ($("#prompt").value === text) return stop();
        if (draft.trim() && !$("#prompt").value) $("#prompt").value = draft;
        await speak(lastReply ? lastReply.text : "Görev tamamlandı.", id);
        if (id !== session) return;
      }
      detector.reset();
      setState("listening");
    } catch (error) {
      if (id !== session) return;
      stop();
      toast(error.message, "error");
    }
  }

  async function waitUntilIdle(id) {
    while (id === session && (isRunning || activeOfficeJobId)) await new Promise((resolve) => setTimeout(resolve, 250));
  }

  function currentVoice() {
    return voice.pickVoice(window.speechSynthesis?.getVoices(), language(), settings.voiceURI);
  }

  let warnedNoVoice = false;
  async function speak(markdown, id = session) {
    const chosen = currentVoice();
    if (!chosen) {
      if (!warnedNoVoice) toast("Bu dilde yüklü ses yok; yanıt yalnızca ekranda. Windows Ayarlar → Saat ve dil → Konuşma bölümünden ses ekle.", "error");
      warnedNoVoice = true;
      return;
    }
    const t = window.TaxCliI18n?.t || ((value) => value);
    window.speechSynthesis.cancel();
    if (mode === "live") setState("speaking");
    for (const part of voice.splitSpeech(voice.speechText(markdown, { codeNote: t("Kod ekranda."), moreNote: t("Devamı ekranda.") }))) {
      if (id !== session || (mode === "live" && state !== "speaking")) return;
      await new Promise((resolve) => {
        const utterance = new SpeechSynthesisUtterance(part);
        utterance.voice = chosen;
        utterance.lang = chosen.lang;
        utterance.rate = settings.rate;
        utterance.onend = resolve;
        utterance.onerror = resolve;
        window.speechSynthesis.speak(utterance);
      });
    }
  }

  window.addEventListener("taxcli:run-finished", (event) => {
    lastReply = event.detail;
    if (!mode && settings.readAloud && event.detail.ok) speak(event.detail.text);
  });
  window.agentHub.onAgentEvent((payload) => {
    if (payload.type === "approval-request" && mode === "live") speak("Onayın gerekiyor. Ekrana bak.").then(() => { if (mode === "live" && state === "speaking") setState("thinking"); });
  });

  $("#voiceMessage").addEventListener("click", () => (mode === "message" && state === "recording" ? finishMessage() : start("message")));
  $("#voiceLive").addEventListener("click", () => start("live"));
  $("#voiceDone").addEventListener("click", finishMessage);
  $("#voiceCancel").addEventListener("click", stop);
  $("#voiceSkip").addEventListener("click", () => { setState("thinking"); window.speechSynthesis.cancel(); });
  window.addEventListener("beforeunload", stop);

  // ── Settings ──
  async function renderSettings() {
    const providers = await window.agentHub.getVoiceStatus();
    const select = $("#voiceProvider");
    select.innerHTML = `<option value="auto">Otomatik</option>${providers.map((item) => `<option value="${escapeHtml(item.id)}">${escapeHtml(item.name)}</option>`).join("")}`;
    select.value = settings.provider;
    $("#voiceProviderList").innerHTML = providers.map((item) => `<div class="s-row"><span class="s-row-copy"><strong data-no-i18n>${escapeHtml(item.name)}</strong><small>${item.configured ? "Bağlı" : "Anahtar eklenmedi"}</small></span><button type="button" class="s-btn" data-voice-link="${escapeHtml(item.keyUrl)}">Anahtar al</button><button type="button" class="s-btn" data-voice-key="${escapeHtml(item.id)}">${item.configured ? "Değiştir" : "Bağla"}</button></div>`).join("");
    $("#voiceAutoSend").checked = settings.autoSend;
    $("#voiceReadAloud").checked = settings.readAloud;
    $("#voiceRate").value = String(settings.rate);
    const voices = window.speechSynthesis?.getVoices().filter((item) => item.localService) || [];
    $("#voiceName").innerHTML = `<option value="">Otomatik</option>${voices.map((item) => `<option value="${escapeHtml(item.voiceURI)}" data-no-i18n>${escapeHtml(item.name)} (${escapeHtml(item.lang)})</option>`).join("")}`;
    $("#voiceName").value = settings.voiceURI;
  }
  const refresh = () => renderSettings().catch((error) => toast(error.message, "error"));
  const bind = (id, key, read) => $(id).addEventListener("change", (event) => { settings[key] = read(event.target); save(); });
  bind("#voiceProvider", "provider", (input) => input.value);
  bind("#voiceAutoSend", "autoSend", (input) => input.checked);
  bind("#voiceReadAloud", "readAloud", (input) => input.checked);
  bind("#voiceName", "voiceURI", (input) => input.value);
  bind("#voiceRate", "rate", (input) => Math.max(0.6, Math.min(1.6, Number(input.value) || 1)));
  $("#voiceTest").addEventListener("click", () => speak((window.TaxCliI18n?.t || String)("Merhaba, sesim böyle duyuluyor.")));
  $("#voiceProviderList").addEventListener("click", (event) => {
    const link = event.target.closest("[data-voice-link]");
    if (link) return window.agentHub.openExternal(link.dataset.voiceLink).catch((error) => toast(error.message, "error"));
    const key = event.target.closest("[data-voice-key]");
    if (key) openApiKeyModal(key.dataset.voiceKey);
  });
  window.speechSynthesis?.addEventListener?.("voiceschanged", () => { if ($('[data-settings-panel="voice"]').classList.contains("active")) refresh(); });

  window.TaxCliVoiceUi = Object.freeze({ toggleMessage: () => $("#voiceMessage").click(), toggleLive: () => start("live"), renderSettings: refresh });
  setState("idle");
})();
