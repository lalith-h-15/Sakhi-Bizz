import type { Language } from "./languages";
import { formatRupees } from "./money";
import type { SpeechError } from "./speech-errors";
import type { Choice, Question, ReversalReason, TurnError } from "./turn-types";

type Strings = {
  cancel: string;
  tapToSpeak: string;
  starting: string;
  listening: string;
  thinking: string;
  start: string;
  stop: string;
  trySaying: string;
  samples: [string, string];
  iHeard: string;
  yourRecording: string;
  typeInstead: string;
  takeText: string;
  talk: string;
  today: string;
  checkThis: string;
  forOrder: string;
  owesNow: string;
  owesAfter: string;
  confirm: string;
  correct: string;
  working: string;
  saved: string;
  alreadySaved: string;
  owesStill: (amount: string) => string;
  allPaid: string;
  seeToday: string;
  cancelled: string;
  sayCorrection: string;
  cardExpired: string;
  confirmUnsure: string;
  changeUnsure: string;
  sayAgain: string;
  question: (question: Question) => string;
  turnErrors: Record<TurnError, string>;
  owedToYou: string;
  receivedToday: string;
  whoOwes: string;
  ofTotal: (amount: string) => string;
  nobodyOwes: string;
  todayFailed: string;
  nothingSaved: string;
  orSayChange: string;
  tapOrSay: string;
  stillWaiting: string;
  startedOver: string;
  advance: string;
  useAdvance: string;
  advanceNow: string;
  advanceAfter: string;
  advanceNotUsed: (amount: string) => string;
  advanceLeft: (amount: string) => string;
  choice: (choice: Choice) => string;
  recentEntries: string;
  noEntries: string;
  entriesFailed: string;
  thisIsWrong: string;
  takeBackQuestion: string;
  whatWasWrong: string;
  reasons: Record<ReversalReason, string>;
  takeBack: string;
  keepIt: string;
  takenBack: (reason: string) => string;
  reversedDone: string;
  sayRightOne: string;
  advanceInUse: string;
  reverseUnsure: string;
  unusedAdvances: string;
  advancesApart: string;
  errors: Record<SpeechError, string>;
};

