import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PumpSim } from '../public/js/pump.js';
import { Dialog } from '../public/js/dialog.js';

function setup(opts = {}) {
  const pump = new PumpSim(opts.pump);
  const dialog = new Dialog(pump, { lang: 'hi', ...opts.dialog });
  const events = [];
  pump.on((e) => { events.push(e); dialog.lastEventActions = dialog.onPumpEvent(e); });
  return { pump, dialog, events };
}
const said = (actions) => actions.filter((a) => a.type === 'say').map((a) => a.reply.key);
const has = (actions, type) => actions.some((a) => a.type === type);

test('happy path: power arrives -> instruction -> read-back -> yes -> running -> finished call', () => {
  const { pump, dialog } = setup();
  pump.powerOn();
  let a = dialog.lastEventActions;
  assert.ok(has(a, 'ring'));
  assert.deepEqual(said(a), ['power_arrived']);
  assert.ok(has(a, 'listen'));

  a = dialog.onUtterance({ text: 'हाँ, डेढ़ घंटा चला दे, पानी कम हो तो बंद कर देना', asrConfidence: 0.9 });
  assert.deepEqual(said(a), ['readback']);
  assert.match(a.find((x) => x.type === 'say').reply.text, /डेढ़ घंटा/);
  assert.equal(pump.running, false, 'never starts before confirmation');

  a = dialog.onUtterance({ text: 'हाँ', asrConfidence: 0.9 });
  assert.deepEqual(said(a), ['started']);
  assert.ok(has(a, 'end'));
  assert.equal(pump.running, true);
  assert.deepEqual(pump.plan.stop_if, ['well_low']);

  for (let i = 0; i < 90; i++) pump.tick();
  assert.equal(pump.running, false);
  assert.deepEqual(said(dialog.lastEventActions), ['finished']);
});

test('correction during read-back updates the plan', () => {
  const { pump, dialog } = setup();
  pump.powerOn();
  dialog.onUtterance({ text: 'dedh ghanta chala de' });
  const a = dialog.onUtterance({ text: 'नहीं, दो घंटे' });
  assert.deepEqual(said(a), ['readback']);
  assert.equal(dialog.pending.plan.duration_min, 120);
  dialog.onUtterance({ text: 'हाँ' });
  assert.equal(pump.plan.duration_min, 120);
});

test('yes without a duration asks how long', () => {
  const { pump, dialog } = setup();
  pump.powerOn();
  let a = dialog.onUtterance({ text: 'हाँ' });
  assert.deepEqual(said(a), ['ask_duration']);
  a = dialog.onUtterance({ text: 'ek ghanta' });
  assert.deepEqual(said(a), ['readback']);
});

test('phase drop: box stops motor first, then Saathi calls and offers restart', () => {
  const { pump, dialog } = setup();
  pump.powerOn();
  dialog.onUtterance({ text: 'do ghante chala de' });
  dialog.onUtterance({ text: 'haan' });
  for (let i = 0; i < 10; i++) pump.tick();
  pump.dropPhase();
  assert.equal(pump.running, false, 'stopped by the box, not the voice layer');
  assert.deepEqual(said(dialog.lastEventActions), ['fault_phase']);
  const a = dialog.onUtterance({ text: 'हाँ' });
  assert.deepEqual(said(a), ['restart_armed']);
  pump.restoreSupply();
  assert.equal(pump.running, true);
  assert.deepEqual(said(dialog.lastEventActions), ['auto_restarted']);
  assert.equal(pump.left(), 110);
});

test('low voltage stops the motor', () => {
  const { pump, dialog } = setup();
  pump.powerOn();
  dialog.onUtterance({ text: 'ek ghanta chala de' });
  dialog.onUtterance({ text: 'haan' });
  pump.dipVoltage();
  assert.equal(pump.running, false);
  assert.deepEqual(said(dialog.lastEventActions), ['fault_voltage']);
});

test('dry-run cutoff when the well drops', () => {
  const { pump, dialog } = setup();
  pump.powerOn();
  dialog.onUtterance({ text: 'ek ghanta chala de' });
  dialog.onUtterance({ text: 'haan' });
  pump.lowerWell();
  assert.equal(pump.running, false);
  assert.deepEqual(said(dialog.lastEventActions), ['well_low_stop']);
});

test('refuses to start on a dry well', () => {
  const { pump, dialog } = setup({ pump: { well: 10 } });
  pump.powerOn();
  const a = dialog.onUtterance({ text: 'ek ghanta chala de' });
  assert.deepEqual(said(a), ['dry_well']);
  assert.equal(pump.running, false);
});

test('low confidence: targeted question, then yes/no, then keypad', () => {
  const { pump, dialog } = setup();
  pump.powerOn();
  dialog.onUtterance({ text: 'हाँ' });                                   // now waiting for a duration
  let a = dialog.onUtterance({ text: 'हाँ … घंटा …', asrConfidence: 0.42 });
  assert.deepEqual(said(a), ['clarify_duration']);
  a = dialog.onUtterance({ text: 'ग्रर्र म्म', asrConfidence: 0.5 });
  assert.deepEqual(said(a), ['yesno']);
  a = dialog.onUtterance({ text: 'म्म', asrConfidence: 0.3 });
  assert.deepEqual(said(a), ['keypad']);
  assert.ok(a.some((x) => x.type === 'keypad' && x.show));
  a = dialog.onKeypad('1');
  assert.equal(pump.running, true);
  assert.equal(pump.plan.duration_min, 90, 'uses the usual duration');
});

