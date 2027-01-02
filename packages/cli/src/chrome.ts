import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { Refusal } from "./fail.ts";
import type { Box } from "./kit.ts";

const ON_MAC = [
  "Google Chrome",
  "Chromium",
  "Microsoft Edge",
  "Brave Browser",
].map((name) => `/Applications/${name}.app/Contents/MacOS/${name}`);
const ON_PATH = [
  "google-chrome",
  "chromium",
  "chromium-browser",
  "microsoft-edge",
];
const ON_WINDOWS = [
  "Google/Chrome/Application/chrome.exe",
  "Microsoft/Edge/Application/msedge.exe",
];

function chromePath(): string {
  const { CHROME_PATH, PATH = "" } = process.env;
  if (CHROME_PATH) {
    if (existsSync(CHROME_PATH)) return CHROME_PATH;
    throw new Refusal(`CHROME_PATH is ${CHROME_PATH}, and nothing is there`);
  }
  const found = [
    ...ON_MAC,
    ...PATH.split(delimiter).flatMap((dir) =>
      ON_PATH.map((name) => join(dir, name)),
    ),
    ...[process.env.PROGRAMFILES, process.env["PROGRAMFILES(X86)"]].flatMap(
      (dir) => (dir ? ON_WINDOWS.map((exe) => join(dir, exe)) : []),
    ),
  ].find((path) => existsSync(path));
  if (found) return found;
  throw new Refusal(
    "Couldn’t find Chrome, Chromium or Edge. Set CHROME_PATH to the browser to use",
  );
}

export interface Tab {
  evaluate<T>(expression: string): Promise<T>;
  fit(box: Box): Promise<void>;
  shoot(box: Box): Promise<Buffer>;
  close(): Promise<void>;
}

type Answer = {
  id?: number;
  result?: unknown;
  error?: { message: string };
};
interface Evaluated {
  result: { value?: unknown };
  exceptionDetails?: { text: string; exception?: { description?: string } };
}

export async function openTab(url: string): Promise<Tab> {
  const path = chromePath();
  const profile = mkdtempSync(join(tmpdir(), "scryflow-chrome-"));
  const chrome = spawn(
    path,
    [
      "--headless",
      "--remote-debugging-port=0",
      `--user-data-dir=${profile}`,
      "--no-first-run",
      "--no-default-browser-check",
      ...(process.getuid?.() === 0 ? ["--no-sandbox"] : []),
      "about:blank",
    ],
    { stdio: ["ignore", "ignore", "pipe"] },
  );
  const gone = new Promise<void>((done) => {
    chrome.once("exit", () => done());
    chrome.once("error", () => done());
  });
  const close = async () => {
    chrome.kill();
    await gone;
    rmSync(profile, { recursive: true, force: true, maxRetries: 3 });
  };
  try {
    const address = await new Promise<string>((found, failed) => {
      let said = "";
      chrome.stderr.on("data", (chunk) => {
        said += chunk;
        const [, at] = /DevTools listening on (ws:\S+)/.exec(said) ?? [];
        if (at) found(at);
      });
      const stopped = () =>
        failed(new Refusal(`Chrome didn’t start.\n${said.trim()}`));
      chrome.once("error", stopped);
      chrome.once("exit", stopped);
      setTimeout(stopped, 30_000).unref();
    });
    const socket = new WebSocket(address);
    await new Promise((opened, failed) => {
      socket.addEventListener("open", opened);
      socket.addEventListener("error", () =>
        failed(new Refusal("Couldn’t connect to Chrome")),
      );
    });
    let last = 0;
    const waiting = new Map<number, (answer: Answer) => void>();
    socket.addEventListener("message", ({ data }) => {
      const answer: Answer = JSON.parse(String(data));
      if (typeof answer.id !== "number") return;
      const done = waiting.get(answer.id);
      if (typeof done !== "function") return;
      waiting.delete(answer.id);
      done(answer);
    });
    const LOST = "Chrome stopped before it answered";
    socket.addEventListener("close", () => {
      for (const done of waiting.values()) done({ error: { message: LOST } });
      waiting.clear();
    });
    const send = <T>(method: string, params: object, sessionId?: string) =>
      new Promise<T>((done, failed) => {
        if (socket.readyState !== WebSocket.OPEN) throw new Refusal(LOST);
        const id = ++last;
        waiting.set(id, ({ result, error }) =>
          error ? failed(new Refusal(error.message)) : done(result as T),
        );
        socket.send(
          JSON.stringify({
            id,
            method,
            params,
            ...(sessionId && { sessionId }),
          }),
        );
      });
    const { targetId } = await send<{ targetId: string }>(
      "Target.createTarget",
      { url },
    );
    const { sessionId } = await send<{ sessionId: string }>(
      "Target.attachToTarget",
      { targetId, flatten: true },
    );
    return {
      evaluate: async <T>(expression: string) => {
        const { result, exceptionDetails } = await send<Evaluated>(
          "Runtime.evaluate",
          { expression, awaitPromise: true, returnByValue: true },
          sessionId,
        );
        if (!exceptionDetails) return result.value as T;
        const [why = exceptionDetails.text] = (
          exceptionDetails.exception?.description ?? ""
        ).split("\n");
        throw new Refusal(why.replace(/^Error: /, ""));
      },
      fit: async ({ x, y, width, height }) => {
        await send(
          "Emulation.setDeviceMetricsOverride",
          {
            width: Math.ceil(x + width),
            height: Math.ceil(y + height),
            deviceScaleFactor: 1,
            mobile: false,
          },
          sessionId,
        );
      },
      shoot: async (clip) => {
        const { data } = await send<{ data: string }>(
          "Page.captureScreenshot",
          { format: "png", clip: { ...clip, scale: 1 } },
          sessionId,
        );
        return Buffer.from(data, "base64");
      },
      close: async () => {
        socket.close();
        await close();
      },
    };
  } catch (e) {
    await close();
    throw e;
  }
}
