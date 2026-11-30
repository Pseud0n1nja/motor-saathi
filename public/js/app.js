// Motor Saathi — wires the pump simulator, the dialog manager and the
// browser's voice I/O to the page.

import { PumpSim } from './pump.js';
import { Dialog } from './dialog.js';
import { understand } from './nlu.js';
import {
  voiceSupport, listenOnce, stopListening, finishListening, isListening,
  speak, stopSpeaking, ring, setNoise, pickVoice, warmUpVoice,
} from './voice.js';

const $ = (id) => document.getElementById(id);
const LANG_NAME = { hi: 'Hindi', mr: 'Marathi', en: 'English', pa: 'Punjabi' };

// ---------- state ----------

const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } },
};

const pump = new PumpSim();
const saved = store.get('motor-saathi-memory', {});
// Every page load starts in Hindi (the "Farmer speaks" default); within a
// session Saathi follows the language the farmer uses.
const dialog = new Dialog(pump, { lang: 'hi', memory: { usual_min: saved.usual_min || 90 } });
let llmAvailable = false;
let chain = Promise.resolve();
let callStartedAt = null;
let tickTimer = null;
let listeningAuto = false;

// ---------- samples (same pipeline as the mic) ----------

const SAMPLES = [
  { label: 'Hindi: full instruction', text: 'हाँ, डेढ़ घंटा चला दे, पानी कम हो तो बंद कर देना' },
  { label: 'Hinglish (romanized)', text: 'Haan, dedh ghanta chala de, tank full ho toh band kar dena' },
  { label: 'Marathi + English', text: 'मोटर ऑन कर, पाणी कमी झालं तर बंद कर' },
  { label: 'Marathi: duration', text: 'दीड तास चालव' },
  { label: 'Yes', text: 'हाँ' },
  { label: 'Correction', text: 'नहीं, दो घंटे' },
  { label: 'Status: last night', text: 'कल रात कितना चला?' },
  { label: 'Status: water', text: 'पानी कितना है?' },
  { label: 'Schedule', text: 'अभी नहीं, सुबह पांच बजे चलाना' },
  { label: 'Same as usual', text: 'रोज की तरह' },
  { label: 'Changes mind', text: 'chala de... nahi ruk ja' },
  { label: 'English', text: 'Start the motor for 45 minutes' },
  { label: 'Stop', text: 'मोटर बंद करो' },
  { label: 'Noisy (low confidence)', text: 'हाँ … घंटा …', asr: 0.42, tag: 'noisy' },
  { label: 'Garbled / unclear', text: 'ग्रर्र म्म वो उधर', asr: 0.7, tag: 'unclear' },
];

// ---------- rendering ----------

function render() {
  const s = pump.snapshot();
  $('clock').textContent = s.clock;
  $('m-power').textContent = s.power ? 'ON' : 'OFF';
  $('m-power').className = `big ${s.power ? 'on' : 'off'}`;
  for (const ph of ['R', 'Y', 'B']) $(`ph-${ph}`).className = `ph ${s.phases[ph] ? 'on' : ''}`;
  $('m-volt').textContent = `${s.voltage} V`;
  $('m-volt').className = `big ${s.power && s.voltage < 180 ? 'bad' : ''}`;
  $('m-motor').textContent = s.running ? 'RUNNING' : (s.pendingRestart ? 'WAITING' : 'OFF');
  $('m-motor').className = `big motor ${s.running ? 'run' : ''}`;
  $('well-pct').textContent = `${s.well}%`;
  $('well-bar').style.width = `${s.well}%`;
  $('well-bar').classList.toggle('low', s.well < 20);
  $('tank-pct').textContent = `${s.tank}%`;
  $('tank-bar').style.width = `${s.tank}%`;
  $('ran').textContent = s.running || s.ran ? `${s.ran} min` : '0 min';
  $('left').textContent = s.running ? `${s.left} min` : '–';
  const plan = s.plan;
  let planText = '–';
  if (s.schedule) planText = `Scheduled ${s.schedule.schedule_at}, ${s.schedule.duration_min} min`;
  else if (plan && (s.running || s.pendingRestart)) planText = `${plan.duration_min} min${plan.stop_if.length ? ` · stop if ${plan.stop_if.join(', ').replace('_', ' ')}` : ''}`;
  $('plan').textContent = planText;
  if (callStartedAt) {
    const secs = Math.floor((Date.now() - callStartedAt) / 1000);
    $('call-timer').textContent = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
  }
}

function setCall(state) {
  const dot = $('call-dot');
  dot.className = `call-dot ${state}`;
  $('call-status').textContent = { idle: 'No call', ringing: 'Ringing…', active: 'On call', ended: 'Call ended' }[state];
  document.body.dataset.call = state;
  if (state === 'active' && !callStartedAt) callStartedAt = Date.now();
  if (state === 'ended' || state === 'idle') { callStartedAt = null; $('call-timer').textContent = ''; }
}