test('a stop is obeyed even when confidence is low', () => {
  const { pump, dialog } = setup();
  pump.powerOn();
  dialog.onUtterance({ text: 'ek ghanta chala de' });
  dialog.onUtterance({ text: 'haan' });
  const a = dialog.onUtterance({ text: 'band karo', asrConfidence: 0.4 });
  assert.deepEqual(said(a), ['stopped']);
  assert.equal(pump.running, false);
});

test('silence: re-ask once, then end the call and leave the motor off', () => {
  const { pump, dialog } = setup();
  pump.powerOn();
  let a = dialog.onSilence();
  assert.deepEqual(said(a), ['silence', 'power_arrived']);
  a = dialog.onSilence();
  assert.deepEqual(said(a), ['no_answer']);
  assert.ok(has(a, 'end'));
  assert.equal(pump.running, false);
});

test('replies follow the farmer\'s language', () => {
  const { pump, dialog } = setup();
  pump.powerOn();
  const a = dialog.onUtterance({ text: 'मोटर ऑन कर, पाणी कमी झालं तर बंद कर' });
  const r = a.find((x) => x.type === 'say').reply;
  assert.equal(r.lang, 'mr');
  assert.equal(r.key, 'ask_duration');
  const b = dialog.onUtterance({ text: 'दीड तास' });
  const r2 = b.find((x) => x.type === 'say').reply;
  assert.match(r2.text, /दीड तास/);
  assert.match(r2.text, /पाणी कमी/);
});

test('change of mind: last instruction wins', () => {
  const { pump, dialog } = setup();
  pump.powerOn();
  const a = dialog.onUtterance({ text: 'chala de... nahi ruk ja' });
  assert.equal(pump.running, false);
  assert.deepEqual(said(a), ['cancelled']);
});

test('schedule for 5 AM fires at 5 AM', () => {
  const { pump, dialog } = setup();
  pump.powerOn();
  let a = dialog.onUtterance({ text: 'अभी नहीं, सुबह पांच बजे चलाना' });
  assert.deepEqual(said(a), ['schedule_readback']);
  a = dialog.onUtterance({ text: 'हाँ' });
  assert.deepEqual(said(a), ['scheduled']);
  assert.equal(pump.running, false);
  while (pump.clockText() !== '5:00 AM') pump.tick();
  assert.equal(pump.running, true);
  assert.deepEqual(said(dialog.lastEventActions), ['scheduled_started']);
});

test('status: last night and water level', () => {
  const { dialog } = setup();
  dialog.incomingCall();
  let a = dialog.onUtterance({ text: 'कल रात कितना चला?' });
  assert.match(a.find((x) => x.type === 'say').reply.text, /2 घंटे 10 मिनट/);
  a = dialog.onUtterance({ text: 'paani kitna hai' });
  assert.match(a.find((x) => x.type === 'say').reply.text, /72 प्रतिशत/);
});

test('"roz ki tarah" uses the remembered duration', () => {
  const { pump, dialog } = setup({ dialog: { memory: { usual_min: 75 } } });
  pump.powerOn();
  const a = dialog.onUtterance({ text: 'रोज की तरह' });
  assert.match(a.find((x) => x.type === 'say').reply.text, /सवा घंटा/);
});

test('power cut while running, then power returns: auto-restart', () => {
  const { pump, dialog } = setup();
  pump.powerOn();
  dialog.onUtterance({ text: 'ek ghanta chala de' });
  dialog.onUtterance({ text: 'haan' });
  for (let i = 0; i < 20; i++) pump.tick();
  pump.powerOff();
  assert.deepEqual(said(dialog.lastEventActions), ['power_cut']);
  pump.powerOn();
  assert.equal(pump.running, true);
  assert.deepEqual(said(dialog.lastEventActions), ['auto_restarted']);
  assert.equal(pump.left(), 40);
});

test('no power: does not start, says so', () => {
  const { pump, dialog } = setup();
  dialog.incomingCall();
  const a = dialog.onUtterance({ text: 'motor chala de ek ghanta' });
  assert.deepEqual(said(a), ['no_power']);
  assert.equal(pump.running, false);
});

test('keypad 1 while already running does not restart the plan', () => {
  const { pump, dialog } = setup();
  pump.powerOn();
  dialog.onUtterance({ text: 'ek ghanta chala de' });
  dialog.onUtterance({ text: 'haan' });
  for (let i = 0; i < 10; i++) pump.tick();
  dialog.incomingCall();
  const a = dialog.onKeypad('1');
  assert.deepEqual(said(a), ['already_on']);
  assert.equal(pump.plan.ran, 10);
});
