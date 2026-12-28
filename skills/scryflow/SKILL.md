---
name: scryflow
description: Write what a feature is for and its user flows (`specs/*.md`, `specs/*.flow.ts`), run them, and act on the comments people leave on the running app. Use in a project that has scryflow when adding or changing a feature, a screen or its requirements, or when asked to look at the comments.
---

# scryflow

A feature is `specs/<feature>.md`, what it is for and must do, and `specs/<feature>.flow.ts`, the steps people take. People read them as an overview of the app's screens, and the same file runs as the test.

```md
# Never forget an item

Get everything on the list, every time.

- Adding takes only a name
- Say why nothing was saved
```

```ts
import { sf } from "scryflow";
import text from "./shopping.md";

const add = sf
  .flow("Add an item")
  .step("The list opens", {
    act: ({ app }) => app.open("/"),
  })
  .step("The form opens", {
    act: ({ screen }) => screen.getByRole("link", "Add").click(),
    spec: {
      "Adding takes only a name": ({ screen }) => screen.getByLabel("Name"),
    },
  })
  .todo("Items are sorted by aisle");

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
- The Markdown stands on its own: why the feature exists, every requirement, one per list item, and what was decided. People see nothing else beside the flow.
- `spec` in a step says which element meets a requirement on that screen. Copy the list item word for word, so pointing at it highlights the element. Choose the whole card, not its label.
- `spec` passes when the element is visible. Add `filter({ hasText })`, a string or a RegExp, when it is there before it has its content.
- Check details that are not requirements with `sf.expect` inside `act`.
- Storage starts empty in every flow. Cookies and APIs are real, so replace answers that change with `browser.route()` before `app.open()`.
- To share a flow between files, `export` it and import it by the same name.

## Change a feature

1. Add each new screen with `.todo`, write what was decided in the Markdown, and let the person look at them in Overview.
2. Build it, turn each `.todo` into a `.step`, and give the elements their `spec`.
3. Run the type check. Then open the dev server in a browser, press the Overview button, choose the Tests radio, and press `Run <feature>`. Every flow must show the image named Passed, not Failed. The tool is in a shadow root.

## Answer the comments

They are in `.scryflow/comments.json`. `screen` names the feature, the flow and, when it is about one screen, the step. The names are from when it was written, so go by `file` when one has changed. `places` are the elements it points at, if any.

Fix what it asks and run the feature. If the app already does it, add the requirement and the `spec` that shows so. Then add `{ "by": "agent", "text": "…" }` to its `replies` (create the list if there is none), and set `"done": true`. The app writes to this file too, so read it again right before you write, and change only those two fields.
