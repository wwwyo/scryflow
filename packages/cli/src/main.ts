import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { basename, extname, resolve } from "node:path";
import { parseArgs } from "node:util";
import {
  checkoutOf,
  openStore,
  rootsBelow,
  userOf,
  type Attachment,
  type Comment,
  type CommentStore,
  type Locator,
  type Reply,
} from "./comments.ts";
import { Misuse, Refusal } from "./fail.ts";
import { render } from "./render.ts";
import { run } from "./run.ts";

const HELP = `Usage: scryflow <command> [options]

  comments                      List the open comments, the ones written on this branch first
                                  --branch <name>  only the comments written on that branch
  comments reply <id> "<text>"  Reply to a comment. It stays open
                                  --attach <file>  add a file, such as an image. Repeatable
  comments resolve <id>...      Resolve comments
  run [<ref>...]                Run the flows in Chrome and say which screens fail. All flows without a ref
                                  --url <origin>  the running app, such as http://localhost:5173. Required
                                  --size <size>   phone, tablet, desktop (default) or <width>x<height>
                                  --theme <theme> light (default) or dark

  render <ref>                  Write a PNG of one screen, as the app shows it, and print where it is
                                  --url, --size, --theme  as for run
                                  --comment <id>  in place of <ref>: the screen of that comment, in the size and theme
                                                  it was written in, and a PNG of each element it points at

  --json         Print JSON
  --root <dir>   The project (default: the current directory)

  An id can be shortened to its first characters, as long as only one comment starts with them.`;

const { values: opt, positionals } = (() => {
  try {
    return parseArgs({
      allowPositionals: true,
      options: {
        json: { type: "boolean" },
        root: { type: "string" },
        branch: { type: "string" },
        attach: { type: "string", multiple: true },
        url: { type: "string" },
        comment: { type: "string" },
        size: { type: "string" },
        theme: { type: "string" },
        help: { type: "boolean", short: "h" },
      },
    });
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(2);
  }
})();
const [command, ...rest] = positionals;
const root = resolve(opt.root ?? ".");

const print = (value: unknown) => console.log(JSON.stringify(value, null, 2));
let opened: CommentStore | undefined;
const store = () => (opened ??= openStore(root));
const located = (attachments: Attachment[]) =>
  attachments.map((x) => ({ ...x, path: store().fileOf(x.id) }));
const told = (comment: Comment) => ({
  ...comment,
  attachments: located(comment.attachments),
  replies: comment.replies.map((reply) => ({
    ...reply,
    attachments: located(reply.attachments),
  })),
});

function pick(all: Comment[], given: string): Comment {
  const exact = all.filter(({ id }) => id === given);
  const found = exact.length
    ? exact
    : all.filter(({ id }) => id.startsWith(given));
  const [one, more] = found;
  if (!one) throw new Refusal(`No comment ${given}`);
  if (more)
    throw new Refusal(
      `${given} matches ${found.length} comments: ${found.map(({ id }) => id).join(", ")}`,
    );
  return one;
}

const indented = (text: string) => text.replace(/^/gm, "  ");
const said = (locator: Locator) =>
  locator.by === "role"
    ? `${locator.role} “${locator.name}”`
    : `${locator.by} “${locator.text}”`;
function shown(comment: Comment): string {
  const { id, userId, body, ref, file, env, elements, attachments, replies } =
    told(comment);
  const where = [
    file,
    [env?.size, env?.theme].filter(Boolean).join(", "),
    env?.branch && `${env.branch}${env.commit ? `@${env.commit}` : ""}`,
    env?.url,
    userId,
  ].filter(Boolean);
  const files = (all: typeof attachments) =>
    all.map(({ name, path }) => indented(`+ ${name}  ${path}`));
  return [
    `${id.slice(0, 8)}  ${ref ?? "(not on a flow)"}`,
    ...(where.length ? [`          ${where.join("  ")}`] : []),
    indented(body),
    ...files(attachments),
    ...elements.map(({ page, label, html, locator }) =>
      indented(
        `↳ ${page}  ${locator ? said(locator) : label || html.split("\n")[0]}`,
      ),
    ),
    ...replies.flatMap((reply) => [
      indented(`${reply.by}: ${reply.body}`),
      ...files(reply.attachments).map(indented),
    ]),
  ].join("\n");
}

