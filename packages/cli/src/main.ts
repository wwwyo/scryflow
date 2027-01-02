import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { checkoutOf, openStore, type Comment, type Reply } from "./comments.ts";
import { Misuse, Refusal } from "./fail.ts";
import { refOf } from "./ref.ts";

const HELP = `Usage: scryflow <command> [options]

  comments                      List the open comments, the ones written on this branch first
                                  --branch <name>  only the comments written on that branch
  comments reply <id> "<text>"  Reply to a comment. It stays open
  comments resolve <id>...      Resolve comments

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
const told = (comment: Comment) => ({
  ...comment,
  ref: comment.screen ? refOf(comment.screen) : null,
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
function shown(comment: Comment): string {
  const { id, text, file, look, env, places, replies, ref } = told(comment);
  const where = [
    file,
    [look?.size, look?.theme].filter(Boolean).join(", "),
    env?.branch && `${env.branch}${env.commit ? `@${env.commit}` : ""}`,
    env?.url,
  ].filter(Boolean);
  return [
    `${id.slice(0, 8)}  ${ref ?? "(not on a flow)"}`,
    ...(where.length ? [`          ${where.join("  ")}`] : []),
    indented(text),
    ...places.map(({ page, label, html }) =>
      indented(`↳ ${page}  ${label || html.split("\n")[0]}`),
    ),
    ...replies.map(({ by, text: said }) => indented(`${by}: ${said}`)),
  ].join("\n");
}

async function comments() {
  const store = openStore(root);
  const all = await store.list();
  const [action, ...args] = rest;
  if (action === "reply") {
    const [given, ...words] = args;
    const text = words.join(" ").trim();
    if (!given || !text)
      throw new Misuse('Missing id or text: comments reply <id> "<text>"');
    const { id } = pick(all, given);
    const reply: Reply = {
      id: randomUUID(),
      by: "agent",
      text,
      createdAt: new Date().toISOString(),
    };
    await store.apply({ kind: "reply", id, reply });
    if (opt.json) print(reply);
    else console.log(`Replied to ${id}`);
    return;
  }
  if (action === "resolve") {
    if (!args.length) throw new Misuse("Missing id: comments resolve <id>...");
    const ids = args.map((given) => pick(all, given).id);
    for (const id of ids)
      await store.apply({ kind: "resolve", id, resolved: true });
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

const commands: Record<string, () => Promise<void>> = { comments };
const run = command === undefined ? undefined : commands[command];
if (opt.help || !command) console.log(HELP);
else if (!run) {
  console.error(`Unknown command: ${command}\n\n${HELP}`);
  process.exitCode = 2;
} else
  try {
    await run();
  } catch (error) {
    console.error(error instanceof Refusal ? error.message : error);
    process.exitCode = error instanceof Misuse ? 2 : 1;
  }
