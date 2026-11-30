// Browser voice I/O: speech-to-text (Web Speech API), text-to-speech
// (speechSynthesis), a phone ring, and a field-noise generator.
// All of it is built into Chrome/Edge — no API key needed.

import { hasDevanagari, romanize } from './translit.js';

const LOCALES = { hi: 'hi-IN', mr: 'mr-IN', en: 'en-IN', pa: 'pa-IN' };
const SR = typeof window !== 'undefined' ? (window.SpeechRecognition || window.webkitSpeechRecognition) : null;

export const voiceSupport = {
  stt: !!SR,
  tts: typeof window !== 'undefined' && 'speechSynthesis' in window,
};

// ---------- speech to text ----------

let activeRec = null;

/**
 * Listen once. Resolves { text, confidence, alternatives } or { silence: true }
 * or { error }. `onInterim` gets live partial text.
 */
export function listenOnce({ lang = 'hi', timeoutMs = 8000, onInterim = () => {} } = {}) {
  return new Promise((resolve) => {
    if (!SR) { resolve({ error: 'unsupported' }); return; }
    stopListening();
    const rec = new SR();
    activeRec = rec;
    rec.lang = LOCALES[lang] || 'hi-IN';
    rec.interimResults = true;
    rec.maxAlternatives = 3;
    rec.continuous = false;
    let settled = false;
    let heardSomething = false;
    let finalResult = null;
    let lastInterim = '';
    const finish = (val) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      clearTimeout(hangTimer);
      if (activeRec === rec) activeRec = null;
      resolve(val);
    };
    const timer = setTimeout(() => { try { rec.stop(); } catch { /* already stopped */ } if (!heardSomething) finish({ silence: true }); }, timeoutMs);
    // If the recogniser hangs after hearing speech, don't leave the farmer waiting.
    let hangTimer = null;
    const armHang = () => { clearTimeout(hangTimer); hangTimer = setTimeout(() => { try { rec.stop(); } catch { /* ignore */ } setTimeout(() => finish(finalResult || fromInterim() || { silence: true }), 800); }, 4000); };
    rec.onresult = (e) => {
      heardSomething = true;
      clearTimeout(timer);
      armHang();
      const res = e.results[e.results.length - 1];
      if (res.isFinal) {
        const alts = Array.from(res).map((a) => ({ text: a.transcript.trim(), confidence: a.confidence }));
        finalResult = { text: alts[0].text, confidence: alts[0].confidence, alternatives: alts };
        finish(finalResult);
      } else {
        lastInterim = res[0].transcript.trim();
        onInterim(res[0].transcript);
      }
    };
    rec.onerror = (e) => {
      if (e.error === 'no-speech') finish(fromInterim() || { silence: true });
      else if (e.error === 'aborted') finish({ aborted: true });
      else finish({ error: e.error });
    };
    // Some Chrome builds end without marking a result final. Use what was on
    // screen rather than dropping it (confidence 0 = unknown).
    const fromInterim = () => (lastInterim ? { text: lastInterim, confidence: 0, alternatives: [], interim: true } : null);
    rec.onend = () => finish(finalResult || fromInterim() || { silence: true });
    try { rec.start(); } catch (err) { finish({ error: String(err) }); }
  });
}

/** Stop gracefully: the recogniser still delivers what it heard. */
export function finishListening() {
  if (activeRec) { try { activeRec.stop(); } catch { /* ignore */ } }
}

export function isListening() { return !!activeRec; }

export function stopListening() {
  if (activeRec) { try { activeRec.abort(); } catch { /* ignore */ } activeRec = null; }
}

// ---------- text to speech ----------

let voices = [];
function loadVoices() { voices = window.speechSynthesis ? window.speechSynthesis.getVoices() : []; }
if (voiceSupport.tts) {
  loadVoices();
  window.speechSynthesis.onvoiceschanged = loadVoices;
}

export function pickVoice(lang) {
  if (!voices.length) loadVoices();
  const want = LOCALES[lang] || 'hi-IN';
  const byLocale = (loc) => voices.find((v) => v.lang?.replace('_', '-').toLowerCase() === loc.toLowerCase());
  // Marathi voices are rare on desktops; Hindi voices read Devanagari Marathi well.
  return byLocale(want) || (lang === 'mr' ? byLocale('hi-IN') : null)
    || voices.find((v) => v.lang?.toLowerCase().startsWith(want.slice(0, 2)))
    || (lang === 'en' ? voices.find((v) => v.lang?.startsWith('en')) : byLocale('hi-IN')) || null;
}

// Some voices are listed as Hindi but skip Devanagari and say nothing (seen
// with macOS "Lekha" in recent Chrome). Check each voice once with a quiet
// test phrase: a real reading of it takes about a second, a skipped one a
// fraction of that. Voices that fail get romanized text instead.
const PROBE_TEXT = 'बिजली आ गई है';
const PROBE_MIN_MS = 450;
const devanagariOk = new Map();   // voice name → true | false
const probes = new Map();         // voice name → Promise<boolean | null>

