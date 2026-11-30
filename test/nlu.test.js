import { test } from 'node:test';
import assert from 'node:assert/strict';
import { understand, parseDuration, parseClockTime, detectLanguage } from '../public/js/nlu.js';

const u = (t, lang = 'hi') => understand(t, { lang });

test('Hindi full instruction: start, 90 min, stop when water is low', () => {
  const r = u('हाँ, डेढ़ घंटा चला दे, पानी कम हो तो बंद कर देना');
  assert.equal(r.intent, 'start');
  assert.equal(r.duration_min, 90);
  assert.deepEqual(r.stop_if, ['well_low']);
  assert.equal(r.lang, 'hi');
});

test('romanized Hinglish with a tank condition', () => {
  const r = u('Haan, dedh ghanta chala de, tank full ho toh band kar dena');
  assert.equal(r.intent, 'start');
  assert.equal(r.duration_min, 90);
  assert.deepEqual(r.stop_if, ['tank_full']);
  assert.equal(r.mixed, true);
});

test('Marathi + English: "band kar" inside a condition is not a stop', () => {
  for (const t of ['मोटर ऑन कर, पाणी कमी झालं तर बंद कर', 'motor on kar, pani kami jhala tar band kar']) {
    const r = u(t);
    assert.equal(r.intent, 'start', t);
    assert.deepEqual(r.stop_if, ['well_low'], t);
    assert.equal(r.lang, 'mr', t);
    assert.equal(r.mixed, true, t);
  }
});

test('durations in the words farmers use', () => {
  assert.equal(parseDuration('डेढ़ घंटा'), 90);
  assert.equal(parseDuration('डेढ घंटा'), 90);          // recogniser drops the nukta
  assert.equal(parseDuration('दीड तास'), 90);
  assert.equal(parseDuration('ढाई घंटे'), 150);
  assert.equal(parseDuration('अडीच तास'), 150);
  assert.equal(parseDuration('साढ़े तीन घंटे'), 210);
  assert.equal(parseDuration('sava do ghante'), 135);
  assert.equal(parseDuration('ek ghanta tees minute'), 90);
  assert.equal(parseDuration('90 minute'), 90);
  assert.equal(parseDuration('1.5 hours'), 90);
  assert.equal(parseDuration('half an hour'), 30);
  assert.equal(parseDuration('one and a half hours'), 90);
  assert.equal(parseDuration('४५ मिनट'), 45);
  assert.equal(parseDuration('ghanta bhar chala de'), 60);
  assert.equal(parseDuration('subah paanch baje'), null);
});

test('clock times', () => {
  assert.equal(parseClockTime('सुबह पांच बजे'), '05:00');
  assert.equal(parseClockTime('raat 2 baje'), '02:00');
  assert.equal(parseClockTime('shaam saadhe chhe baje'), '18:30');
  assert.equal(parseClockTime('सकाळी सहा वाजता'), '06:00');
  assert.equal(parseClockTime('at 5:30 am'), '05:30');
  assert.equal(parseClockTime('dedh ghanta'), null);
});

test('correction: "nahi, do ghante"', () => {
  const r = u('नहीं, दो घंटे');
  assert.equal(r.intent, 'correct');
  assert.equal(r.duration_min, 120);
});

test('schedule: "abhi nahi, subah paanch baje chalana"', () => {
  const r = u('अभी नहीं, सुबह पांच बजे चलाना');
  assert.equal(r.intent, 'schedule');
  assert.equal(r.schedule_at, '05:00');
});

test('status questions', () => {
  assert.equal(u('कल रात कितना चला?').status_topic, 'runtime');
  assert.equal(u('paani kitna hai').status_topic, 'water');
  assert.equal(u('चालू आहे का').intent, 'status');
  assert.equal(u('how long did it run last night').lang, 'en');
});

test('last instruction wins on a change of mind', () => {
  const r = u('chala de... nahi ruk ja');
  assert.equal(r.intent, 'stop');
  assert.equal(r.contradiction, true);
  assert.equal(u('band kar... nahi nahi chala de').intent, 'start');
});

test('yes / no, including short Marathi "ho"', () => {
  assert.equal(u('हाँ').intent, 'yes');
  assert.equal(u('ho').intent, 'yes');
  assert.equal(u('होय').intent, 'yes');
  assert.equal(u('नको').intent, 'no');
  assert.equal(u('nahi').intent, 'no');
});

test('same as usual', () => {
  const r = u('रोज की तरह');
  assert.equal(r.intent, 'start');
  assert.equal(r.use_usual, true);
});

test('English', () => {
  const r = u('Start the motor for 45 minutes', 'en');
  assert.equal(r.intent, 'start');
  assert.equal(r.duration_min, 45);
  assert.equal(r.lang, 'en');
});

test('garbage is unknown with low confidence', () => {
  const r = u('ग्रर्र म्म वो उधर');
  assert.equal(r.intent, 'unknown');
  assert.ok(r.confidence < 0.6);
});

test('language detection', () => {
  assert.equal(detectLanguage('पाणी किती आहे').lang, 'mr');
  assert.equal(detectLanguage('पानी कितना है').lang, 'hi');
  assert.equal(detectLanguage('stop the motor').lang, 'en');
  assert.equal(detectLanguage('ਮੋਟਰ ਚਲਾ').lang, 'pa');
});

test('a number and a unit in English does not switch a Hindi farmer to English', () => {
  assert.equal(understand('2 hours', { lang: 'hi' }).lang, 'hi');
  assert.equal(understand('2 hours', { lang: 'hi' }).duration_min, 120);
  assert.equal(understand('okay', { lang: 'mr' }).lang, 'mr');
  assert.equal(understand('Start the motor for 45 minutes', { lang: 'hi' }).lang, 'en');
  assert.equal(understand('how long did it run last night', { lang: 'hi' }).lang, 'en');
});
