// Motor Saathi — the conversation manager.
// Takes pump events and farmer utterances, returns a list of actions for the
// UI to perform: ring, say, listen, show keypad, end call. No DOM, no audio,
// so the whole flow is unit-tested in Node.

import { understand } from './nlu.js';
import { reply } from './replies.js';

export const CONFIDENCE_FLOOR = 0.6;

export class Dialog {
  constructor(pump, opts = {}) {
    this.pump = pump;
    this.lang = opts.lang || 'hi';
    this.memory = { usual_min: 90, ...(opts.memory || {}) };
    this.call = 'idle';
    this.pending = null;      // what we are waiting for: offer | ask_duration | confirm_start | confirm_schedule | confirm_restart
    this.lastQuestion = null;
    this.misses = 0;
    this.silences = 0;
    this.turns = [];
    this.out = [];
  }

  // ---------- small helpers ----------

  begin() { this.out = []; return this; }
  done() { const o = this.out; this.out = []; return o; }
  push(a) { this.out.push(a); }
  say(key, params = {}, { question = false } = {}) {
    const r = reply(key, params, this.lang);
    this.push({ type: 'say', reply: r });
    if (question) this.lastQuestion = { key, params };
  }
  ask(key, params = {}) { this.say(key, params, { question: true }); this.push({ type: 'listen' }); }
  openCall() {
    if (this.call !== 'active') { this.call = 'active'; this.push({ type: 'ring' }); }
    this.misses = 0;
    this.silences = 0;
  }
  endCall() {
    this.call = 'idle';
    this.pending = null;
    this.lastQuestion = null;
    this.misses = 0;
    this.silences = 0;
    this.push({ type: 'keypad', show: false });
    this.push({ type: 'end' });
  }
  log(kind, data) { this.push({ type: 'log', kind, data }); }

  // ---------- entry points ----------

  incomingCall() {
    this.begin();
    this.openCall();
    this.pending = null;
    this.ask('greet');
    return this.done();
  }

  onPumpEvent(evt) {
    this.begin();
    const p = this.pump;
    switch (evt.type) {
      case 'power_on':
        if (evt.resumed) break;                      // auto-restart call follows
        if (p.running) break;
        this.openCall();
        this.pending = { type: 'offer', plan: { stop_if: [] } };
        this.ask('power_arrived');
        break;
      case 'fault':
        this.openCall();
        this.pending = { type: 'confirm_restart', fault: evt.fault };
        this.ask(evt.fault === 'phase' ? 'fault_phase' : 'fault_voltage', { voltage: evt.voltage });
        break;
      case 'well_low_stop':
        this.openCall();
        this.say('well_low_stop', { well: evt.well });
        this.endCall();
        break;
      case 'tank_full_stop':
        this.openCall();
        this.say('tank_full_stop');
        this.endCall();
        break;
      case 'finished':
        this.openCall();
        this.say('finished', { ran: evt.ran, well: evt.well });
        this.endCall();
        break;
      case 'power_off':
        if (!evt.wasRunning) break;
        this.openCall();
        this.say('power_cut');
        this.endCall();
        break;
      case 'auto_restarted':
        this.openCall();
        this.say('auto_restarted', { left: evt.left });
        this.endCall();
        break;
      case 'scheduled_started':
        this.openCall();
        this.say('scheduled_started', { duration_min: evt.plan.duration_min });
        this.endCall();
        break;
      case 'scheduled_failed':
        this.openCall();
        this.say(evt.reason, { well: Math.round(p.well), left: p.left() });
        this.endCall();
        break;
      default:
        break;
    }
    return this.done();
  }