// The Kannada and Hindi here still need a check by a native speaker.
export const STRINGS: Record<Language, Strings> = {
  en: {
    cancel: "Cancel",
    tapToSpeak: "Tap and speak",
    starting: "Opening the mic…",
    listening: "Listening",
    thinking: "Thinking…",
    start: "Start speaking",
    stop: "Stop",
    trySaying: "Try saying",
    samples: ["Meena paid two hundred rupees for the blouse.", "Lakshmi from Jayanagar gave five hundred for the churidar."],
    iHeard: "I heard",
    yourRecording: "Your recording",
    typeInstead: "Type instead",
    takeText: "Use this text",
    talk: "Talk",
    today: "Today",
    checkThis: "Is this right?",
    forOrder: "For",
    owesNow: "Owes now",
    owesAfter: "Will owe",
    confirm: "Confirm",
    correct: "Correct",
    working: "One moment…",
    saved: "Saved",
    alreadySaved: "This was already saved. It is saved only once.",
    owesStill: (amount) => `Still owes ${amount}`,
    allPaid: "Fully paid",
    seeToday: "See Today",
    cancelled: "Cancelled.",
    sayCorrection: "The first card is cancelled. Say it again, or change the text.",
    cardExpired: "That card can no longer be used.",
    confirmUnsure: "I could not check if this was saved. Tap Confirm again. It will not be saved twice.",
    changeUnsure: "That did not go through. Please tap again.",
    sayAgain: "Say it again, or change the text.",
    question: (q) => {
      switch (q.ask) {
        case "customer": return "Who paid?";
        case "unknown_customer": return `I do not know ${q.name}. Who paid?`;
        case "which_customer": return `Which ${q.name}? ${q.choices.join(" / ")}`;
        case "nothing_owed": return `${q.name} has no unpaid order. Who paid?`;
        case "which_order": return `Which order of ${q.name}? ${q.choices.join(" / ")}`;
        case "amount": return `How much did ${q.name} pay?`;
        case "too_much": return `${q.name} owes only ${formatRupees(q.balancePaise)}. How much was paid?`;
        case "whose_advance": return "Whose advance?";
        case "no_advance": return `${q.name} has no unused advance. Whose advance?`;
        case "no_order_for_advance": return `${q.name} has no unpaid order. Whose advance?`;
        case "advance_too_much": return `Only ${formatRupees(q.availablePaise)} of ${q.name}'s advance can be used. How much?`;
        case "change": return "What should I change?";
        case "tap_confirm": return "To save it, tap Confirm. Saying yes does not save it.";
        case "one_payment": return "One payment at a time, please. Which one first?";
        case "unsupported": return "Sorry, I can only note customers, orders, money and business expenses.";
      }
    },
    turnErrors: {
      ai_busy: "The AI service has reached its limit. Try again in a while.",
      ai_failed: "I could not understand that just now.",
      setup: "The app is not set up correctly.",
      save_failed: "Could not reach your records right now. Please try again.",
      signed_out: "Please sign in again.",
      bad_input: "That text is too long or empty.",
      offline: "I could not connect. Check your internet.",
      changed: "This changed in the meantime. Here is the latest.",
    },
    owedToYou: "Owed to you",
    receivedToday: "Money received today",
    whoOwes: "Who owes what",
    ofTotal: (amount) => `of ${amount}`,
    nobodyOwes: "Nobody owes you money.",
    todayFailed: "Could not load your records. Please try again.",
    nothingSaved: "Nothing was saved.",
    orSayChange: "Or say what to change",
    tapOrSay: "Tap an answer, or say it.",
    stillWaiting: "Still waiting for your answer:",
    startedOver: "This is a new entry. The earlier one was dropped.",
    advance: "Advance",
    useAdvance: "Use the advance",
    advanceNow: "Advance now",
    advanceAfter: "Advance after",
    advanceNotUsed: (amount) => `There is an unused advance of ${amount}. This payment does not use it.`,
    advanceLeft: (amount) => `Unused advance: ${amount}`,
    choice: (c) => {
      if ("label" in c) return c.label;
      if ("order" in c) return `${c.order.item}, owes ${formatRupees(c.order.balancePaise)}`;
      if ("split" in c) return `${formatRupees(c.split.orderPaise)} for ${c.split.item}, ${formatRupees(c.split.advancePaise)} as advance`;
      if ("useAdvancePaise" in c) return `Use ${formatRupees(c.useAdvancePaise)}`;
      return "Keep it as an advance";
    },
    recentEntries: "Saved entries",
    noEntries: "Nothing yet.",
    entriesFailed: "Could not load your saved entries.",
    thisIsWrong: "This is wrong",
    takeBackQuestion: "Take this back?",
    whatWasWrong: "What was wrong?",
    reasons: { wrong_amount: "The amount", wrong_customer: "The customer", wrong_order: "The order", duplicate: "It was saved twice", mistake: "I tapped by mistake" },
    takeBack: "Take it back",
    keepIt: "Keep it",
    takenBack: (reason) => `Taken back: ${reason}`,
    reversedDone: "Taken back. The old entry stays in the list, but no longer counts.",
    sayRightOne: "Say the right one",
    advanceInUse: "Part of this advance was already used. Take back that use first.",
    reverseUnsure: "I could not check if this was taken back. Please tap again. It will not be done twice.",
    unusedAdvances: "Unused advances",
    advancesApart: "Not taken off what is owed.",
    errors: {
      mic_blocked: "The mic is blocked. Allow it in your browser settings.",
      mic_missing: "This phone could not open the mic.",
      mic_busy: "Another app is using the mic, maybe a call. Close it and try again.",
      record_failed: "The recording stopped by itself. Please record again.",
      too_short: "That was too short. Tap, speak, then tap again.",
      bad_audio: "I could not read that recording.",
      silent: "The phone recorded no sound. Check that the microphone is switched on and not covered, then try again.",
      no_speech: "I could not hear any words.",
      busy: "Too many requests just now. Wait a minute.",
      no_credit: "The speech service has run out of credit.",
      setup: "The app is not set up correctly.",
      unavailable: "The speech service did not answer.",
      offline: "I could not connect. Check your internet.",
      signed_out: "Please sign in again.",
    },
  },
  hi: {
    cancel: "रद्द करें",
    tapToSpeak: "दबाकर बोलिए",
    starting: "माइक खुल रहा है…",
    listening: "सुन रही हूँ",
    thinking: "सोच रही हूँ…",
    start: "बोलना शुरू करें",
    stop: "रोकें",
    trySaying: "यह बोलकर देखिए",
    samples: ["मीना ने ब्लाउज़ के दो सौ रुपये दिए।", "फ़ातिमा ने lehenga के लिए one thousand rupees दिए।"],
    iHeard: "मैंने सुना",
    yourRecording: "आपकी रिकॉर्डिंग",
    typeInstead: "लिखकर बताइए",
    takeText: "यह लिखा हुआ लें",
    talk: "बोलिए",
    today: "आज",
    checkThis: "क्या यह सही है?",
    forOrder: "किसके लिए",
    owesNow: "अभी बाकी",
    owesAfter: "इसके बाद बाकी",
    confirm: "हाँ, सही है",
    correct: "सुधारें",
    working: "एक पल…",
    saved: "सेव हो गया",
    alreadySaved: "यह पहले ही सेव हो चुका था। एक ही बार सेव हुआ है।",
    owesStill: (amount) => `अभी ${amount} बाकी`,
    allPaid: "पूरा पैसा मिल गया",
    seeToday: "आज का हिसाब देखें",
    cancelled: "रद्द कर दिया।",
    sayCorrection: "पहला कार्ड रद्द हो गया। फिर से बोलिए, या लिखा हुआ बदलिए।",
    cardExpired: "वह कार्ड अब काम नहीं करेगा।",
    confirmUnsure: "पता नहीं चला कि यह सेव हुआ या नहीं। फिर से 'हाँ, सही है' दबाइए। दो बार सेव नहीं होगा।",
    changeUnsure: "यह नहीं हो पाया। फिर से दबाइए।",
    sayAgain: "फिर से बोलिए, या लिखा हुआ बदलिए।",
    question: (q) => {
      switch (q.ask) {
        case "customer": return "पैसे किसने दिए?";
        case "unknown_customer": return `मैं ${q.name} को नहीं जानती। पैसे किसने दिए?`;
        case "which_customer": return `कौन सी ${q.name}? ${q.choices.join(" / ")}`;
        case "nothing_owed": return `${q.name} का कोई पैसा बाकी नहीं है। पैसे किसने दिए?`;
        case "which_order": return `${q.name} का कौन सा ऑर्डर? ${q.choices.join(" / ")}`;
        case "amount": return `${q.name} ने कितने पैसे दिए?`;
        case "too_much": return `${q.name} के सिर्फ़ ${formatRupees(q.balancePaise)} बाकी हैं। कितने पैसे मिले?`;
        case "whose_advance": return "किसका एडवांस?";
        case "no_advance": return `${q.name} का कोई एडवांस बचा नहीं है। किसका एडवांस?`;
        case "no_order_for_advance": return `${q.name} का कोई पैसा बाकी नहीं है। किसका एडवांस?`;
        case "advance_too_much": return `${q.name} के एडवांस में से सिर्फ़ ${formatRupees(q.availablePaise)} लग सकते हैं। कितना लगाऊँ?`;
        case "change": return "क्या बदलना है?";
        case "tap_confirm": return "सेव करने के लिए 'हाँ, सही है' दबाइए। सिर्फ़ हाँ बोलने से सेव नहीं होता।";
        case "one_payment": return "एक बार में एक ही पेमेंट बताइए। पहले कौन सा?";
        case "unsupported": return "माफ़ कीजिए, मैं सिर्फ़ ग्राहक, ऑर्डर, पैसे और काम के ख़र्च लिख सकती हूँ।";
      }
    },
    turnErrors: {
      ai_busy: "AI सेवा की सीमा पूरी हो गई है। थोड़ी देर बाद कोशिश कीजिए।",
      ai_failed: "अभी मैं यह समझ नहीं पाई।",
      setup: "ऐप ठीक से सेट नहीं है।",
      save_failed: "अभी आपके खाते से जुड़ नहीं पाई। फिर से कोशिश कीजिए।",
      signed_out: "फिर से साइन इन कीजिए।",
      bad_input: "लिखा हुआ बहुत लंबा या ख़ाली है।",
      offline: "कनेक्ट नहीं हुआ। इंटरनेट देखिए।",
      changed: "इस बीच कुछ बदल गया। अभी का हिसाब यह है।",
    },
    owedToYou: "आपको मिलने हैं",
    receivedToday: "आज मिले पैसे",
    whoOwes: "किसका कितना बाकी",
    ofTotal: (amount) => `कुल ${amount} में से`,
    nobodyOwes: "किसी का पैसा बाकी नहीं है।",
    todayFailed: "आपका हिसाब नहीं खुला। फिर से कोशिश कीजिए।",
    nothingSaved: "कुछ भी सेव नहीं हुआ।",
    orSayChange: "या बोलिए क्या बदलना है",
    tapOrSay: "जवाब दबाइए, या बोलिए।",
    stillWaiting: "इसका जवाब अभी बाकी है:",
    startedOver: "यह नई एंट्री है। पहले वाली हटा दी गई।",
    advance: "एडवांस",
    useAdvance: "एडवांस लगाएँ",
    advanceNow: "अभी एडवांस",
    advanceAfter: "इसके बाद एडवांस",
    advanceNotUsed: (amount) => `${amount} का एडवांस बचा है। यह पेमेंट उसमें से नहीं है।`,
    advanceLeft: (amount) => `बचा हुआ एडवांस: ${amount}`,
    choice: (c) => {
      if ("label" in c) return c.label;
      if ("order" in c) return `${c.order.item}, ${formatRupees(c.order.balancePaise)} बाकी`;
      if ("split" in c) return `${c.split.item} के ${formatRupees(c.split.orderPaise)}, और ${formatRupees(c.split.advancePaise)} एडवांस`;
      if ("useAdvancePaise" in c) return `${formatRupees(c.useAdvancePaise)} लगाएँ`;
      return "एडवांस में रखें";
    },
    recentEntries: "सेव की हुई एंट्री",
    noEntries: "अभी कुछ नहीं है।",
    entriesFailed: "सेव की हुई एंट्री नहीं दिख पाईं।",
    thisIsWrong: "यह ग़लत है",
    takeBackQuestion: "इसे वापस लें?",
    whatWasWrong: "क्या ग़लत था?",
    reasons: { wrong_amount: "रकम", wrong_customer: "ग्राहक", wrong_order: "ऑर्डर", duplicate: "दो बार सेव हो गया", mistake: "ग़लती से दब गया" },
    takeBack: "वापस लें",
    keepIt: "रहने दें",
    takenBack: (reason) => `वापस लिया गया: ${reason}`,
    reversedDone: "वापस ले लिया। पुरानी एंट्री सूची में रहेगी, पर हिसाब में नहीं गिनी जाएगी।",
    sayRightOne: "सही वाली बोलिए",
    advanceInUse: "इस एडवांस का कुछ हिस्सा लग चुका है। पहले उसे वापस लीजिए।",
    reverseUnsure: "पता नहीं चला कि वापस हुआ या नहीं। फिर से दबाइए। दो बार नहीं होगा।",
    unusedAdvances: "बचे हुए एडवांस",
    advancesApart: "बाकी पैसों में से घटाया नहीं गया है।",
    errors: {
      mic_blocked: "माइक बंद है। ब्राउज़र की सेटिंग में माइक की अनुमति दीजिए।",
      mic_missing: "इस फ़ोन का माइक नहीं खुला।",
      mic_busy: "कोई दूसरा ऐप माइक चला रहा है, शायद कॉल। उसे बंद करके फिर से कोशिश कीजिए।",
      record_failed: "रिकॉर्डिंग अपने आप रुक गई। फिर से रिकॉर्ड कीजिए।",
      too_short: "बहुत छोटा था। दबाइए, बोलिए, फिर दबाइए।",
      bad_audio: "यह रिकॉर्डिंग पढ़ी नहीं गई।",
      silent: "फ़ोन में कोई आवाज़ रिकॉर्ड नहीं हुई। देखिए कि माइक चालू है और ढका हुआ नहीं है, फिर से कोशिश कीजिए।",
      no_speech: "कोई शब्द सुनाई नहीं दिया।",
      busy: "अभी बहुत काम है। एक मिनट रुकिए।",
      no_credit: "आवाज़ सेवा का क्रेडिट ख़त्म हो गया है।",
      setup: "ऐप ठीक से सेट नहीं है।",
      unavailable: "आवाज़ सेवा से जवाब नहीं मिला।",
      offline: "कनेक्ट नहीं हुआ। इंटरनेट देखिए।",
      signed_out: "फिर से साइन इन कीजिए।",
    },
  },
  kn: {
    cancel: "ರದ್ದು ಮಾಡಿ",
    tapToSpeak: "ಒತ್ತಿ ಮಾತನಾಡಿ",
    starting: "ಮೈಕ್ ತೆರೆಯುತ್ತಿದೆ…",
    listening: "ಕೇಳುತ್ತಿದ್ದೇನೆ",
    thinking: "ಯೋಚಿಸುತ್ತಿದ್ದೇನೆ…",
    start: "ಮಾತನಾಡಲು ಶುರು ಮಾಡಿ",
    stop: "ನಿಲ್ಲಿಸಿ",
    trySaying: "ಹೀಗೆ ಹೇಳಿ ನೋಡಿ",
    samples: ["ಮೀನಾ ಬ್ಲೌಸ್‌ಗೆ ಇನ್ನೂರು ರೂಪಾಯಿ ಕೊಟ್ಟರು.", "ಫಾತಿಮಾ lehenga ಗೆ one thousand rupees ಕೊಟ್ಟರು."],
    iHeard: "ನಾನು ಕೇಳಿದ್ದು",
    yourRecording: "ನಿಮ್ಮ ರೆಕಾರ್ಡಿಂಗ್",
    typeInstead: "ಬರೆದು ತಿಳಿಸಿ",
    takeText: "ಈ ಬರಹ ಬಳಸಿ",
    talk: "ಮಾತನಾಡಿ",
    today: "ಇಂದು",
    checkThis: "ಇದು ಸರಿಯೇ?",
    forOrder: "ಯಾವುದಕ್ಕೆ",
    owesNow: "ಈಗ ಬಾಕಿ",
    owesAfter: "ನಂತರ ಬಾಕಿ",
    confirm: "ಹೌದು, ಸರಿ",
    correct: "ತಿದ್ದಿ",
    working: "ಒಂದು ಕ್ಷಣ…",
    saved: "ಸೇವ್ ಆಯಿತು",
    alreadySaved: "ಇದು ಮೊದಲೇ ಸೇವ್ ಆಗಿದೆ. ಒಂದೇ ಬಾರಿ ಸೇವ್ ಆಗಿದೆ.",
    owesStill: (amount) => `ಇನ್ನೂ ${amount} ಬಾಕಿ`,
    allPaid: "ಪೂರ್ತಿ ಹಣ ಬಂದಿದೆ",
    seeToday: "ಇಂದಿನ ಲೆಕ್ಕ ನೋಡಿ",
    cancelled: "ರದ್ದು ಮಾಡಲಾಗಿದೆ.",
    sayCorrection: "ಮೊದಲ ಕಾರ್ಡ್ ರದ್ದಾಗಿದೆ. ಮತ್ತೆ ಹೇಳಿ, ಅಥವಾ ಬರಹ ತಿದ್ದಿ.",
    cardExpired: "ಆ ಕಾರ್ಡ್ ಇನ್ನು ಬಳಸಲು ಆಗುವುದಿಲ್ಲ.",
    confirmUnsure: "ಇದು ಸೇವ್ ಆಯಿತೇ ಎಂದು ತಿಳಿಯಲಿಲ್ಲ. ಮತ್ತೆ 'ಹೌದು, ಸರಿ' ಒತ್ತಿ. ಎರಡು ಬಾರಿ ಸೇವ್ ಆಗುವುದಿಲ್ಲ.",
    changeUnsure: "ಇದು ಆಗಲಿಲ್ಲ. ಮತ್ತೆ ಒತ್ತಿ.",
    sayAgain: "ಮತ್ತೆ ಹೇಳಿ, ಅಥವಾ ಬರಹ ತಿದ್ದಿ.",
    question: (q) => {
      switch (q.ask) {
        case "customer": return "ಯಾರು ಹಣ ಕೊಟ್ಟರು?";
        case "unknown_customer": return `${q.name} ಯಾರೆಂದು ನನಗೆ ಗೊತ್ತಿಲ್ಲ. ಯಾರು ಹಣ ಕೊಟ್ಟರು?`;
        case "which_customer": return `ಯಾವ ${q.name}? ${q.choices.join(" / ")}`;
        case "nothing_owed": return `${q.name} ಅವರಿಂದ ಏನೂ ಬಾಕಿ ಇಲ್ಲ. ಯಾರು ಹಣ ಕೊಟ್ಟರು?`;
        case "which_order": return `${q.name} ಅವರ ಯಾವ ಆರ್ಡರ್? ${q.choices.join(" / ")}`;
        case "amount": return `${q.name} ಎಷ್ಟು ಹಣ ಕೊಟ್ಟರು?`;
        case "too_much": return `${q.name} ಅವರಿಂದ ${formatRupees(q.balancePaise)} ಮಾತ್ರ ಬಾಕಿ ಇದೆ. ಎಷ್ಟು ಹಣ ಬಂತು?`;
        case "whose_advance": return "ಯಾರ ಅಡ್ವಾನ್ಸ್?";
        case "no_advance": return `${q.name} ಅವರ ಅಡ್ವಾನ್ಸ್ ಏನೂ ಉಳಿದಿಲ್ಲ. ಯಾರ ಅಡ್ವಾನ್ಸ್?`;
        case "no_order_for_advance": return `${q.name} ಅವರಿಂದ ಏನೂ ಬಾಕಿ ಇಲ್ಲ. ಯಾರ ಅಡ್ವಾನ್ಸ್?`;
        case "advance_too_much": return `${q.name} ಅವರ ಅಡ್ವಾನ್ಸ್‌ನಲ್ಲಿ ${formatRupees(q.availablePaise)} ಮಾತ್ರ ಬಳಸಬಹುದು. ಎಷ್ಟು ಬಳಸಲಿ?`;
        case "change": return "ಏನು ಬದಲಿಸಬೇಕು?";
        case "tap_confirm": return "ಸೇವ್ ಮಾಡಲು 'ಹೌದು, ಸರಿ' ಒತ್ತಿ. ಹೌದು ಎಂದು ಹೇಳಿದರೆ ಸೇವ್ ಆಗುವುದಿಲ್ಲ.";
        case "one_payment": return "ಒಂದು ಸಲಕ್ಕೆ ಒಂದೇ ಪೇಮೆಂಟ್ ಹೇಳಿ. ಮೊದಲು ಯಾವುದು?";
        case "unsupported": return "ಕ್ಷಮಿಸಿ, ನಾನು ಗ್ರಾಹಕರು, ಆರ್ಡರ್, ಹಣ ಮತ್ತು ವ್ಯಾಪಾರದ ಖರ್ಚನ್ನು ಮಾತ್ರ ಬರೆದುಕೊಳ್ಳಬಲ್ಲೆ.";
      }
    },
    turnErrors: {
      ai_busy: "AI ಸೇವೆಯ ಮಿತಿ ಮುಗಿದಿದೆ. ಸ್ವಲ್ಪ ಸಮಯದ ನಂತರ ಪ್ರಯತ್ನಿಸಿ.",
      ai_failed: "ಈಗ ನನಗೆ ಅರ್ಥವಾಗಲಿಲ್ಲ.",
      setup: "ಆ್ಯಪ್ ಸರಿಯಾಗಿ ಸೆಟ್ ಆಗಿಲ್ಲ.",
      save_failed: "ಈಗ ನಿಮ್ಮ ದಾಖಲೆಗಳಿಗೆ ಸಂಪರ್ಕಿಸಲು ಆಗಲಿಲ್ಲ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.",
      signed_out: "ಮತ್ತೆ ಸೈನ್ ಇನ್ ಮಾಡಿ.",
      bad_input: "ಬರಹ ತುಂಬಾ ಉದ್ದವಾಗಿದೆ ಅಥವಾ ಖಾಲಿ ಇದೆ.",
      offline: "ಸಂಪರ್ಕ ಆಗಲಿಲ್ಲ. ಇಂಟರ್ನೆಟ್ ನೋಡಿ.",
      changed: "ಈ ನಡುವೆ ಬದಲಾಗಿದೆ. ಈಗಿನ ಲೆಕ್ಕ ಇದು.",
    },
    owedToYou: "ನಿಮಗೆ ಬರಬೇಕಾದ ಹಣ",
    receivedToday: "ಇಂದು ಬಂದ ಹಣ",
    whoOwes: "ಯಾರಿಂದ ಎಷ್ಟು ಬಾಕಿ",
    ofTotal: (amount) => `ಒಟ್ಟು ${amount} ರಲ್ಲಿ`,
    nobodyOwes: "ಯಾರಿಂದಲೂ ಬಾಕಿ ಇಲ್ಲ.",
    todayFailed: "ನಿಮ್ಮ ಲೆಕ್ಕ ತೆರೆಯಲಿಲ್ಲ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.",
    nothingSaved: "ಏನೂ ಸೇವ್ ಆಗಿಲ್ಲ.",
    orSayChange: "ಅಥವಾ ಏನು ಬದಲಿಸಬೇಕು ಹೇಳಿ",
    tapOrSay: "ಉತ್ತರ ಒತ್ತಿ, ಅಥವಾ ಹೇಳಿ.",
    stillWaiting: "ಇದಕ್ಕೆ ಉತ್ತರ ಇನ್ನೂ ಬೇಕು:",
    startedOver: "ಇದು ಹೊಸ ಎಂಟ್ರಿ. ಹಿಂದಿನದನ್ನು ಬಿಡಲಾಗಿದೆ.",
    advance: "ಅಡ್ವಾನ್ಸ್",
    useAdvance: "ಅಡ್ವಾನ್ಸ್ ಬಳಸಿ",
    advanceNow: "ಈಗ ಅಡ್ವಾನ್ಸ್",
    advanceAfter: "ನಂತರ ಅಡ್ವಾನ್ಸ್",
    advanceNotUsed: (amount) => `${amount} ಅಡ್ವಾನ್ಸ್ ಉಳಿದಿದೆ. ಈ ಪೇಮೆಂಟ್ ಅದನ್ನು ಬಳಸುವುದಿಲ್ಲ.`,
    advanceLeft: (amount) => `ಉಳಿದ ಅಡ್ವಾನ್ಸ್: ${amount}`,
    choice: (c) => {
      if ("label" in c) return c.label;
      if ("order" in c) return `${c.order.item}, ${formatRupees(c.order.balancePaise)} ಬಾಕಿ`;
      if ("split" in c) return `${c.split.item} ಗೆ ${formatRupees(c.split.orderPaise)}, ಅಡ್ವಾನ್ಸ್ ${formatRupees(c.split.advancePaise)}`;
      if ("useAdvancePaise" in c) return `${formatRupees(c.useAdvancePaise)} ಬಳಸಿ`;
      return "ಅಡ್ವಾನ್ಸ್ ಆಗಿ ಇಡಿ";
    },
    recentEntries: "ಸೇವ್ ಆದ ಎಂಟ್ರಿಗಳು",
    noEntries: "ಇನ್ನೂ ಏನೂ ಇಲ್ಲ.",
    entriesFailed: "ಸೇವ್ ಆದ ಎಂಟ್ರಿಗಳನ್ನು ತೋರಿಸಲು ಆಗಲಿಲ್ಲ.",
    thisIsWrong: "ಇದು ತಪ್ಪು",
    takeBackQuestion: "ಇದನ್ನು ಹಿಂತೆಗೆಯಬೇಕಾ?",
    whatWasWrong: "ಏನು ತಪ್ಪಾಗಿತ್ತು?",
    reasons: { wrong_amount: "ಮೊತ್ತ", wrong_customer: "ಗ್ರಾಹಕರು", wrong_order: "ಆರ್ಡರ್", duplicate: "ಎರಡು ಸಲ ಸೇವ್ ಆಯಿತು", mistake: "ತಪ್ಪಾಗಿ ಒತ್ತಿದೆ" },
    takeBack: "ಹಿಂತೆಗೆಯಿರಿ",
    keepIt: "ಇರಲಿ",
    takenBack: (reason) => `ಹಿಂತೆಗೆದಿದೆ: ${reason}`,
    reversedDone: "ಹಿಂತೆಗೆಯಲಾಗಿದೆ. ಹಳೆಯ ಎಂಟ್ರಿ ಪಟ್ಟಿಯಲ್ಲಿ ಇರುತ್ತದೆ, ಆದರೆ ಲೆಕ್ಕಕ್ಕೆ ಬರುವುದಿಲ್ಲ.",
    sayRightOne: "ಸರಿಯಾದದ್ದನ್ನು ಹೇಳಿ",
    advanceInUse: "ಈ ಅಡ್ವಾನ್ಸ್‌ನ ಸ್ವಲ್ಪ ಭಾಗ ಈಗಾಗಲೇ ಬಳಕೆಯಾಗಿದೆ. ಮೊದಲು ಅದನ್ನು ಹಿಂತೆಗೆಯಿರಿ.",
    reverseUnsure: "ಹಿಂತೆಗೆದಿದೆಯಾ ಎಂದು ಗೊತ್ತಾಗಲಿಲ್ಲ. ಮತ್ತೆ ಒತ್ತಿ. ಎರಡು ಸಲ ಆಗುವುದಿಲ್ಲ.",
    unusedAdvances: "ಉಳಿದ ಅಡ್ವಾನ್ಸ್",
    advancesApart: "ಬಾಕಿ ಹಣದಿಂದ ಕಳೆದಿಲ್ಲ.",
    errors: {
      mic_blocked: "ಮೈಕ್ ಬಂದ್ ಆಗಿದೆ. ಬ್ರೌಸರ್ ಸೆಟ್ಟಿಂಗ್‌ನಲ್ಲಿ ಅನುಮತಿ ಕೊಡಿ.",
      mic_missing: "ಈ ಫೋನಿನ ಮೈಕ್ ತೆರೆಯಲಿಲ್ಲ.",
      mic_busy: "ಬೇರೆ ಆ್ಯಪ್ ಮೈಕ್ ಬಳಸುತ್ತಿದೆ, ಬಹುಶಃ ಕರೆ. ಅದನ್ನು ಮುಚ್ಚಿ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.",
      record_failed: "ರೆಕಾರ್ಡಿಂಗ್ ತಾನಾಗಿಯೇ ನಿಂತಿತು. ಮತ್ತೆ ರೆಕಾರ್ಡ್ ಮಾಡಿ.",
      too_short: "ತುಂಬಾ ಚಿಕ್ಕದಾಯಿತು. ಒತ್ತಿ, ಮಾತನಾಡಿ, ಮತ್ತೆ ಒತ್ತಿ.",
      bad_audio: "ಈ ರೆಕಾರ್ಡಿಂಗ್ ಓದಲು ಆಗಲಿಲ್ಲ.",
      silent: "ಫೋನ್‌ನಲ್ಲಿ ಯಾವ ಶಬ್ದವೂ ರೆಕಾರ್ಡ್ ಆಗಲಿಲ್ಲ. ಮೈಕ್ ಆನ್ ಆಗಿದೆಯೇ, ಮುಚ್ಚಿಲ್ಲವೇ ನೋಡಿ, ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.",
      no_speech: "ಯಾವ ಮಾತೂ ಕೇಳಿಸಲಿಲ್ಲ.",
      busy: "ಈಗ ತುಂಬಾ ಕೆಲಸವಿದೆ. ಒಂದು ನಿಮಿಷ ಕಾಯಿರಿ.",
      no_credit: "ಧ್ವನಿ ಸೇವೆಯ ಕ್ರೆಡಿಟ್ ಮುಗಿದಿದೆ.",
      setup: "ಆ್ಯಪ್ ಸರಿಯಾಗಿ ಸೆಟ್ ಆಗಿಲ್ಲ.",
      unavailable: "ಧ್ವನಿ ಸೇವೆ ಉತ್ತರಿಸಲಿಲ್ಲ.",
      offline: "ಸಂಪರ್ಕ ಆಗಲಿಲ್ಲ. ಇಂಟರ್ನೆಟ್ ನೋಡಿ.",
      signed_out: "ಮತ್ತೆ ಸೈನ್ ಇನ್ ಮಾಡಿ.",
    },
  },
};
