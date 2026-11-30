# Motor Saathi · मोटर साथी

**Run your farm pump by talking.** Motor Saathi is a voice agent for small farmers in India. When grid power reaches the farm (often at 2 AM), Saathi calls the farmer and asks whether to start the pump. The farmer answers in Hindi, Marathi, English or a mix of them, and never has to walk to the field in the dark.

> "बिजली आ गई है। मोटर चालू करूँ?"
> "हाँ, डेढ़ घंटा चला दे, पानी कम हो तो बंद कर देना।"
> "ठीक है, डेढ़ घंटा चलाएँगे, पानी कम हुआ तो बंद कर देंगे। सही है?"

Theme: **Livelihoods and small business**, Build for Bharat (Wispr Flow × Scaler), Round 2.

---

## Run it

```bash
docker compose up --build
```

Open **http://localhost:3000** in **Chrome or Edge** (their built-in speech recognition handles Hindi, Marathi and English). You don't need a `.env` file or any API key.

Without Docker (Node 20+):

```bash
npm install
npm start
```

Run the tests (38 tests covering the parser, the dialog flow, the server and the romanizer):

```bash
npm test
```

## Try it in 60 seconds

1. Press **⚡ Power arrives**. The phone rings and Saathi asks: *"बिजली आ गई है। मोटर चालू करूँ?"*
2. Tap the green mic and say: **"हाँ, डेढ़ घंटा चला दे, पानी कम हो तो बंद कर देना"**. Saathi reads the plan back to you.
3. Say **"हाँ"**. The motor starts.
4. Press **Phase drops**. The pump box stops the motor straight away, then Saathi calls to explain and offers to restart.
5. Say **"हाँ"**, then press **Supply fixed**. The motor restarts on its own and Saathi tells you how long is left.

No microphone? Every sample button and the text box go through the same pipeline as live speech.

## The voice flow

| Step | Farmer says (examples) | Saathi does |
|---|---|---|
| Power arrives | — | Calls: "बिजली आ गई है। मोटर चालू करूँ?" |
| Instruction | "dedh ghanta chala de, tank full ho toh band kar dena" · "मोटर ऑन कर, पाणी कमी झालं तर बंद कर" | Pulls out the action, duration and stop condition |
| Read-back | — | "ठीक है, डेढ़ घंटा चलाएँगे… सही है?" Nothing starts before a yes. |
| Confirm / correct | "हाँ" · "ho" · "नहीं, दो घंटे" | Starts the motor, or updates the plan and reads it back again |
| Finish | — | Stops at time up, calls with the runtime and the well level |
| Fault | — | Phase loss, voltage below 180 V or well below 15%: stops first, then calls |
| Status | "कल रात कितना चला?" · "paani kitna hai" | One sentence with the numbers |
| Schedule / habit | "अभी नहीं, सुबह पांच बजे चलाना" · "रोज की तरह" | Reads back the time and duration, then runs at that time |

Replies are at most two sentences, spoken aloud in the farmer's own language (Hindi, Marathi or English), with an English gloss on screen.

## When things go wrong

| Situation | What Saathi does |
|---|---|
| Noise / low confidence (< 0.6) | Doesn't act. Asks one targeted question ("कितनी देर चलाऊँ?"), not "please repeat" |
| Second miss | Switches to a yes/no question ("डेढ़ घंटा चलाऊँ? हाँ या नहीं बोलिए।") |
| Third miss | Offers keypad fallback: 1 to start, 2 to stop |
| Silence (8 s) | Asks once more, then ends the call and leaves the motor off |
| Mixed languages | Detects the language on every turn, from script and words. Replies in the language the farmer used last |
| Dialect words | "chalu kar / chala de / suru kar / on kar / लाव" all mean start; "डेढ़ / दीड / ढाई / अडीच / सवा / साढ़े" are all understood |
| Misheard numbers | Duration and time are always read back before starting |
| Change of mind | "chala de… nahi ruk ja": the last instruction wins |
| Interruption | Tapping the mic cuts Saathi off and listens |
| "Stop" heard unclearly | Stops anyway. A stop is always safe; a start never happens on a guess |
| Speech the parser can't read | If `ANTHROPIC_API_KEY` is set, Claude reads the transcript. Without a key the UI shows "Claude: key not set" and everything else works |

## How it's built

```
mic ─► browser speech recognition (hi-IN / mr-IN / en-IN, confidence)
        │
        ▼
public/js/nlu.js      on-device parser: intent, duration, clock time, stop conditions, language
        │             (optional) server.js /api/understand → Claude, only when the parser can't tell
        ▼
public/js/dialog.js   conversation manager: read-back, confirmations, retries, keypad, silence
        │
        ├─► public/js/pump.js     pump-house simulator with box-level safety cutoffs
        └─► public/js/replies.js  Hindi / Marathi / English replies ─► speech synthesis
```

| File | What it does |
|---|---|
| `public/js/nlu.js` | Hindi/Marathi/English parser for Devanagari and romanized text: numbers, fraction words (डेढ़, दीड, ढाई, सवा, साढ़े), clock times, conditions, language detection |
| `public/js/dialog.js` | Conversation state (offer → ask duration → confirm → run; faults, schedule, restart), confidence floor, fallbacks |
| `public/js/pump.js` | Simulated supply, phases, voltage, well, tank, timers and safety cutoffs (1 s = 1 pump minute) |
| `public/js/replies.js` | All spoken lines, with durations said the way farmers say them |
| `public/js/voice.js` | Web Speech recognition and synthesis, phone ring, background-noise generator |
| `public/js/app.js` | Connects the page, the voice I/O and the dialog |
| `server.js` | Serves the app; optional `/api/understand` Claude fallback |
| `test/` | Parser, dialog and server tests (`npm test`) |

## Environment variables

All of them are optional. See `.env.example`.

| Variable | Default | Purpose |
|---|---|---|
| `ANTHROPIC_API_KEY` | not set | Turns on the Claude fallback for speech the parser can't understand |
| `CLAUDE_MODEL` | `claude-opus-5-5` | Model used for the fallback |
| `PORT` | `3000` | Port the server listens on |

## Prototype vs. production

| In this prototype | In the field (roadmap) |
|---|---|
| Browser phone screen | A real phone call on any 2G feature phone (Exotel / Twilio IVR) |
| Browser speech recognition and synthesis | Indian-language STT/TTS (Sarvam / Bhashini) for phone-quality audio |
| Simulated pump house | Retrofit box on the existing starter: ESP32-class MCU, GSM modem, current/voltage/phase sensing, dry-run probe |
| Safety cutoffs in the simulator | The same cutoffs on the box itself, working with no network, cloud or AI |

## Known limits

- Speech recognition uses the browser's built-in engine. It works best in Chrome or Edge and needs an internet connection there.
- Many desktops have no Marathi voice installed, so Saathi reads Marathi replies with a Hindi voice (the script is the same).
- Some Hindi voices skip Devanagari text and say nothing (seen with the macOS "Lekha" voice in recent Chrome). Saathi checks the voice once on your first click; if it fails, it speaks romanized Hindi/Marathi instead and the Voice pill shows "(romanized)". The transcript keeps the original script.
- Punjabi (Gurmukhi) speech is detected, but the replies are in Hindi for now.

## Pitch deck and demo

- Pitch deck: `deck/MotorSaathi_PitchDeck.pdf`
- Demo video script: `deck/demo_video_script.md`

MIT licence (see `LICENSE`).
