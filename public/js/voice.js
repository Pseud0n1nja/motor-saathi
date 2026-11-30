// Browser voice I/O: speech-to-text (Web Speech API), text-to-speech
// (speechSynthesis), a phone ring, and a field-noise generator.
// All of it is built into Chrome/Edge — no API key needed.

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
    const finish = (val) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (activeRec === rec) activeRec = null;
      resolve(val);
    };
    const timer = setTimeout(() => { try { rec.stop(); } catch { /* already stopped */ } if (!heardSomething) finish({ silence: true }); }, timeoutMs);
    rec.onresult = (e) => {
      heardSomething = true;
      clearTimeout(timer);
      const res = e.results[e.results.length - 1];
      if (res.isFinal) {
        const alts = Array.from(res).map((a) => ({ text: a.transcript.trim(), confidence: a.confidence }));
        finalResult = { text: alts[0].text, confidence: alts[0].confidence, alternatives: alts };
        finish(finalResult);
      } else {
        onInterim(res[0].transcript);
      }
    };
    rec.onerror = (e) => {
      if (e.error === 'no-speech') finish({ silence: true });
      else if (e.error === 'aborted') finish({ aborted: true });
      else finish({ error: e.error });
    };
    rec.onend = () => finish(finalResult || (heardSomething ? { silence: true } : { silence: true }));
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

export function speak(text, lang = 'hi', { muted = false } = {}) {
  return new Promise((resolve) => {
    if (muted || !voiceSupport.tts || !text) { setTimeout(resolve, muted ? 300 : 0); return; }
    const u = new SpeechSynthesisUtterance(text);
    const v = pickVoice(lang);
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
