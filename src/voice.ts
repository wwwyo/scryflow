// 話した言葉を、書いている欄に入れる。ブラウザの音声認識（SpeechRecognition）を使う。

interface Heard extends Event { results: ArrayLike<ArrayLike<{ transcript: string }>> }
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  processLocally?: boolean;
  onresult: ((e: Heard) => void) | null;
  onerror: ((e: Event & { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  abort(): void;
}
interface Recognizer { new(): Recognition; available?(options: { langs: string[]; processLocally: boolean }): Promise<string> }
declare global { interface Window { SpeechRecognition?: Recognizer; webkitSpeechRecognition?: Recognizer } }

const Recognizer = window.SpeechRecognition ?? window.webkitSpeechRecognition;
/** 使えないブラウザでは null */
export const listen = Recognizer ? (area: HTMLTextAreaElement, failed: (why: string) => void) => {
  const ear = new Recognizer();
  const lang = navigator.language;
  Object.assign(ear, { lang, continuous: true, interimResults: true });
  let on = true;
  /** 聞き始める前の文と、もう欄に入れた言葉の数 */
  let [before, used, count] = [area.value, 0, 0];
  const keep = () => { [before, used] = [area.value, count]; };
  const stop = () => { on = false; area.removeEventListener("input", keep); ear.abort(); };
  // 手で直したら、そこから続ける
  area.addEventListener("input", keep);
  ear.onresult = ({ results }) => {
    if (!on) return;
    count = results.length;
    area.value = before + Array.from(results).slice(used).map((x) => x[0]?.transcript ?? "").join("");
  };
  ear.onerror = ({ error }) => {
    if (!on || error === "no-speech" || error === "aborted") return;
    stop();
    failed(error === "not-allowed" || error === "audio-capture" ? "Allow the microphone for this page" : "This browser can’t turn speech into text");
  };
  // 黙っていると切れるので、つなぎ直す
  ear.onend = () => { if (on) { count = 0; keep(); ear.start(); } };
  void (async () => {
    // 言語の用意が済んでいれば、音声を外へ送らずこの端末で聞き取る
    if (await Recognizer.available?.({ langs: [lang], processLocally: true }).catch(() => null) === "available") ear.processLocally = true;
    if (on) ear.start();
  })();
  return stop;
} : null;
