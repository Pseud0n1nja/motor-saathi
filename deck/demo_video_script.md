# Motor Saathi – demo video script (target 2:45, hard limit 3:00)

Setup before recording
- App running: `docker compose up`, open http://localhost:3000 in **Google Chrome** (speech recognition needs Chrome). Allow the microphone.
- Browser window full screen, zoom 100–110% so both the Phone panel (left) and Pump panel (right) are visible.
- Background noise selector set to **None**. Pump reset (well level full, power off).
- Speakers on, so Saathi's voice is captured (see recording tips).

| Time | On screen | Do / click | Say (voice-over, or the spoken line to the app) |
|---|---|---|---|
| 0:00–0:15 | App main screen | Nothing, slow pan with the mouse over the two panels | VO: "In India, farm power comes in eight-hour slots, often at night. Farmers walk to the field at 2 AM to start the pump. Motor Saathi lets them do it by talking on a phone call." |
| 0:15–0:25 | Pump panel | Point to phases, voltage, well level, event buttons | VO: "On the right is a simulated pump: three phases, voltage, well level. Time runs fast, one second is one pump minute. On the left is the farmer's phone." |
| 0:25–0:55 | Phone rings, transcript | Click **Power arrives**. Saathi speaks. Hold the mic button and **speak live in Hindi** | Saathi: "Bijli aa gayi hai. Motor chalu karun?" You (live): **"Haan, dedh ghanta chala de, paani kam ho toh band kar dena."** Point at the transcript line: language tag "hi" and confidence score. |
| 0:55–1:10 | Plan card + read-back | Let Saathi read back. Hold mic: **"Haan"** | Saathi: "Theek hai, dedh ghanta chalayenge, paani kam hua toh band kar denge. Sahi hai?" Motor turns on, runtime starts. VO: "It always reads the plan back before starting. Starting needs a yes; stopping never waits." |
| 1:10–1:30 | Fault | Click **Phase drops** | Motor stops instantly, then Saathi calls: "Ek phase chala gaya, isliye motor band kar di taaki jale nahi. Light theek hote hi chalu karun?" VO: "On a phase drop, low voltage or a dry well, it stops first, then calls to explain." Answer (sample button or live): "Haan". |
| 1:30–1:55 | Noise + clarification | Set **Background noise → Tractor**. Click **Power arrives**. Use the noisy sample button, or say something vague like **"chala de"** | Transcript shows low confidence. Saathi asks one targeted question: "Kitni der chalaun?" You: **"Ek ghanta."** VO: "When it isn't sure, it doesn't act. It asks one specific question, never 'please repeat'." |
| 1:55–2:15 | Marathi turn | Set noise back to **None**. Click the Marathi sample button (or speak) | **"Motor chalu kar, paani kami jhala tar band kar."** Saathi replies in Marathi and reads the plan back. Point at the "mr" language tag. VO: "It detects the language on every turn, and answers in the same mix." |
| 2:15–2:35 | Keypad fallback | Trigger misses: click the unclear/garbled sample (or mumble) three times | 2nd miss: Saathi: "Ek ghanta chalaun? Haan ya nahi boliye." 3rd miss: keypad appears, "Chalu ke liye 1, band ke liye 2 dabaiye." Press **1**. VO: "Two misses: yes/no. Three misses: keypad. The farmer is never stuck." |
| 2:35–2:45 | Status + close | Hold mic: **"Kal raat kitna chala?"** (or status sample) | Saathi answers with minutes run. VO: "Next: real phone calls on any 2G phone, Indian-language speech, and a retrofit box under ₹4,000. Motor Saathi gives farmers their nights back." |

If you are short on time, cut the status question (2:35) first, then shorten the pump tour (0:15).

## Recording tips
- **Screen recording:** QuickTime Player → File → New Screen Recording (or Cmd+Shift+5), choose "Record Entire Screen" or the Chrome window. In Options pick your microphone.
- **Capturing Saathi's voice:** macOS screen recording does not capture system audio by default. Easiest: keep speakers on at moderate volume so the mic picks up Saathi's replies along with your voice. Cleaner option: install BlackHole and route system audio + mic through a Multi-Output / Aggregate device.
- Do one dry run first; Chrome asks for mic permission on first use.
- Speak clearly and close to the mic for the live Hindi line, so the live voice interaction lands on the first try.
- Keep it under **3:00** (aim for 2:45). Trim the start and end in QuickTime (Edit → Trim).
- Upload to YouTube as **Unlisted** (or Public). Not Private: the judges must be able to open it. Title: "Motor Saathi – voice-first pump control for farmers (Build for Bharat Round 2)".
- Paste the youtu.be link into the submission form. Make sure the video, deck and app all show the same product and the same lines.
