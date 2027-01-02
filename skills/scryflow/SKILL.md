---
name: scryflow
description: Write the specs and user flows of a feature (`*.flow.ts` and the Markdown it imports), run them, and act on the comments people leave on the running app. Use in a project that has scryflow when adding or changing a feature, a screen or its requirements, or when asked to look at the comments.
---

# scryflow

A feature is a `<feature>.flow.ts`, found anywhere in the project: the steps people take, with what each screen must do. When `vite.config.ts` passes `include` to `scryflow()`, name and place the file so that one of those globs matches it. People read it as an overview of the app's screens, and the same file runs as the test.

```ts
import { sf } from "scryflow";
import text from "./shopping.md"; // what the feature is for

const add = sf
  .flow("Add an item", { note: "Used one-handed, in the shop" })
  .step("The list opens", {
    act: ({ app }) => app.open("/"),
  })
  .step("The form opens", {
    act: ({ screen }) => screen.getByRole("link", "Add").click(),
    expect: {
      "Only the name is asked": ({ screen }) => screen.getByLabel("Name"),
    },
    note: "The price is left out on purpose",
  })
  .todo("Items are sorted by aisle", { expect: "Each shop has its own order" });

const refuse = sf
  .flow("Refuse an empty name", { from: add.at("The form opens") })
  .step("The reason shows", {
    act: ({ screen }) => screen.getByRole("button", "Save").click(),
    expect: {
      "Say why nothing was saved": ({ screen }) =>
        screen.getByRole("alert").filter({ hasText: "Enter a name" }),
    },
  });

export const shopping = sf.spec(text, { flows: [add, refuse] });
```

Every function and its defaults are in `node_modules/scryflow/types/index.d.ts`.

## Write

- Name features, flows and steps in the language of the people who read them. A feature is something they want to get done, and may cross many pages. A step says what the screen shows after `act`.
- Put a new file where the project already keeps its flows, or next to the screen when there are none.
- `expect` holds what the screen must do, each written once, on the step it is about. `note` holds anything else worth knowing, on the step or, when it is about the whole flow, on the flow.
- Give each `expect` its check: return the element, or use `sf.expect` when being visible does not prove the sentence. Choose the whole card, not its label. Add `filter({ hasText })` when it is there before it has its content.
- `note` takes one or an array of: a sentence, `{ name, text }`, an imported Markdown file, or `{ "sentence": ({ screen }) => element }` when it is about an element. Use a Markdown file when the person asks for one or it needs headings and tables.
- `sf.spec(text, { flows })` is the feature. `text` is Markdown, `{ name, text }` or a string: its name, and why it exists. A file can export several.
- Checks inside `act` run but are not shown. Keep them for details nobody has to read.
- Storage starts empty in every flow. Cookies and APIs are real, so replace answers that change with `browser.route()` before `app.open()`.
- To share a flow between files, `export` it and import it by the same name.

## Change a feature

1. Add each new screen with `.todo`, give it the `expect` that was decided, and let the person look at them in Overview.
2. Build it, turn each `.todo` into a `.step`, and give each `expect` its check.
3. Run the type check. Then, with the dev server running, run `npx scryflow run --url <its origin>` (`bunx` in a Bun project). It runs every flow in Chrome and exits with 1 when a screen fails, naming the screen and the reason. Pass the name of a feature or of a flow, such as `"<feature>/<flow>"`, to run only those, and `--json` to read the result. It sends the writes the flows make, and it does not start the dev server for you. To look at a screen, `npx scryflow render --url <its origin> "<feature>/<flow>/<step>"` writes a PNG of it and prints the path. `--size phone` and `--theme dark` change how it is shown.

## Answer the comments

`npx scryflow comments --json` lists the open ones (`bunx` in a Bun project). Run every `scryflow` command in the folder that holds the Vite config, or pass `--root <dir>`. `ref` names the feature, the flow and, when it is about one screen, the step. The names are from when it was written, so go by `file` when one has changed. `elements` are the elements it points at, if any: `locator` is how a flow would find one, such as a role and its name, and `html` is how it starts. `env` says the screen size, the theme, the branch and the commit it was written on. `attachments` are files added to it, each with a `path` you can open.

To see what a comment is about, `npx scryflow render --url <the dev server's origin> --comment <id>` writes a PNG of its screen, in the size and theme it was written in, and one of each element it points at.

Fix what it asks and run the feature. If the app already does it, add the `expect` that shows so. If it asks to write something down, add a `note`. Then say what you did with `npx scryflow comments reply <id> "<text>"`, adding `--attach <file>` to show an image, and close it with `npx scryflow comments resolve <id>`. An id can be shortened to its first characters.
