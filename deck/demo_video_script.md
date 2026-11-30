# Motor Saathi: demo video script (aim for 2:45, hard limit 3:00)

Every click and line below was checked against the app. Saathi's replies appear word for word in the transcript.

## Before you record
- Start the app (`docker compose up`, or use the live link) and open it in **Google Chrome**. Allow the microphone when Chrome asks.
- Refresh the page so it starts clean: power OFF, clock 1:40 AM, no call.
- **Untick Hands-free** so the mic doesn't pick up your voice-over. For each live line, tap the green mic, speak, and pause; it stops listening on its own. Leave **Mute Saathi's voice** unticked.
- Background noise: **None**. Speed: **1 s = 1 pump min**.
- Speakers on at a medium volume so the recording picks up Saathi's voice (see recording tips).
- Do one full dry run first.

## Shot list

| Time | Click / do | Say, or what you'll hear |
|---|---|---|
| **0:00–0:15** | Slowly move the mouse over the phone (left) and the pump panel (right). | **Voice-over:** "Farm power in India comes in eight-hour slots, often at 2 AM, and farmers walk to the field in the dark to start the pump. Motor Saathi lets them do it by talking on a phone call." |
| **0:15–0:25** | Point at the phases, voltage, well bar and event buttons. | **Voice-over:** "On the right is a simulated pump house. One second is one pump minute. On the left is the farmer's phone." |
| **0:25–0:40** | Click **⚡ Power arrives**. The phone rings. | **Saathi:** "बिजली आ गई है। मोटर चालू करूँ?" |
| **0:40–0:55** | Set **Background noise → Tractor**. Click the sample **Noisy (low confidence)**. Point at the red confidence tag. | **Saathi:** "ठीक से सुनाई नहीं दिया। मोटर चालू करनी है या बंद?" **Voice-over:** "In noise, it doesn't guess. It asks one specific question." Set noise back to **None**. |
| **0:55–1:15** | Tap the green mic (it turns amber while listening). **Speak live:** | **You:** "हाँ, डेढ़ घंटा चला दे, पानी कम हो तो बंद कर देना।" **Saathi:** "ठीक है, डेढ़ घंटा चलाएँगे, पानी कम हुआ तो बंद कर देंगे। सही है?" Point at the "Hindi" tag and the intent JSON. |
| **1:15–1:25** | Tap the mic. **Speak live:** "हाँ" | **Saathi:** "मोटर चालू हो गई। कुछ हुआ तो फ़ोन करेंगे।" The motor shows RUNNING. **Voice-over:** "It always reads the plan back. Starting needs a yes." |
| **1:25–1:50** | Click **Phase drops**. | The motor stops at once and the phone rings. **Saathi:** "एक फेज़ चला गया, इसलिए मोटर बंद कर दी ताकि जले नहीं। लाइट ठीक होते ही चालू करूँ?" **You (tap mic, live):** "हाँ" **Saathi:** "ठीक है, लाइट ठीक होते ही अपने-आप चालू कर देंगे।" Click **Supply fixed**. **Saathi:** "लाइट ठीक हो गई, मोटर फिर से चालू कर दी…" **Voice-over:** "The box stops the motor first, then Saathi calls to explain." |
| **1:50–2:10** | Click **📞 Call Saathi**, then click **Garbled / unclear** three times. | 1st: "ठीक से सुनाई नहीं दिया…" 2nd: "मोटर चालू करूँ? हाँ या नहीं बोलिए।" 3rd: the keypad appears, with "चालू के लिए 1, बंद के लिए 2 दबाइए।" Press **2**. **Saathi:** "मोटर बंद कर दी।" **Voice-over:** "Two misses: a yes/no question. Three: the keypad. Stopping never waits." |
| **2:10–2:35** | Click **📞 Call Saathi**. Click **Marathi + English**, then **Marathi: duration**. | **Saathi:** "किती वेळ चालवू?", then "ठीक आहे, दीड तास चालवू, पाणी कमी झालं तर बंद करू. बरोबर?" Point at the "Marathi + English" tag. **Voice-over:** "It detects the language on every turn and replies in Marathi." Click **Yes**. |
| **2:35–2:50** | Tap the mic and **speak live** (or click **Status: last night**): "कल रात कितना चला?" | **Saathi:** "कल रात मोटर 2 घंटे 10 मिनट चली।" **Voice-over:** "Next: real calls on any 2G phone, Indian-language speech, and a retrofit box under ₹4,000. Motor Saathi gives farmers their nights back." |

If you run long, cut the Supply fixed click (1:45) first, then shorten the opening pan.

If a live line is misheard, that's fine to keep: it shows Saathi asking a clarifying question. Then click the matching sample button to move on.

## Recording tips
- **Record:** press Cmd+Shift+5, choose "Record Selected Window" (the Chrome window), and under Options pick your microphone.
- **Capture Saathi's voice:** macOS screen recording doesn't capture system sound. Keep the speakers on so the mic picks up Saathi. For cleaner audio, install BlackHole and set up a Multi-Output device.
- **Trim:** in QuickTime, use Edit → Trim. Keep it under 3:00.
- **Upload:** upload to YouTube as **Unlisted** (not Private). Suggested title: "Motor Saathi – voice-first pump control for farmers (Build for Bharat Round 2)". Paste the youtu.be link into the form.