function addLine(who, html) {
  const t = $('transcript');
  t.querySelector('.hint')?.remove();
  const div = document.createElement('div');
  div.className = `line ${who}`;
  div.innerHTML = html;
  t.appendChild(div);
  t.scrollTop = t.scrollHeight;
}

function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

function addFarmerLine(turn, extra = '') {
  const lang = `${LANG_NAME[turn.lang] || turn.lang}${turn.mixed ? ' + English' : ''}`;
  const confClass = turn.confidence < 0.6 ? 'low' : 'ok';
  addLine('farmer', `<div class="who">Farmer${extra}</div><div class="said">${esc(turn.text)}</div>
    <div class="tags"><span class="tag">${lang}</span><span class="tag ${confClass}">confidence ${turn.confidence.toFixed(2)}</span><span class="tag">${turn.intent.intent}</span>${turn.source === 'claude' ? '<span class="tag claude">Claude</span>' : ''}</div>`);
}

function addSaathiLine(r) {
  addLine('saathi', `<div class="who">Saathi</div><div class="said">${esc(r.text)}</div>${r.gloss ? `<div class="gloss">${esc(r.gloss)}</div>` : ''}`);
}

function logEvent(text, kind = '') {
  const li = document.createElement('li');
  li.className = kind;
  li.innerHTML = `<span class="t">${pump.clockText()}</span> ${esc(text)}`;
  const log = $('log');
  log.prepend(li);
  while (log.children.length > 60) log.lastChild.remove();
}

function banner(msg) {
  const b = $('banner');
  if (!msg) { b.hidden = true; return; }
  b.textContent = msg;
  b.hidden = false;
}

// ---------- running dialog actions ----------

function run(actions) {
  chain = chain.then(() => perform(actions)).catch((e) => { console.error(e); logEvent(`Error: ${e.message}`, 'bad'); });
  return chain;
}

async function perform(actions) {
  let wantListen = false;
  for (const a of actions) {
    switch (a.type) {
      case 'ring':
        stopListening();
        setCall('ringing');
        logEvent('Saathi is calling the farmer', 'call');
        if (!$('mute').checked) await ring(2); else await new Promise((r) => setTimeout(r, 600));
        setCall('active');
        break;
      case 'say':
        stopListening();
        addSaathiLine(a.reply);
        await speak(a.reply.text, a.reply.lang, { muted: $('mute').checked });
        break;
      case 'listen':
        wantListen = true;
        break;
      case 'keypad':
        $('keypad').hidden = !a.show;
        if (a.show) logEvent('3 misses: keypad fallback offered', 'warn');
        break;
      case 'end':
        wantListen = false;
        setCall('ended');
        logEvent('Call ended', 'call');
        store.set('motor-saathi-memory', { usual_min: dialog.memory.usual_min });
        break;
      case 'log':
        if (a.kind === 'turn') {
          addFarmerLine(a.data, a.data.sample ? ' <span class="sample">sample</span>' : '');
          $('json').textContent = JSON.stringify({
            heard: a.data.text, language: a.data.lang, code_mixed: a.data.mixed,
            asr_confidence: a.data.asr, confidence: a.data.confidence, understood_by: a.data.source, ...a.data.intent,
          }, null, 2);
          logEvent(`Heard (${a.data.lang}, ${a.data.confidence.toFixed(2)}): ${a.data.intent.intent}`);
        } else if (a.kind === 'no_answer') logEvent('No answer: motor left off', 'warn');
        else if (a.kind === 'keypad') logEvent(`Keypad: ${a.data.digit}`);
        break;
      default:
        break;
    }
    render();
  }
  if (wantListen && dialog.call === 'active' && $('auto-listen').checked && voiceSupport.stt) {
    setTimeout(() => listenTurn(true), 150);
  }
}

// ---------- listening ----------

