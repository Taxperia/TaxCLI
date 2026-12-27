const test = require("node:test");
const assert = require("node:assert/strict");
const voice = require("../src/voice");
const { VOICE_PROVIDERS, resolveVoiceProvider, transcribe } = require("../electron/voice");

const tone = (level, size = 2048) => Float32Array.from({ length: size }, (_, i) => Math.sin(i / 5) * level);
const audio = Buffer.from(voice.encodeWav([tone(0.3)])).toString("base64");
const provider = (id) => VOICE_PROVIDERS.find((item) => item.id === id);

test("recordings become valid 16 kHz mono WAV files within the IPC limit", () => {
  const wav = Buffer.from(voice.encodeWav([Float32Array.from([0, 1, -1, 5])]));
  assert.equal(wav.toString("latin1", 0, 4), "RIFF");
  assert.equal(wav.readUInt32LE(24), 16000);
  assert.equal(wav.readUInt32LE(40), 8);
  assert.deepEqual([wav.readInt16LE(46), wav.readInt16LE(48), wav.readInt16LE(50)], [32767, -32768, 32767]);
  assert.equal(voice.toBase64(wav), wav.toString("base64"));
  assert.ok((voice.MAX_SECONDS + 1) * voice.SAMPLE_RATE * 2 * 4 / 3 < 5 * 1024 * 1024);
});

test("the detector finds an utterance and ignores silence and short clicks", () => {
  const detector = new voice.SpeechDetector();
  for (let i = 0; i < 20; i += 1) assert.equal(detector.push(tone(0.002)), null);
  detector.push(tone(0.3));
  assert.equal(detector.push(tone(0.3)), "start");
  for (let i = 0; i < 4; i += 1) assert.equal(detector.push(tone(0.3)), null);
  let result = null;
  for (let i = 0; i < 12 && !result; i += 1) result = detector.push(tone(0.002));
  assert.ok(Array.isArray(result) && result.length >= 6);
  detector.push(tone(0.3)); detector.push(tone(0.3));
  for (let i = 0; i < 12; i += 1) assert.ok(!Array.isArray(detector.push(tone(0.002))), "a click is not speech");
});

test("answers are read without code, links or markup and in short parts", () => {
  const text = voice.speechText("## Sonuç\n- **Tamam**: [belge](https://a.com/x)\n```js\nrm -rf /\n```\nBitti");
  assert.doesNotMatch(text, /rm -rf|https|[*#`]/);
  assert.match(text, /Sonuç\. Tamam: belge/);
  const long = voice.speechText("Bir cümle daha. ".repeat(300));
  assert.ok(long.length < 1300);
  const parts = voice.splitSpeech(`${long} ${"x".repeat(450)}`);
  assert.ok(parts.every((part) => part.length <= 200));
  assert.ok(voice.isEndPhrase("Konuşmayı bitir."));
  assert.ok(!voice.isEndPhrase("Konuşmayı bitir ve dosyayı kaydet"));
});

test("only voices installed on the computer are used", () => {
  const voices = [{ lang: "tr-TR", voiceURI: "cloud", localService: false }, { lang: "tr-TR", voiceURI: "tolga", localService: true }, { lang: "en-US", voiceURI: "zira", localService: true }];
  assert.equal(voice.pickVoice(voices, "tr").voiceURI, "tolga");
  assert.equal(voice.pickVoice(voices, "tr", "zira").voiceURI, "zira");
  assert.equal(voice.pickVoice(voices, "ja"), null);
});

test("each provider receives the audio in its own format and the key stays in a header", async () => {
  const calls = [];
  const respond = (body) => async (url, options) => { calls.push({ url, options }); return { ok: true, json: async () => body }; };
  assert.equal(await transcribe({ provider: provider("gemini"), apiKey: "k-gemini", audio, language: "tr", request: respond({ candidates: [{ content: { parts: [{ text: "x", thought: true }, { text: " merhaba " }] } }] }) }), "merhaba");
  assert.equal(calls[0].options.headers["x-goog-api-key"], "k-gemini");
  assert.equal(JSON.parse(calls[0].options.body).contents[0].parts[0].inlineData.data, audio);
  assert.equal(await transcribe({ provider: provider("groq"), apiKey: "k-groq", audio, language: "tr", request: respond({ text: "selam" }) }), "selam");
  assert.equal(calls[1].options.body.get("language"), "tr");
  assert.equal(calls[1].options.body.get("file").type, "audio/wav");
  for (const call of calls) assert.doesNotMatch(call.url, /k-(gemini|groq)/);
});

test("a retired model falls back to the next one, other failures do not retry", async () => {
  const statuses = [404, 200];
  let used = 0;
  const request = async () => { const status = statuses[used++]; return { ok: status === 200, status, json: async () => ({ text: "ok" }), text: async () => "" }; };
  assert.equal(await transcribe({ provider: provider("openai"), apiKey: "key", audio, request }), "ok");
  let count = 0;
  await assert.rejects(transcribe({ provider: provider("openai"), apiKey: "key", audio, request: async () => { count += 1; return { ok: false, status: 401, text: async () => "" }; } }), /kabul edilmedi/);
  assert.equal(count, 1);
  await assert.rejects(transcribe({ provider: provider("groq"), apiKey: "key", audio: "bozuk!", request }), /geçersiz/);
});

test("the provider is the chosen one or the first with a key", () => {
  assert.equal(resolveVoiceProvider("auto", { groq: "x" }).id, "groq");
  assert.throws(() => resolveVoiceProvider("openai", { groq: "x" }), /anahtarı yok/);
  assert.throws(() => resolveVoiceProvider("auto", {}), /anahtarı yok/);
});
