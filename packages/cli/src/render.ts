import { mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Comment } from "./comments.ts";
import { Misuse, Refusal } from "./fail.ts";
import { SIZES, THEMES, type Look } from "./kit.ts";
import { namesOf } from "./ref.ts";
import { indented, lookOf, withKit, type LookOptions } from "./run.ts";

export interface Rendered {
  ref: string;
  size: Look["size"];
  theme: Look["theme"];
  /** 画面の PNG */
  file: string;
  /** その画面が落ちていれば、理由 */
  why?: string;
  /** コメントが指した要素ごとの PNG。今の画面に無い要素は file が無い */
  elements: { label: string; file?: string }[];
}

const oneOf = <T extends string>(all: readonly T[], x: unknown) =>
  all.find((each) => each === x);

/** 画面を PNG に書く。comment を渡すと、書いた時の見た目で撮り、指した要素も切り出す */
export async function render(
  ref: string | undefined,
  opt: LookOptions,
  comment?: Comment,
): Promise<Rendered> {
  const usage = "render <ref> | render --comment <id>";
  if (comment ? ref !== undefined : ref === undefined)
    throw new Misuse(`Pass a screen or --comment, not both: ${usage}`);
  const screen = comment ? comment.ref : ref;
  if (screen === undefined)
    throw new Refusal("That comment isn’t on a screen of a flow");
  const look = lookOf(opt, {
    size: oneOf(SIZES, comment?.env?.size),
    theme: oneOf(THEMES, comment?.env?.theme),
  });
  return withKit(opt.url, usage, async (kit, tab) => {
    const flows = await kit("flows");
    if (!flows.some(({ screens }) => screens.includes(screen)))
      throw new Refusal(
        `No screen ${screen}. There are:\n${indented(flows.flatMap((x) => x.screens).join("\n"), "  ")}`,
      );
    const { box, why } = await kit("hold", screen, look);
    await tab.fit(box);
    const folder = join(tmpdir(), "scryflow");
    mkdirSync(folder, { recursive: true });
    const name = namesOf(screen)
      .map((x) => x.replace(/[\\/:*?"<>|\s]+/g, "_"))
      .join("-");
    const written = async (at: typeof box, tail: string) => {
      const file = join(
        folder,
        `${name}.${look.size}.${look.theme}${tail}.png`,
      );
      writeFileSync(file, await tab.shoot(at));
      return file;
    };
    const file = await written(box, "");
    const elements: Rendered["elements"] = [];
    for (const [i, element] of (comment?.elements ?? []).entries()) {
      if (!element.at.length) continue;
      const at = await kit("locate", element);
      // 画面からはみ出た所は撮れない
      const x = Math.max(at?.x ?? 0, box.x);
      const y = Math.max(at?.y ?? 0, box.y);
      const width = Math.min(at ? at.x + at.width : 0, box.x + box.width) - x;
      const height =
        Math.min(at ? at.y + at.height : 0, box.y + box.height) - y;
      elements.push({
        label: element.label,
        ...(at &&
          width > 0 &&
          height > 0 && {
            file: await written({ x, y, width, height }, `.${i + 1}`),
          }),
      });
    }
    return {
      ref: screen,
      ...look,
      file,
      ...(why !== undefined && { why }),
      elements,
    };
  });
}