async function listenTurn(auto) {
  if (isListening()) return;
  if (auto && dialog.call !== 'active') return;
  listeningAuto = auto;
  document.body.classList.add('listening');
  $('mic-label').textContent = 'Listening…';
  $('interim').textContent = '';
  // The mic listens in the language picked under "Farmer speaks"; replies still
  // follow whatever language the farmer actually used.
  const res = await listenOnce({ lang: $('lang').value || 'hi', onInterim: (t) => { $('interim').textContent = t; } });
  document.body.classList.remove('listening');
  $('mic-label').textContent = 'Tap or hold to talk';
  $('interim').textContent = '';
  if (res.aborted) return;
  if (res.error) {
    if (res.error === 'not-allowed' || res.error === 'service-not-allowed') banner('Microphone is blocked. Allow mic access in the address bar, or use the sample lines and the text box below.');
    else if (res.error === 'network') banner('Speech recognition needs an internet connection in this browser. Sample lines and typing still work.');
    else if (res.error !== 'unsupported') logEvent(`Mic error: ${res.error}`, 'warn');
    return;
  }
  if (res.silence) {
    if (listeningAuto && dialog.call === 'active') {
      logEvent('Silence (8 s)', 'warn');
      run(dialog.onSilence());
    }
    return;
  }
  logEvent(`Mic heard: "${res.text}" (speech confidence ${res.confidence ? res.confidence.toFixed(2) : 'n/a'})`);
  await handleUtterance(res.text, res.confidence, {});
}

async function handleUtterance(text, asrConfidence, meta) {
  if (!text || !text.trim()) return;
  let override = null;
  const local = understand(text, { lang: dialog.lang });
  if (local.intent === 'unknown' && llmAvailable && asrConfidence >= 0.6) {
    try {
      logEvent('Unclear to on-device parser: asking Claude');
      const r = await fetch('api/understand', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, lang: dialog.lang, pending: dialog.pending?.type || null }),
      });
      if (r.ok) {
        const j = await r.json();
        if (j.intent && j.intent !== 'unknown') override = { ...local, ...j, cues: ['claude'], text };
      }
    } catch { /* network down: stay on-device */ }
  }
  const actions = dialog.onUtterance({ text, asrConfidence, override });
  if (meta.sample) actions.forEach((a) => { if (a.type === 'log' && a.kind === 'turn') a.data.sample = true; });
  await run(actions);
}

// Simulated noise for typed and sample lines: words drop out, confidence falls.
function withNoise(text, asr) {
  const noise = $('noise').value;
  if (noise === 'none') return { text, asr };
  const words = text.split(' ');
  const kept = words.map((w, i) => ((i * 7 + words.length) % 3 === 0 ? '…' : w));
  return { text: kept.join(' '), asr: Math.min(asr, 0.48) };
}

async function speakAsFarmer(text, asr = 0.93, meta = {}) {
  stopSpeaking();
  stopListening();
  if (dialog.call !== 'active') {
    // the farmer is calling in
    dialog.call = 'active';
    setCall('active');
    logEvent('Farmer called Saathi', 'call');
  }
  const n = withNoise(text, asr);
  await handleUtterance(n.text, n.asr, meta);
}

// ---------- wiring ----------