function probeDevanagari(voice) {
  if (!voice || !voiceSupport.tts) return Promise.resolve(null);
  if (devanagariOk.has(voice.name)) return Promise.resolve(devanagariOk.get(voice.name));
  if (probes.has(voice.name)) return probes.get(voice.name);
  const p = new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(PROBE_TEXT);
    u.voice = voice;
    u.lang = voice.lang;
    u.volume = 0.01;
    let started = 0;
    let settled = false;
    const done = (ok) => {
      if (settled) return;
      settled = true;
      probes.delete(voice.name);
      if (ok !== null) devanagariOk.set(voice.name, ok);
      resolve(ok);
    };
    u.onstart = () => { started = performance.now(); };
    u.onend = () => done(started ? performance.now() - started >= PROBE_MIN_MS : null);
    u.onerror = () => done(null);   // not allowed yet / interrupted: try again later
    setTimeout(() => done(started ? true : null), 3000);
    window.speechSynthesis.speak(u);
  });
  probes.set(voice.name, p);
  return p;
}

/** Check the Hindi voice early (call from a click), so the first reply isn't delayed. */
export function warmUpVoice(lang = 'hi') {
  return probeDevanagari(pickVoice(lang));
}

export function speak(text, lang = 'hi', { muted = false } = {}) {
  if (muted || !voiceSupport.tts || !text) return new Promise((r) => setTimeout(r, muted ? 300 : 0));
  const v = pickVoice(lang);
  if (v && hasDevanagari(text)) {
    return probeDevanagari(v).then((ok) => say(ok === false ? romanize(text) : text, v, lang));
  }
  return say(text, v, lang);
}

function say(text, v, lang) {
  return new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(text);
    if (v) u.voice = v;
    u.lang = v?.lang || LOCALES[lang] || 'hi-IN';
    u.rate = 0.95;
    let done = false;
    const end = () => { if (!done) { done = true; resolve(); } };
    u.onend = end;
    u.onerror = end;
    // Safety net: some browsers never fire onend.
    setTimeout(end, 1500 + text.length * 110);
    window.speechSynthesis.speak(u);
  });
}

export function stopSpeaking() {
  if (voiceSupport.tts) window.speechSynthesis.cancel();
}

export function isSpeaking() {
  return voiceSupport.tts && window.speechSynthesis.speaking;
}

// ---------- ring + field noise (Web Audio) ----------

let ctx = null;
function audio() {
  if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

export async function ring(times = 2) {
  const a = audio();
  for (let i = 0; i < times; i++) {
    const t = a.currentTime;
    for (const f of [440, 480]) {
      const o = a.createOscillator();
      const g = a.createGain();
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.08, t + 0.05);
      g.gain.setValueAtTime(0.08, t + 0.9);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.0);
      o.connect(g).connect(a.destination);
      o.start(t);
      o.stop(t + 1.05);
    }
    await new Promise((r) => setTimeout(r, 1400));
  }
}

let noiseNodes = [];
export function setNoise(kind, volume = 0.25) {
  noiseNodes.forEach((n) => { try { n.stop?.(); n.disconnect(); } catch { /* ignore */ } });
  noiseNodes = [];
  if (!kind || kind === 'none') return;
  const a = audio();
  const gain = a.createGain();
  gain.gain.value = volume;
  gain.connect(a.destination);
  noiseNodes.push(gain);

  // brown noise base
  const len = a.sampleRate * 2;
  const buf = a.createBuffer(1, len, a.sampleRate);
  const data = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; data[i] = last * 3.5; }
  const src = a.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  const filter = a.createBiquadFilter();
  src.connect(filter).connect(gain);
  src.start();
  noiseNodes.push(src, filter);

  if (kind === 'pump') {
    filter.type = 'lowpass'; filter.frequency.value = 400;
    for (const f of [50, 100, 150]) {
      const o = a.createOscillator(); const g = a.createGain();
      o.type = 'sawtooth'; o.frequency.value = f; g.gain.value = 0.05 / (f / 50);
      o.connect(g).connect(gain); o.start(); noiseNodes.push(o, g);
    }
  } else if (kind === 'wind') {
    filter.type = 'bandpass'; filter.frequency.value = 800; filter.Q.value = 0.6;
    const lfo = a.createOscillator(); const lg = a.createGain();
    lfo.frequency.value = 0.25; lg.gain.value = 500;
    lfo.connect(lg).connect(filter.frequency); lfo.start(); noiseNodes.push(lfo, lg);
  } else if (kind === 'tractor') {
    filter.type = 'lowpass'; filter.frequency.value = 250;
    const o = a.createOscillator(); const g = a.createGain(); const am = a.createOscillator(); const amg = a.createGain();
    o.type = 'square'; o.frequency.value = 32; g.gain.value = 0.06;
    am.frequency.value = 8; amg.gain.value = 0.04;
    am.connect(amg).connect(g.gain);
    o.connect(g).connect(gain); o.start(); am.start();
    noiseNodes.push(o, g, am, amg);
  }
}
