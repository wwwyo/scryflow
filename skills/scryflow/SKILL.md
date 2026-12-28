---
name: scryflow
description: Write the specs and user flows of a feature (`*.flow.ts` and the Markdown it imports), run them, and act on the comments people leave on the running app. Use in a project that has scryflow when adding or changing a feature, a screen or its requirements, or when asked to look at the comments.
---

# scryflow

A feature is a `<feature>.flow.ts`, found anywhere in the project: the steps people take, with what each flow and screen must do. People read it as an overview of the app's screens, and the same file runs as the test.

```ts
import { sf } from "scryflow";
import text from "./shopping.md"; // what the feature is for

const add = sf
  .flow("Add an item", { spec: "Adding takes only a name" })
  .step("The list opens", {
    act: ({ app }) => app.open("/"),
  })
  .step("The form opens", {
    act: ({ screen }) => screen.getByRole("link", "Add").click(),
    spec: {
      "Only the name is asked": ({ screen }) => screen.getByLabel("Name"),
    },
  })
  .todo("Items are sorted by aisle", { spec: "Each shop has its own order" });

const refuse = sf
  .flow("Refuse an empty name", { from: add.at("The form opens") })
  .step("The reason shows", {
    act: ({ screen }) => screen.getByRole("button", "Save").click(),
    spec: {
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
- Unless the person says where a spec goes, write it where it holds: in the step when it is about that screen, in the flow when it is about the whole flow. Write each one in one place only.
- `spec` takes one or an array of: a sentence, `{ name, text }`, an imported Markdown file, or, in a step, `{ "sentence": element }`. Unnamed sentences share one sheet named after the flow, so name a text that has its own subject. Use a Markdown file when the person asks for one or it needs headings and tables.
- `sf.spec(text, { flows })` is the feature. `text` is Markdown, `{ name, text }` or a string: its name, and why it exists. A file can export several.
- Give a step's spec its element whenever the screen shows it. Choose the whole card, not its label. It passes when the element is visible. Add `filter({ hasText })`, a string or a RegExp, when it is there before it has its content.
- Check details that are not requirements with `sf.expect` inside `act`.
- Storage starts empty in every flow. Cookies and APIs are real, so replace answers that change with `browser.route()` before `app.open()`.
- To share a flow between files, `export` it and import it by the same name.

## Change a feature

1. Add each new screen with `.todo`, give it the `spec` that was decided, and let the person look at them in Overview.
2. Build it, turn each `.todo` into a `.step`, and give each `spec` its element.
3. Run the type check. Then open the dev server in a browser, press the Overview button, choose the Tests radio, and press `Run <feature>`. Every flow must show the image named Passed, not Failed. The tool is in a shadow root.

## Answer the comments

They are in `.scryflow/comments.json`. `screen` names the feature, the flow and, when it is about one screen, the step. The names are from when it was written, so go by `file` when one has changed. `places` are the elements it points at, if any.

Fix what it asks and run the feature. If the app already does it, add the `spec` that shows so. Then add `{ "by": "agent", "text": "…" }` to its `replies` (create the list if there is none), and set `"done": true`. The app writes to this file too, so read it again right before you write, and change only those two fields.
