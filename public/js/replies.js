// Everything Motor Saathi says, in Hindi, Marathi and English.
// Replies are short (two sentences at most) and use the words farmers use
// for time ("डेढ़ घंटा", "दीड तास") rather than "90 minutes".

const HI_DUR = { 30: 'आधा घंटा', 45: 'पौना घंटा', 60: 'एक घंटा', 75: 'सवा घंटा', 90: 'डेढ़ घंटा', 120: 'दो घंटे', 150: 'ढाई घंटे', 180: 'तीन घंटे', 210: 'साढ़े तीन घंटे', 240: 'चार घंटे' };
const MR_DUR = { 30: 'अर्धा तास', 45: 'पाऊण तास', 60: 'एक तास', 75: 'सव्वा तास', 90: 'दीड तास', 120: 'दोन तास', 150: 'अडीच तास', 180: 'तीन तास', 210: 'साडेतीन तास', 240: 'चार तास' };

export function sayDuration(min, lang) {
  const m = Math.max(0, Math.round(min || 0));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (lang === 'mr') {
    if (MR_DUR[m]) return MR_DUR[m];
    if (!h) return `${r} मिनिटं`;
    return r ? `${h} तास ${r} मिनिटं` : `${h} तास`;
  }
  if (lang === 'en') {
    if (m === 90) return 'an hour and a half';
    if (m === 30) return 'half an hour';
    const hp = h ? `${h} hour${h > 1 ? 's' : ''}` : '';
    const rp = r ? `${r} minute${r > 1 ? 's' : ''}` : '';
    return [hp, rp].filter(Boolean).join(' ') || '0 minutes';
  }
  if (HI_DUR[m]) return HI_DUR[m];
  if (!h) return `${r} मिनट`;
  const hp = h === 1 ? 'एक घंटा' : `${h} घंटे`;
  return r ? `${hp} ${r} मिनट` : hp;
}

export function sayTime(hhmm, lang) {
  if (!hhmm) return '';
  const [H, M] = hhmm.split(':').map(Number);
  const h12 = H % 12 === 0 ? 12 : H % 12;
  const clock = M ? `${h12}:${String(M).padStart(2, '0')}` : `${h12}`;
  if (lang === 'en') return `${clock} ${H < 12 ? 'AM' : 'PM'}`;
  const slot = H < 4 ? 3 : H < 12 ? 0 : H < 16 ? 1 : H < 19 ? 2 : 3;
  if (lang === 'mr') return `${['सकाळी', 'दुपारी', 'संध्याकाळी', 'रात्री'][slot]} ${clock} वाजता`;
  return `${['सुबह', 'दोपहर', 'शाम', 'रात'][slot]} ${clock} बजे`;
}

function condHi(plan) {
  if (plan.stop_if?.includes('tank_full')) return ', टंकी भरते ही बंद कर देंगे';
  if (plan.stop_if?.includes('well_low')) return ', पानी कम हुआ तो बंद कर देंगे';
  return '';
}
function condMr(plan) {
  if (plan.stop_if?.includes('tank_full')) return ', टाकी भरली की बंद करू';
  if (plan.stop_if?.includes('well_low')) return ', पाणी कमी झालं तर बंद करू';
  return '';
}
function condEn(plan) {
  if (plan.stop_if?.includes('tank_full')) return ', and stop when the tank is full';
  if (plan.stop_if?.includes('well_low')) return ', and stop if the well runs low';
  return '';
}