const TYPES: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
};
async function attached(path: string): Promise<Attachment> {
  if (!existsSync(path)) throw new Refusal(`No file ${path}`);
  return store().attach(
    basename(path),
    TYPES[extname(path).toLowerCase()] ?? "application/octet-stream",
    readFileSync(path),
  );
}

async function comments() {
  const all = await store().list();
  const below = all.length ? [] : rootsBelow(root);
  if (below.length)
    throw new Refusal(
      `No comments in ${root}, but there are some under ${below.join(", ")}. Pass --root <dir>`,
    );
  const [action, ...args] = rest;
  if (action === "reply") {
    const [given, ...words] = args;
    const body = words.join(" ").trim();
    if (!given || !body)
      throw new Misuse('Missing id or text: comments reply <id> "<text>"');
    const { id } = pick(all, given);
    const userId = userOf(root);
    const reply: Reply = {
      id: randomUUID(),
      ...(userId && { userId }),
      by: "agent",
      createdAt: new Date().toISOString(),
      body,
      attachments: await Promise.all((opt.attach ?? []).map(attached)),
    };
    await store().apply({ kind: "reply", id, reply });
    if (opt.json) print({ ...reply, attachments: located(reply.attachments) });
    else console.log(`Replied to ${id}`);
    return;
  }
  if (action === "resolve") {
    if (!args.length) throw new Misuse("Missing id: comments resolve <id>...");
    const ids = args.map((given) => pick(all, given).id);
    for (const id of ids)
      await store().apply({ kind: "resolve", id, resolved: true });
    if (opt.json) print({ resolved: ids });
    else console.log(`Resolved ${ids.join(", ")}`);
    return;
  }
  if (action)
    throw new Misuse(
      `Unknown: comments ${action}. Use comments, comments reply or comments resolve`,
    );
  const here = checkoutOf(root).branch;
  const open = all
    .filter(({ resolved }) => !resolved)
    .filter(({ env }) => !opt.branch || env?.branch === opt.branch)
    .sort(
      (a, b) => Number(b.env?.branch === here) - Number(a.env?.branch === here),
    );
  if (opt.json) print(open.map(told));
  else console.log(open.map(shown).join("\n\n") || "No open comments");
}

const commands: Record<string, () => Promise<void>> = {
  comments,
  run: async () => {
    if (!(await run(rest, opt))) process.exitCode = 1;
  },
  render: rendered,
};
async function rendered() {
  if (rest.length > 1)
    throw new Misuse("render takes one screen: render <ref>");
  const comment =
    opt.comment === undefined
      ? undefined
      : pick(await store().list(), opt.comment);
  const written = comment?.env?.branch;
  const { branch } = checkoutOf(root);
  if (written && branch && written !== branch)
    console.error(
      `This comment was written on ${written}, and this checkout is on ${branch}`,
    );
  const made = await render(rest[0], opt, comment);
  if (made.why !== undefined) console.error(`This screen fails: ${made.why}`);
  for (const { label, file } of made.elements)
    if (!file) console.error(`Not on the screen now: ${label}`);
  if (opt.json) print(made);
  else
    console.log(
      [made.file, ...made.elements.flatMap(({ file }) => file ?? [])].join(
        "\n",
      ),
    );
}

const asked =
  command !== undefined && Object.hasOwn(commands, command)
    ? commands[command]
    : undefined;
if (opt.help || !command) console.log(HELP);
else if (!asked) {
  console.error(`Unknown command: ${command}\n\n${HELP}`);
  process.exitCode = 2;
} else
  try {
    await asked();
  } catch (error) {
    console.error(error instanceof Refusal ? error.message : error);
    process.exitCode = error instanceof Misuse ? 2 : 1;
  }
