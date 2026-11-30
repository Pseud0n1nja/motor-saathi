import { test } from 'node:test';
import assert from 'node:assert/strict';
import { romanize, hasDevanagari } from '../public/js/translit.js';

test('romanizes Saathi lines so a voice that skips Devanagari can read them', () => {
  assert.equal(romanize('बिजली आ गई है। मोटर चालू करूँ?'), 'bijli aa gai hai. motar chaaloo karoon?');
  assert.equal(romanize('डेढ़ घंटा'), 'dedh ghanta');
  assert.equal(romanize('ठीक से सुनाई नहीं दिया।'), 'theek se sunaai nahin diya.');
  assert.equal(romanize('बरोबर?'), 'barobar?');
  assert.equal(romanize('फ़ोन करेंगे'), 'fon karenge');
});

test('leaves digits, Latin text and punctuation alone', () => {
  assert.equal(romanize('कल रात मोटर 2 घंटे 10 मिनट चली।'), 'kal raat motar 2 ghante 10 minat chali.');
  assert.equal(romanize('Motor is on.'), 'Motor is on.');
  assert.equal(hasDevanagari('Motor is on.'), false);
  assert.equal(hasDevanagari('मोटर'), true);
});