function wire() {
  // pump events -> dialog
  pump.on((evt) => {
    const labels = {
      power_on: 'Grid power arrived', power_off: 'Power cut', fault: `Fault: ${evt.fault === 'phase' ? 'phase lost' : `low voltage ${evt.voltage} V`}, motor stopped by box`,
      well_low_stop: `Well at ${evt.well}%: dry-run cutoff`, tank_full_stop: 'Tank full: motor stopped', finished: `Run finished (${evt.ran} min)`,
      motor_on: `Motor ON for ${evt.plan?.duration_min} min`, motor_off: `Motor OFF (${evt.reason})`, auto_restarted: 'Supply healthy: auto-restart',
      scheduled: `Scheduled for ${evt.schedule?.schedule_at}`, scheduled_started: 'Scheduled run started', scheduled_failed: 'Scheduled run could not start', supply_ok: 'Supply restored',
    };
    if (labels[evt.type]) logEvent(labels[evt.type], ['fault', 'well_low_stop', 'power_off'].includes(evt.type) ? 'bad' : '');
    const actions = dialog.onPumpEvent(evt);
    if (actions.length) run(actions);
    render();
  });

  $('ev-power').onclick = () => { if (pump.power) { logEvent('Power is already on'); return; } pump.powerOn(); };
  $('ev-phase').onclick = () => { if (!pump.power) return logEvent('No power to lose a phase from', 'warn'); pump.dropPhase(); logEvent('Y phase dropped', 'bad'); render(); return undefined; };
  $('ev-volt').onclick = () => { if (!pump.power) return logEvent('No power', 'warn'); pump.dipVoltage(); logEvent('Voltage dipped to 165 V', 'bad'); render(); return undefined; };
  $('ev-well').onclick = () => { pump.lowerWell(); logEvent('Well level fell to 14%', 'bad'); render(); };
  $('ev-cut').onclick = () => { if (!pump.power) return logEvent('Power is already off'); pump.powerOff(); render(); return undefined; };
  $('ev-fix').onclick = () => { pump.restoreSupply(); render(); };

  // mic: tap to talk (ends on a pause) or hold to talk (ends on release)
  const mic = $('mic');
  let pressedAt = 0;
  mic.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (!voiceSupport.stt) { banner('Voice input needs Chrome or Edge. Use the sample lines or type below.'); return; }
    stopSpeaking();                // barge-in: the farmer can talk over Saathi
    pressedAt = Date.now();
    if (dialog.call !== 'active') { setCall('active'); dialog.call = 'active'; logEvent('Farmer called Saathi', 'call'); }
    if (isListening()) { finishListening(); return; }
    listenTurn(false);
  });
  mic.addEventListener('pointerup', () => { if (Date.now() - pressedAt > 700) finishListening(); });

  $('btn-call').onclick = () => { stopSpeaking(); stopListening(); run(dialog.incomingCall()); };
  $('btn-hang').onclick = () => {
    stopSpeaking(); stopListening();
    if (dialog.call === 'active') { dialog.hangUp(); setCall('ended'); $('keypad').hidden = true; logEvent('Farmer hung up', 'call'); }
  };

  document.querySelectorAll('#keypad button').forEach((b) => {
    b.onclick = () => { stopSpeaking(); stopListening(); run(dialog.onKeypad(b.dataset.key)); };
  });

  const samples = $('samples');
  SAMPLES.forEach((s) => {
    const b = document.createElement('button');
    b.className = `sample-btn ${s.tag || ''}`;
    b.setAttribute('aria-label', `Sample: ${s.label}`);
    b.innerHTML = `<span>${esc(s.label)}</span><small>${esc(s.text)}</small>`;
    b.onclick = () => speakAsFarmer(s.text, s.asr ?? 0.93, { sample: true });
    samples.appendChild(b);
  });

  $('type-form').onsubmit = (e) => {
    e.preventDefault();
    const v = $('type-input').value.trim();
    if (!v) return;
    $('type-input').value = '';
    speakAsFarmer(v, 0.93, { sample: true });
  };

  $('lang').value = 'hi';
  $('lang').onchange = () => { dialog.lang = $('lang').value; logEvent(`Farmer language set to ${LANG_NAME[dialog.lang]}`); };
  $('noise').onchange = () => {
    const v = $('noise').value;
    setNoise(v);
    logEvent(v === 'none' ? 'Background noise off' : `Background noise: ${v} (plays through speakers; typed lines lose words)`);
  };
  $('speed').onchange = () => startTicking(+$('speed').value);
}

function startTicking(ms) {
  clearInterval(tickTimer);
  tickTimer = setInterval(() => { pump.tick(); render(); }, ms);
}

async function checkCapabilities() {
  $('pill-stt').textContent = voiceSupport.stt ? 'Mic: ready' : 'Mic: needs Chrome/Edge';
  $('pill-stt').className = `pill ${voiceSupport.stt ? 'ok' : 'warn'}`;
  setTimeout(() => {
    const v = pickVoice('hi');
    $('pill-tts').textContent = voiceSupport.tts ? (v ? `Voice: ${v.lang}` : 'Voice: default') : 'Voice: off';
    $('pill-tts').className = `pill ${voiceSupport.tts ? 'ok' : 'warn'}`;
  }, 800);
  // Browsers only allow speech after a click, so test the Hindi voice on the
  // first one. If it can't read Devanagari, Saathi speaks romanized Hindi.
  if (voiceSupport.tts) {
    document.addEventListener('pointerdown', () => {
      warmUpVoice('hi').then((ok) => {
        if (ok === false) {
          const v = pickVoice('hi');
          $('pill-tts').textContent = `Voice: ${v?.lang || 'hi'} (romanized)`;
          $('pill-tts').title = `${v?.name || 'This voice'} can't read Devanagari, so Saathi speaks romanized Hindi/Marathi. The transcript keeps the original script.`;
          logEvent('Hindi voice skips Devanagari: speaking romanized Hindi instead', 'warn');
        }
      });
    }, { once: true, capture: true });
  }
  try {
    const r = await fetch('api/config');
    const j = await r.json();
    llmAvailable = !!j.llm;
    $('pill-llm').textContent = j.llm ? 'Claude: on' : 'Claude: key not set';
    $('pill-llm').title = j.llm ? `Unclear speech goes to ${j.model}` : 'Set ANTHROPIC_API_KEY to let Claude handle speech the on-device parser cannot. Everything else works without it.';
    $('pill-llm').className = `pill ${j.llm ? 'ok' : 'muted'}`;
  } catch {
    $('pill-llm').textContent = 'Claude: off (static)';
    $('pill-llm').className = 'pill muted';
  }
  if (!voiceSupport.stt) banner('This browser has no speech recognition. Open in Chrome or Edge to talk; sample lines and typing work everywhere.');
}

wire();
render();
setCall('idle');
startTicking(1000);
checkCapabilities();
setInterval(render, 1000);
