// Devanagari → Roman letters ("Hinglish"), for speech only.
// Some text-to-speech voices (for example macOS "Lekha" in recent Chrome
// builds) are listed as Hindi but skip Devanagari text and speak nothing.
// They read romanized Hindi fine, so Saathi falls back to this.
// The transcript on screen always keeps the original script.

const VOWELS = {
  'अ': 'a', 'आ': 'aa', 'इ': 'i', 'ई': 'ee', 'उ': 'u', 'ऊ': 'oo', 'ऋ': 'ri',
  'ए': 'e', 'ऐ': 'ai', 'ओ': 'o', 'औ': 'au', 'ऑ': 'o', 'ऍ': 'e',
};
const MATRAS = {
  'ा': 'aa', 'ि': 'i', 'ी': 'ee', 'ु': 'u', 'ू': 'oo', 'ृ': 'ri',
  'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au', 'ॉ': 'o', 'ॅ': 'e',
};
const CONSONANTS = {
  'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'ङ': 'n',
  'च': 'ch', 'छ': 'chh', 'ज': 'j', 'झ': 'jh', 'ञ': 'n',
  'ट': 't', 'ठ': 'th', 'ड': 'd', 'ढ': 'dh', 'ण': 'n',
  'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n',
  'प': 'p', 'फ': 'ph', 'ब': 'b', 'भ': 'bh', 'म': 'm',
  'य': 'y', 'र': 'r', 'ल': 'l', 'ळ': 'l', 'व': 'v',
  'श': 'sh', 'ष': 'sh', 'स': 's', 'ह': 'h',
};
// Consonant + nukta (decomposed form, after NFD).
const NUKTA_FORMS = { 'क': 'q', 'ख': 'kh', 'ग': 'g', 'ज': 'z', 'ड': 'd', 'ढ': 'dh', 'फ': 'f', 'य': 'y' };
const NUKTA = '़';
const VIRAMA = '्';
const ANUSVARA = 'ं';
const CHANDRABINDU = 'ँ';
const VISARGA = 'ः';
const DIGITS = '०१२३४५६७८९';

export const hasDevanagari = (s) => /[ऀ-ॿ]/.test(s);

// One word → syllables [{ c: consonant sound or '', v: vowel sound, inherent, nasal }]
function syllables(word) {
  const out = [];
  const chars = [...word];
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (CONSONANTS[ch]) {
      let c = CONSONANTS[ch];
      if (chars[i + 1] === NUKTA) { c = NUKTA_FORMS[ch] || c; i++; }
      const next = chars[i + 1];
      if (next === VIRAMA) { out.push({ c, v: '', inherent: false }); i++; continue; }
      if (MATRAS[next]) { out.push({ c, v: MATRAS[next], inherent: false }); i++; continue; }
      out.push({ c, v: 'a', inherent: true });
      continue;
    }
    if (VOWELS[ch]) { out.push({ c: '', v: VOWELS[ch], inherent: false }); continue; }
    if (ch === ANUSVARA || ch === CHANDRABINDU) { if (out.length) out[out.length - 1].nasal = true; continue; }
    if (ch === VISARGA) { if (out.length) out[out.length - 1].v += 'h'; continue; }
    if (ch === NUKTA) continue;
    const d = DIGITS.indexOf(ch);
    out.push({ c: '', v: d >= 0 ? String(d) : ch, inherent: false, raw: true });
  }
  return out;
}

function romanizeWord(word) {
  const syl = syllables(word.normalize('NFD'));
  const n = syl.length;
  // Hindi schwa deletion: drop the final inherent "a" of a longer word, and a
  // medial one between two vowel-bearing syllables (बिजली → bijli, not bijali).
  for (let i = 0; i < n; i++) {
    const s = syl[i];
    if (!s.inherent || s.nasal) continue;
    if (i === n - 1 && n > 1) { s.v = ''; continue; }
    const prev = syl[i - 1];
    const next = syl[i + 1];
    const nextIsFinalSchwa = next && i + 1 === n - 1 && next.inherent && !next.nasal;
    if (i > 0 && prev.v && next && next.c && !nextIsFinalSchwa) s.v = '';
  }
  let out = '';
  syl.forEach((s, i) => {
    let part = s.c + s.v;
    if (s.nasal) {
      const nextC = syl[i + 1]?.c || '';
      part += /^[pbm]/.test(nextC) ? 'm' : 'n';
    }
    out += part;
  });
  // Read better with an Indian-English voice: "ghantaa" → "ghanta", "bijlee" → "bijli".
  if (out.length <= 2) return out;   // keep "aa" (आ) as it is
  return out.replace(/aa$/, 'a').replace(/ee$/, 'i').replace(/een$/, 'in');
}

export function romanize(text) {
  return String(text)
    .replace(/[।॥]/g, '.')
    .replace(/[ऀ-ॿ]+/g, (w) => romanizeWord(w));
}
