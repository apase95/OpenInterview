import { api } from "./api";

// Recognition is still vendor-prefixed in some browsers and absent in lib.dom.
type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: (event: SpeechRecognitionEvent) => void;
  onerror: () => void;
  onend: () => void;
  start(): void;
  abort(): void;
};
type RecognitionConstructor = new () => Recognition;

function recognitionConstructor() {
  const browser = window as Window & {
    SpeechRecognition?: RecognitionConstructor;
    webkitSpeechRecognition?: RecognitionConstructor;
  };
  return browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
}

export function supportsVoice() {
  return !!(
    recognitionConstructor() &&
    window.speechSynthesis &&
    window.SpeechSynthesisUtterance
  );
}

export async function voiceTurn(
  path: string,
  index: number,
  question: string,
  language: "en" | "vi",
  signal: AbortSignal,
  reserved: (remaining: number) => void,
  listening: () => void,
) {
  const Recognizer = recognitionConstructor();
  if (!Recognizer || !supportsVoice()) throw new Error("Voice unavailable");
  const { voice_remaining } = await api<{ voice_remaining: number }>(
    `${path}/voice`,
    { index, consent: true },
  );
  signal.throwIfAborted();
  reserved(voice_remaining);

  const speech = window.speechSynthesis;
  const prompt = new window.SpeechSynthesisUtterance(question);
  const recognition = new Recognizer();
  recognition.lang = prompt.lang = language === "vi" ? "vi-VN" : "en-US";
  recognition.continuous = false;
  recognition.interimResults = false;
  let active = true;
  let started = false;
  const transcript = new Promise<string>((resolve, reject) => {
    const fail = () => reject(new Error("Voice unavailable"));
    signal.addEventListener("abort", fail, { once: true });
    recognition.onerror = recognition.onend = prompt.onerror = fail;
    recognition.onresult = (event) => {
      const text = event.results[0]?.[0]?.transcript.trim();
      if (text) resolve(text);
      else fail();
    };
    prompt.onend = () => {
      if (!active || started || signal.aborted) return;
      try {
        started = true;
        recognition.start();
        listening();
      } catch {
        fail();
      }
    };
    speech.speak(prompt);
  });
  try {
    return await transcript;
  } finally {
    active = false;
    signal.removeEventListener("abort", recognition.onerror);
    if (started) recognition.abort();
    else speech.cancel();
  }
}