  /**
   * @param {object} u { text, asrConfidence (0..1, from the recogniser), override (intent from Claude) }
   */
  onUtterance({ text, asrConfidence = 1, override = null }) {
    this.begin();
    if (this.call !== 'active') this.openCall();
    this.silences = 0;
    const nlu = override || understand(text, { lang: this.lang });
    if (nlu.lang && nlu.lang !== 'pa') this.lang = nlu.lang;    // reply in the farmer's language
    const asr = asrConfidence > 0 ? asrConfidence : 0.85;      // some engines report 0 = unknown
    const confidence = nlu.intent === 'unknown' ? nlu.confidence : Math.min(asr, nlu.confidence);
    const turn = { text, lang: nlu.lang, mixed: nlu.mixed, asr: round(asr), confidence: round(confidence), source: override ? 'claude' : 'on-device', intent: pick(nlu) };
    this.turns.push(turn);
    this.log('turn', turn);

    // Fail-safe: a stop is obeyed even when we're unsure we heard it right.
    if (nlu.intent === 'stop') { this.handleStop(nlu); return this.done(); }

    if (confidence < CONFIDENCE_FLOOR || nlu.intent === 'unknown') { this.miss(); return this.done(); }
    this.misses = 0;
    this.route(nlu);
    return this.done();
  }

  hangUp() {
    this.begin();
    this.endCall();
    return this.done();
  }

  onKeypad(digit) {
    this.begin();
    this.misses = 0;
    this.log('keypad', { digit });
    this.push({ type: 'keypad', show: false });
    if (digit === '2') { this.handleStop({}); return this.done(); }
    if (digit !== '1') { this.ask('keypad'); return this.done(); }
    const pend = this.pending;
    if (pend?.type === 'confirm_restart') { this.pump.armRestart(); this.say('restart_armed'); this.endCall(); return this.done(); }
    if (pend?.type === 'confirm_schedule') { this.pump.setSchedule(pend.plan); this.say('scheduled', pend.plan); this.endCall(); return this.done(); }
    const plan = { stop_if: [], ...(pend?.plan || {}) };
    plan.duration_min = plan.duration_min || this.memory.usual_min || 60;
    this.doStart(plan);
    return this.done();
  }

  onSilence() {
    this.begin();
    if (this.call !== 'active') return this.done();
    this.silences += 1;
    if (!this.pending) { this.say('bye'); this.endCall(); return this.done(); }
    if (this.silences === 1 && this.lastQuestion) {
      this.say('silence');
      this.ask(this.lastQuestion.key, this.lastQuestion.params);
      return this.done();
    }
    this.log('no_answer', { pending: this.pending.type });
    this.say('no_answer');
    this.endCall();
    return this.done();
  }

  // ---------- routing ----------

  miss() {
    this.misses += 1;
    const plan = this.pending?.plan || {};
    if (this.misses >= 3) {
      this.say('keypad', {}, { question: true });
      this.push({ type: 'keypad', show: true });
      this.push({ type: 'listen' });
      return;
    }
    if (this.misses === 2) { this.ask('yesno', plan); return; }
    const t = this.pending?.type;
    if (t === 'ask_duration') this.ask('clarify_duration');
    else if (t === 'confirm_start') this.ask('yesno', plan);
    else this.ask('clarify_action');
  }

  route(nlu) {
    const pend = this.pending;
    switch (nlu.intent) {
      case 'status': return this.handleStatus(nlu);
      case 'schedule': return this.handleSchedule(nlu);
      case 'start':
      case 'set_duration':
        return this.planStart(nlu);
      case 'correct':
        return this.planStart(nlu);
      case 'set_condition': {
        if (this.pump.running) {
          const s = this.pump.plan.stop_if;
          nlu.stop_if.forEach((c) => { if (!s.includes(c)) s.push(c); });
          this.say('condition_added');
          return this.listenIfPending();
        }
        if (pend?.plan) return this.planStart(nlu);
        this.say('condition_added');
        return this.listenIfPending();
      }
      case 'yes': {
        if (nlu.duration_min) return this.planStart(nlu);
        if (!pend) { this.ask('clarify_action'); return undefined; }
        if (pend.type === 'confirm_start') return this.doStart(pend.plan);
        if (pend.type === 'confirm_schedule') { this.pump.setSchedule(pend.plan); this.say('scheduled', pend.plan); return this.endCall(); }
        if (pend.type === 'confirm_restart') { this.pump.armRestart(); this.say('restart_armed'); return this.endCall(); }
        // offer / ask_duration: we still need a duration
        this.pending = { type: 'ask_duration', plan: pend.plan || { stop_if: [] } };
        return this.ask('ask_duration');
      }
      case 'no': {
        if (pend?.plan && nlu.duration_min) return this.planStart(nlu);
        this.say('cancelled');
        return this.endCall();
      }
      default:
        return this.miss();
    }
  }

