(function exposeVoice(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else if (root) root.TaxCliVoice = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createVoice() {
  "use strict";
  // Audio and text helpers for voice input. No DOM here, so Node can test it.
  const SAMPLE_RATE = 16000;
  const MAX_SECONDS = 110; // keeps the base64 WAV under the 5 MB IPC limit

  function rms(samples) {
    let sum = 0;
    for (const value of samples) sum += value * value;
    return samples.length ? Math.sqrt(sum / samples.length) : 0;
  }

  /** 16-bit mono PCM WAV from a list of Float32Array chunks. */
  function encodeWav(chunks, sampleRate = SAMPLE_RATE) {
    const length = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
    const bytes = new Uint8Array(44 + length * 2);
    const view = new DataView(bytes.buffer);
    const text = (offset, value) => { for (let i = 0; i < value.length; i += 1) bytes[offset + i] = value.charCodeAt(i); };
    text(0, "RIFF"); view.setUint32(4, 36 + length * 2, true); text(8, "WAVEfmt ");
    view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true); view.setUint16(34, 16, true);
    text(36, "data"); view.setUint32(40, length * 2, true);
    let offset = 44;
    for (const chunk of chunks) {
      for (const value of chunk) {
        const clamped = Math.max(-1, Math.min(1, value));
        view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
        offset += 2;
      }
    }
    return bytes;
  }

  function toBase64(bytes) {
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(binary);
  }

  /** Finds one utterance in a live microphone stream; the noise floor adapts to the room. */
  class SpeechDetector {
    constructor({ sampleRate = SAMPLE_RATE, silenceMs = 1100, minSpeechMs = 350, maxSeconds = MAX_SECONDS } = {}) {
      Object.assign(this, { sampleRate, silenceMs, minSpeechMs, maxSeconds, floor: 0.004 });
      this.reset();
    }

    reset() { this.chunks = []; this.speaking = false; this.speechMs = 0; this.quietMs = 0; this.totalMs = 0; this.streak = 0; }

    /** Returns the utterance's chunks when it ends, "start" when speech begins, otherwise null. */
    push(chunk) {
      const ms = chunk.length / this.sampleRate * 1000;
      const level = rms(chunk);
      const loud = level > Math.max(0.012, this.floor * 3);
      this.chunks.push(chunk);
      if (!this.speaking) {
        if (!loud) this.floor = this.floor * 0.95 + level * 0.05;
        this.streak = loud ? this.streak + 1 : 0;
        if (this.streak >= 2) {
          this.speaking = true;
          this.speechMs = ms * this.streak;
          this.quietMs = 0;
          this.totalMs = ms * this.chunks.length;
          return "start";
        }
        if (this.chunks.length > 4) this.chunks.shift(); // keep the first syllable
        return null;
      }
      this.totalMs += ms;
      if (loud) { this.speechMs += ms; this.quietMs = 0; } else this.quietMs += ms;
      if (this.quietMs < this.silenceMs && this.totalMs < this.maxSeconds * 1000) return null;
      const utterance = this.speechMs >= this.minSpeechMs ? this.chunks : null;
      this.reset();
      return utterance;
    }
  }

  /** Markdown answer → text worth hearing: no code, links, tables or symbols. */
  function speechText(markdown, { limit = 1200, codeNote = "Kod ekranda.", moreNote = "Devamı ekranda." } = {}) {
    let text = String(markdown || "")
      .replace(/```[\s\S]*?(```|$)/g, ` ${codeNote} `)
      .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
      .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
      .replace(/https?:\/\/\S+/g, " ")
      .replace(/^\s*\|?[\s:|-]+\|[\s:|-]*$/gm, "")
      .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+[.)])\s+/gm, "")
      .replace(/[*_~`#]+/g, "")
      .replace(/\|/g, " ")
      .replace(/([^.!?:;\n])\s*\n+/g, "$1. ")
      .replace(/\s+/g, " ")
      .replace(/\. \.(?= |$)/g, ".")
      .trim();
    if (text.length > limit) {
      const cut = text.slice(0, limit);
      const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "));
      text = `${end > limit / 2 ? cut.slice(0, end + 1) : cut} ${moreNote}`;
    }
    return text;
  }

  /** Chromium drops long utterances, so speak sentence by sentence. */
  function splitSpeech(text, size = 200) {
    const parts = [];
    let current = "";
    for (const sentence of String(text || "").match(/[^.!?…]+[.!?…]*\s*/g) || []) {
      for (let rest = sentence; rest;) {
        if ((current + rest).length <= size) { current += rest; break; }
        if (current.trim()) { parts.push(current.trim()); current = ""; continue; }
        const space = rest.lastIndexOf(" ", size);
        const cut = space > 0 ? space : size;
        parts.push(rest.slice(0, cut).trim());
        rest = rest.slice(cut).trimStart();
      }
    }
    if (current.trim()) parts.push(current.trim());
    return parts;
  }

  /** Best on-device voice for a language; cloud voices are never picked. */
  function pickVoice(voices, language, preferred = "") {
    const local = Array.from(voices || []).filter((voice) => voice.localService);
    const code = String(language || "tr").slice(0, 2).toLowerCase();
    return local.find((voice) => voice.voiceURI === preferred)
      || local.find((voice) => String(voice.lang).toLowerCase().startsWith(code))
      || null;
  }

  function isEndPhrase(text) {
    return /^(konuşmayı|sesli sohbeti|sohbeti) (bitir|kapat|sonlandır)$|^(end|stop) (the )?(conversation|voice chat)$/i.test(String(text || "").trim().replace(/[.!]+$/, ""));
  }

  return Object.freeze({ SAMPLE_RATE, MAX_SECONDS, rms, encodeWav, toBase64, SpeechDetector, speechText, splitSpeech, pickVoice, isEndPhrase });
});
