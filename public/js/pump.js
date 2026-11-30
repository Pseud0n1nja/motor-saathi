// Simulated pump house: grid supply, 3 phases, voltage, well, tank, motor.
// One tick = one pump minute. The safety cutoffs here stand in for the
// retrofit box: they stop the motor on their own, without the voice layer.

export const LIMITS = { minVoltage: 180, minWell: 15, nominalVoltage: 400 };

export class PumpSim {
  constructor(opts = {}) {
    this.clock = opts.clock ?? (1 * 60 + 40);   // minutes since midnight: 01:40 AM
    this.power = false;
    this.phases = { R: false, Y: false, B: false };
    this.voltage = 0;
    this.well = opts.well ?? 72;               // % of usable well depth
    this.tank = opts.tank ?? 35;               // % of farm tank / pond
    this.running = false;
    this.plan = null;                          // { duration_min, stop_if, ran }
    this.schedule = null;                      // { schedule_at, duration_min, stop_if }
    this.pendingRestart = null;                // plan to resume when supply is healthy
    this.history = opts.history ?? [{ day: 'yesterday', minutes: 130 }];
    this.listeners = [];
  }

  on(fn) { this.listeners.push(fn); }
  emit(type, data = {}) {
    const evt = { type, at: this.clockText(), ...data };
    this.listeners.forEach((fn) => fn(evt));
    return evt;
  }

  clockText() {
    const h = Math.floor(this.clock / 60) % 24;
    const m = this.clock % 60;
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return `${h12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
  }

  supplyHealthy() {
    return this.power && this.phases.R && this.phases.Y && this.phases.B && this.voltage >= LIMITS.minVoltage;
  }

  supplyProblem() {
    if (!this.power) return 'power';
    if (!(this.phases.R && this.phases.Y && this.phases.B)) return 'phase';
    if (this.voltage < LIMITS.minVoltage) return 'voltage';
    return null;
  }

  left() { return this.plan ? Math.max(0, this.plan.duration_min - this.plan.ran) : 0; }

  // ----- operator actions (from the voice agent) -----

  canStart() {
    const problem = this.supplyProblem();
    if (problem) return { ok: false, reason: problem === 'power' ? 'no_power' : 'supply_bad' };
    if (this.well < LIMITS.minWell) return { ok: false, reason: 'dry_well' };
    return { ok: true };
  }

  start(plan) {
    if (this.running) return { ok: false, reason: 'already_on' };
    const check = this.canStart();
    if (!check.ok) return check;
    this.plan = { duration_min: plan.duration_min, stop_if: plan.stop_if || [], ran: plan.ran || 0 };
    this.running = true;
    this.pendingRestart = null;
    this.emit('motor_on', { plan: { ...this.plan } });
    return { ok: true };
  }

  stop(reason = 'user') {
    if (!this.running) return false;
    this.running = false;
    this.logRun();
    this.emit('motor_off', { reason, ran: this.plan.ran });
    return true;
  }

  logRun() {
    if (this.plan && this.plan.ran > 0) this.history.push({ day: 'today', minutes: this.plan.ran });
  }

  setSchedule(s) { this.schedule = { ...s }; this.emit('scheduled', { schedule: { ...s } }); }
  armRestart() { if (this.plan) this.pendingRestart = { ...this.plan }; }

  // ----- world events (from the demo buttons) -----

  powerOn() {
    this.power = true;
    this.phases = { R: true, Y: true, B: true };
    this.voltage = 395 + Math.round(Math.random() * 20);
    this.emit('power_on', { resumed: !!this.pendingRestart });
    this.tryRestart();
  }

  powerOff() {
    const wasRunning = this.running;
    this.power = false;
    this.phases = { R: false, Y: false, B: false };
    this.voltage = 0;
    if (wasRunning) {
      this.running = false;
      this.pendingRestart = { ...this.plan };
      this.logRun();
    }
    this.emit('power_off', { wasRunning });
  }

  dropPhase() {
    if (!this.power) return;
    this.phases.Y = false;
    this.voltage = Math.min(this.voltage, 230);
    this.safetyCheck();
  }

  dipVoltage() {
    if (!this.power) return;
    this.voltage = 165;
    this.safetyCheck();
  }

  restoreSupply() {
    if (!this.power) return this.powerOn();
    this.phases = { R: true, Y: true, B: true };
    this.voltage = 395 + Math.round(Math.random() * 20);
    this.emit('supply_ok', {});
    this.tryRestart();
  }

  lowerWell() {
    this.well = 14;
    this.safetyCheck();
  }

  tryRestart() {
    if (!this.pendingRestart || this.running || !this.supplyHealthy()) return;
    const plan = this.pendingRestart;
    if (this.well < LIMITS.minWell) return;
    this.pendingRestart = null;
    this.running = true;
    this.plan = plan;
    this.emit('auto_restarted', { left: this.left() });
  }

  // Box-level protection: runs every tick and on every supply change.
  safetyCheck() {
    if (!this.running) return;
    const problem = this.supplyProblem();
    if (problem === 'phase' || problem === 'voltage') {
      this.running = false;
      this.logRun();
      this.pendingRestart = null;
      this.emit('fault', { fault: problem, voltage: this.voltage, plan: { ...this.plan } });
      return;
    }
    if (this.well < LIMITS.minWell) {
      this.running = false;
      this.logRun();
      this.emit('well_low_stop', { well: Math.round(this.well) });
    }
  }

  tick() {
    this.clock = (this.clock + 1) % (24 * 60);
    if (this.running) {
      this.plan.ran += 1;
      this.well = Math.max(0, this.well - 0.5);
      this.tank = Math.min(100, this.tank + 1);
      this.safetyCheck();
      if (!this.running) return;
      if (this.plan.stop_if.includes('tank_full') && this.tank >= 100) {
        this.running = false;
        this.logRun();
        this.emit('tank_full_stop', {});
        return;
      }
      if (this.plan.ran >= this.plan.duration_min) {
        this.running = false;
        this.logRun();
        this.emit('finished', { ran: this.plan.ran, well: Math.round(this.well) });
      }
    } else {
      this.well = Math.min(100, this.well + 0.15);   // slow recharge
    }
    if (this.schedule && !this.running) {
      const [H, M] = this.schedule.schedule_at.split(':').map(Number);
      if (this.clock === H * 60 + M) {
        const s = this.schedule;
        this.schedule = null;
        const res = this.start({ duration_min: s.duration_min, stop_if: s.stop_if });
        this.emit(res.ok ? 'scheduled_started' : 'scheduled_failed', { plan: s, reason: res.reason });
      }
    }
  }

  lastNightMinutes() {
    const y = this.history.filter((h) => h.day === 'yesterday');
    return y.reduce((a, h) => a + h.minutes, 0);
  }

  snapshot() {
    return {
      clock: this.clockText(),
      power: this.power,
      phases: { ...this.phases },
      voltage: this.voltage,
      well: Math.round(this.well),
      tank: Math.round(this.tank),
      running: this.running,
      ran: this.plan?.ran ?? 0,
      left: this.left(),
      plan: this.plan ? { ...this.plan } : null,
      schedule: this.schedule ? { ...this.schedule } : null,
      pendingRestart: !!this.pendingRestart,
    };
  }
}