  listenIfPending() {
    // keep the line open: the farmer may add something or ask a question
    this.push({ type: 'listen' });
  }

  planStart(nlu) {
    const p = this.pump;
    if (p.running) { this.say('already_on', { left: p.left() }); return this.listenIfPending(); }
    const base = this.pending?.plan || { stop_if: [] };
    const plan = {
      duration_min: nlu.duration_min ?? (nlu.use_usual ? this.memory.usual_min : null) ?? base.duration_min ?? null,
      stop_if: [...new Set([...(base.stop_if || []), ...(nlu.stop_if || [])])],
    };
    const check = p.canStart();
    if (!check.ok) {
      this.say(check.reason, { well: Math.round(p.well) });
      return this.endCall();
    }
    if (!plan.duration_min) {
      this.pending = { type: 'ask_duration', plan };
      return this.ask('ask_duration');
    }
    this.pending = { type: 'confirm_start', plan };
    return this.ask('readback', plan);
  }

  doStart(plan) {
    if (this.pump.running) { this.say('already_on', { left: this.pump.left() }); return this.endCall(); }
    const res = this.pump.start(plan);
    if (!res.ok) { this.say(res.reason, { well: Math.round(this.pump.well) }); return this.endCall(); }
    this.memory.usual_min = plan.duration_min;
    this.say('started');
    return this.endCall();
  }

  handleStop() {
    const p = this.pump;
    if (p.running) { p.stop('voice'); this.say('stopped'); }
    else if (p.schedule) { p.schedule = null; this.say('cancelled'); }
    else if (this.pending) this.say('cancelled');
    else this.say('already_off');
    this.endCall();
  }

  handleStatus(nlu) {
    const p = this.pump;
    const snap = p.snapshot();
    if (nlu.status_topic === 'runtime') this.say('status_runtime', { min: p.lastNightMinutes() });
    else if (nlu.status_topic === 'water') this.say('status_water', { well: snap.well });
    else if (nlu.status_topic === 'tank') this.say('status_tank', { tank: snap.tank });
    else if (snap.running) this.say('status_running', { left: snap.left });
    else this.say('status_off', { power: snap.power });
    if (this.pending && this.lastQuestion) this.ask(this.lastQuestion.key, this.lastQuestion.params);
    else this.push({ type: 'listen' });
  }

  handleSchedule(nlu) {
    const plan = {
      schedule_at: nlu.schedule_at,
      duration_min: nlu.duration_min ?? this.pending?.plan?.duration_min ?? this.memory.usual_min ?? 60,
      stop_if: [...new Set([...(this.pending?.plan?.stop_if || []), ...(nlu.stop_if || [])])],
    };
    this.pending = { type: 'confirm_schedule', plan };
    this.ask('schedule_readback', plan);
  }
}

function round(x) { return Math.round(x * 100) / 100; }
function pick(n) {
  return {
    intent: n.intent,
    duration_min: n.duration_min ?? null,
    stop_if: n.stop_if || [],
    notify_if: n.notify_if || [],
    schedule_at: n.schedule_at ?? null,
    status_topic: n.status_topic ?? null,
    contradiction: !!n.contradiction,
    confidence: n.confidence,
  };
}