const T = {
  greet: {
    hi: () => 'नमस्ते, मोटर साथी बोल रहा हूँ। बोलिए।',
    mr: () => 'नमस्कार, मोटर साथी बोलतोय. बोला.',
    en: () => 'Hello, this is Motor Saathi. Go ahead.',
  },
  power_arrived: {
    hi: () => 'बिजली आ गई है। मोटर चालू करूँ?',
    mr: () => 'लाईट आली आहे. मोटर चालू करू का?',
    en: () => 'Power is back. Shall I start the motor?',
  },
  ask_duration: {
    hi: () => 'कितनी देर चलाऊँ?',
    mr: () => 'किती वेळ चालवू?',
    en: () => 'How long should I run it?',
  },
  readback: {
    hi: (p) => `ठीक है, ${sayDuration(p.duration_min, 'hi')} चलाएँगे${condHi(p)}। सही है?`,
    mr: (p) => `ठीक आहे, ${sayDuration(p.duration_min, 'mr')} चालवू${condMr(p)}. बरोबर?`,
    en: (p) => `Okay, I'll run it for ${sayDuration(p.duration_min, 'en')}${condEn(p)}. Is that right?`,
  },
  started: {
    hi: () => 'मोटर चालू हो गई। कुछ हुआ तो फ़ोन करेंगे।',
    mr: () => 'मोटर चालू झाली. काही झालं तर फोन करू.',
    en: () => "The motor is on. I'll call you if anything happens.",
  },
  cancelled: {
    hi: () => 'ठीक है, मोटर बंद ही रहेगी।',
    mr: () => 'ठीक आहे, मोटर बंदच राहील.',
    en: () => 'Okay, the motor stays off.',
  },
  stopped: {
    hi: () => 'मोटर बंद कर दी।',
    mr: () => 'मोटर बंद केली.',
    en: () => 'I have stopped the motor.',
  },
  already_off: {
    hi: () => 'मोटर पहले से बंद है।',
    mr: () => 'मोटर आधीच बंद आहे.',
    en: () => 'The motor is already off.',
  },
  already_on: {
    hi: (p) => `मोटर पहले से चल रही है, ${sayDuration(p.left, 'hi')} बाकी है।`,
    mr: (p) => `मोटर आधीच चालू आहे, ${sayDuration(p.left, 'mr')} बाकी आहे.`,
    en: (p) => `The motor is already running, ${sayDuration(p.left, 'en')} left.`,
  },
  finished: {
    hi: (p) => `${sayDuration(p.ran, 'hi')} हो गया, मोटर बंद कर दी। कुएँ में ${p.well} प्रतिशत पानी है।`,
    mr: (p) => `${sayDuration(p.ran, 'mr')} झाले, मोटर बंद केली. विहिरीत ${p.well} टक्के पाणी आहे.`,
    en: (p) => `It ran for ${sayDuration(p.ran, 'en')} and is now off. The well is ${p.well} percent full.`,
  },
  well_low_stop: {
    hi: (p) => `कुएँ में पानी ${p.well} प्रतिशत रह गया, इसलिए मोटर बंद कर दी ताकि सूखी न चले।`,
    mr: (p) => `विहिरीत पाणी ${p.well} टक्के राहिलं, म्हणून मोटर बंद केली म्हणजे कोरडी चालणार नाही.`,
    en: (p) => `The well dropped to ${p.well} percent, so I stopped the motor before it ran dry.`,
  },
  tank_full_stop: {
    hi: () => 'टंकी भर गई, मोटर बंद कर दी।',
    mr: () => 'टाकी भरली, मोटर बंद केली.',
    en: () => 'The tank is full, so I stopped the motor.',
  },
  fault_phase: {
    hi: () => 'एक फेज़ चला गया, इसलिए मोटर बंद कर दी ताकि जले नहीं। लाइट ठीक होते ही चालू करूँ?',
    mr: () => 'एक फेज गेला, म्हणून मोटर बंद केली म्हणजे जळणार नाही. लाईट नीट झाली की चालू करू का?',
    en: () => "One phase dropped, so I stopped the motor before it could burn. Shall I restart it when the supply is back?",
  },
  fault_voltage: {
    hi: (p) => `वोल्टेज ${p.voltage} पर गिर गया, इसलिए मोटर बंद कर दी। ठीक होते ही चालू करूँ?`,
    mr: (p) => `व्होल्टेज ${p.voltage} वर आलं, म्हणून मोटर बंद केली. नीट झालं की चालू करू का?`,
    en: (p) => `Voltage fell to ${p.voltage}, so I stopped the motor. Shall I restart it when it recovers?`,
  },
  power_cut: {
    hi: () => 'लाइट चली गई, मोटर बंद है। लाइट आते ही फ़ोन करेंगे।',
    mr: () => 'लाईट गेली, मोटर बंद आहे. लाईट आली की फोन करू.',
    en: () => "The power went off, so the motor is off. I'll call you when it's back.",
  },
  restart_armed: {
    hi: () => 'ठीक है, लाइट ठीक होते ही अपने-आप चालू कर देंगे।',
    mr: () => 'ठीक आहे, लाईट नीट झाली की आपोआप चालू करू.',
    en: () => "Okay, I'll restart it on my own once the supply is fine.",
  },
  auto_restarted: {
    hi: (p) => `लाइट ठीक हो गई, मोटर फिर से चालू कर दी। ${sayDuration(p.left, 'hi')} बाकी है।`,
    mr: (p) => `लाईट नीट झाली, मोटर परत चालू केली. ${sayDuration(p.left, 'mr')} बाकी आहे.`,
    en: (p) => `The supply is back, so I restarted the motor. ${sayDuration(p.left, 'en')} to go.`,
  },
  no_power: {
    hi: () => 'अभी लाइट नहीं है। लाइट आते ही फ़ोन करेंगे।',
    mr: () => 'आत्ता लाईट नाही. लाईट आली की फोन करू.',
    en: () => "There's no power right now. I'll call you as soon as it comes.",
  },
  supply_bad: {
    hi: () => 'अभी सप्लाई ठीक नहीं है, इसलिए मोटर नहीं चलाएँगे। ठीक होते ही बताएँगे।',
    mr: () => 'आत्ता सप्लाय नीट नाही, म्हणून मोटर चालवणार नाही. नीट झाली की सांगू.',
    en: () => "The supply isn't healthy right now, so I won't start the motor. I'll tell you when it is.",
  },
  dry_well: {
    hi: (p) => `कुएँ में सिर्फ़ ${p.well} प्रतिशत पानी है, अभी चलाने से मोटर सूखी चलेगी। थोड़ा पानी भरने दीजिए।`,
    mr: (p) => `विहिरीत फक्त ${p.well} टक्के पाणी आहे, आत्ता चालवली तर मोटर कोरडी चालेल. थोडं पाणी भरू द्या.`,
    en: (p) => `The well is only ${p.well} percent full, so the motor would run dry. Let it recharge first.`,
  },
  status_runtime: {
    hi: (p) => `कल रात मोटर ${sayDuration(p.min, 'hi')} चली।`,
    mr: (p) => `काल रात्री मोटर ${sayDuration(p.min, 'mr')} चालली.`,
    en: (p) => `Last night the motor ran for ${sayDuration(p.min, 'en')}.`,
  },
  status_water: {
    hi: (p) => `कुएँ में ${p.well} प्रतिशत पानी है।`,
    mr: (p) => `विहिरीत ${p.well} टक्के पाणी आहे.`,
    en: (p) => `The well is ${p.well} percent full.`,
  },
  status_tank: {
    hi: (p) => `टंकी ${p.tank} प्रतिशत भरी है।`,
    mr: (p) => `टाकी ${p.tank} टक्के भरली आहे.`,
    en: (p) => `The tank is ${p.tank} percent full.`,
  },
  status_running: {
    hi: (p) => `मोटर चल रही है, ${sayDuration(p.left, 'hi')} बाकी है।`,
    mr: (p) => `मोटर चालू आहे, ${sayDuration(p.left, 'mr')} बाकी आहे.`,
    en: (p) => `The motor is running, ${sayDuration(p.left, 'en')} left.`,
  },
  status_off: {
    hi: (p) => (p.power ? 'मोटर अभी बंद है, लाइट है।' : 'मोटर अभी बंद है, लाइट नहीं है।'),
    mr: (p) => (p.power ? 'मोटर आत्ता बंद आहे, लाईट आहे.' : 'मोटर आत्ता बंद आहे, लाईट नाही.'),
    en: (p) => (p.power ? 'The motor is off and there is power.' : 'The motor is off and there is no power.'),
  },
  schedule_readback: {
    hi: (p) => `${sayTime(p.schedule_at, 'hi')} ${sayDuration(p.duration_min, 'hi')} चलाएँगे। सही है?`,
    mr: (p) => `${sayTime(p.schedule_at, 'mr')} ${sayDuration(p.duration_min, 'mr')} चालवू. बरोबर?`,
    en: (p) => `I'll run it at ${sayTime(p.schedule_at, 'en')} for ${sayDuration(p.duration_min, 'en')}. Is that right?`,
  },
  scheduled: {
    hi: (p) => `ठीक है, ${sayTime(p.schedule_at, 'hi')} चालू कर देंगे।`,
    mr: (p) => `ठीक आहे, ${sayTime(p.schedule_at, 'mr')} चालू करू.`,
    en: (p) => `Done. I'll start it at ${sayTime(p.schedule_at, 'en')}.`,
  },
  scheduled_started: {
    hi: (p) => `तय समय पर मोटर चालू कर दी, ${sayDuration(p.duration_min, 'hi')} चलेगी।`,
    mr: (p) => `ठरलेल्या वेळी मोटर चालू केली, ${sayDuration(p.duration_min, 'mr')} चालेल.`,
    en: (p) => `As planned, I started the motor for ${sayDuration(p.duration_min, 'en')}.`,
  },
  condition_added: {
    hi: () => 'ठीक है, ध्यान रखेंगे।',
    mr: () => 'ठीक आहे, लक्ष ठेवू.',
    en: () => "Okay, I'll keep an eye on that.",
  },
  clarify_action: {
    hi: () => 'ठीक से सुनाई नहीं दिया। मोटर चालू करनी है या बंद?',
    mr: () => 'नीट ऐकू आलं नाही. मोटर चालू करायची की बंद?',
    en: () => "I didn't catch that. Should the motor be on or off?",
  },
  clarify_duration: {
    hi: () => 'ठीक से सुनाई नहीं दिया। कितनी देर चलाऊँ?',
    mr: () => 'नीट ऐकू आलं नाही. किती वेळ चालवू?',
    en: () => "I didn't catch that. How long should I run it?",
  },
  yesno: {
    hi: (p) => (p.duration_min ? `${sayDuration(p.duration_min, 'hi')} चलाऊँ? हाँ या नहीं बोलिए।` : 'मोटर चालू करूँ? हाँ या नहीं बोलिए।'),
    mr: (p) => (p.duration_min ? `${sayDuration(p.duration_min, 'mr')} चालवू का? हो किंवा नाही सांगा.` : 'मोटर चालू करू का? हो किंवा नाही सांगा.'),
    en: (p) => (p.duration_min ? `Run it for ${sayDuration(p.duration_min, 'en')}? Please say yes or no.` : 'Shall I start the motor? Please say yes or no.'),
  },
  keypad: {
    hi: () => 'चालू के लिए 1, बंद के लिए 2 दबाइए।',
    mr: () => 'चालू करायला 1, बंद करायला 2 दाबा.',
    en: () => 'Press 1 to start, or 2 to stop.',
  },
  silence: {
    hi: () => 'आप सुन रहे हैं? फिर से बोलिए।',
    mr: () => 'ऐकताय ना? परत सांगा.',
    en: () => 'Are you there? Please say that again.',
  },
  no_answer: {
    hi: () => 'जवाब नहीं मिला, मोटर बंद ही रखेंगे। बाद में फ़ोन कीजिए।',
    mr: () => 'उत्तर मिळालं नाही, मोटर बंदच ठेवू. नंतर फोन करा.',
    en: () => "No answer, so I'll keep the motor off. Call me any time.",
  },
  bye: {
    hi: () => 'ठीक है, नमस्ते।',
    mr: () => 'ठीक आहे, नमस्कार.',
    en: () => 'Okay, goodbye.',
  },
};

export const REPLY_KEYS = Object.keys(T);

/** Build a reply in the farmer's language plus an English gloss for the screen. */
export function reply(key, params = {}, lang = 'hi') {
  const entry = T[key];
  if (!entry) throw new Error(`unknown reply ${key}`);
  const l = entry[lang] ? lang : 'hi';   // Punjabi falls back to Hindi for now
  return { key, lang: l, text: entry[l](params), gloss: l === 'en' ? null : entry.en(params) };
}
