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
export const listen = Recognizer
  ? (area: HTMLTextAreaElement, failed: (why: string) => void) => {
      const ear = new Recognizer();
      Object.assign(ear, {
        lang: navigator.language,
        continuous: true,
        interimResults: true,
      });
      let on = true;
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
