// 話した言葉を、書いている欄に入れる。ブラウザの音声認識（SpeechRecognition）を使う。

interface Heard extends Event {
  results: ArrayLike<ArrayLike<{ transcript: string }>>;
}
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: Heard) => void) | null;
  onerror: ((e: Event & { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  abort(): void;
}
interface Recognizer {
  new (): Recognition;
}
declare global {
  interface Window {
    SpeechRecognition?: Recognizer;
    webkitSpeechRecognition?: Recognizer;
  }
}

const Recognizer = window.SpeechRecognition ?? window.webkitSpeechRecognition;
/** 使えないブラウザでは null */
export const listen = Recognizer
  ? (area: HTMLTextAreaElement, failed: (why: string) => void) => {
      const ear = new Recognizer();
      // available() は、呼ぶとタブが落ちるブラウザがあるので使わない
      Object.assign(ear, {
        lang: navigator.language,
        continuous: true,
        interimResults: true,
      });
      let on = true;
      /** 聞き始める前の文 */
      let before = area.value;
      const stop = () => {
        on = false;
        ear.abort();
      };
      ear.onresult = ({ results }) => {
        if (!on) return;
        area.value =
          before +
          Array.from(results)
            .map((x) => x[0]?.transcript ?? "")
            .join("");
      };
      ear.onerror = ({ error }) => {
        if (!on || error === "no-speech" || error === "aborted") return;
        stop();
        failed(
          error === "not-allowed" || error === "audio-capture"
            ? "Allow the microphone for this page"
            : "This browser can’t turn speech into text",
        );
      };
      // 黙っていると切れるので、つなぎ直す
      ear.onend = () => {
        if (on) {
          before = area.value;
          ear.start();
        }
      };
      ear.start();
      return stop;
    }
  : null;
