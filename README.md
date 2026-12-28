# scryflow

[日本語](docs/README.ja.md)

See every screen of your running app laid out as user flows, then point at one and say what to change. Your comments go to a file your coding agent reads. You write what the feature must do in Markdown and its screens as flows, and the flows run as tests. It runs only under `vite` and `vite preview`, so nothing reaches your build.

This is an early prototype, and the syntax may change.

## QuickStart

```bash
bun add -d https://github.com/wwwyo/scryflow/releases/download/v0.2.0/scryflow-0.2.0.tgz
```

```ts
// vite.config.ts
import { scryflow } from "scryflow/vite";
import { defineConfig } from "vite";

export default defineConfig({ plugins: [scryflow()] });
```

Write what the feature is for in `specs/shopping.md` and its steps in `specs/shopping.flow.ts`. Then start `vite`, and press Overview at the bottom of the page. [example](example) is a complete app.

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
  .flow("Add an item") // crosses as many pages as it needs
  .step("The list opens", {
    act: ({ app }) => app.open("/"),
  })
  .step("The form opens", {
    act: ({ screen }) => screen.getByRole("link", "Add").click(),
    spec: { // where the screen meets a line of the Markdown
      "Adding takes only a name": ({ screen }) => screen.getByLabel("Name"),
    },
  })
  .todo("Items are sorted by aisle"); // not built yet

const refuse = sf
  .flow("Refuse an empty name", { from: add.at("The form opens") })
  .step("The reason shows", {
    act: ({ screen }) => screen.getByRole("button", "Save").click(),
  });

export const shopping = sf.spec(text, { flows: [add, refuse] });
```

## Teach your agent

The package has a [skill](skills/scryflow/SKILL.md) that tells a coding agent how to write the flows, run them and answer the comments. Link it, so it always matches the version you installed:

```bash
mkdir -p .claude/skills
ln -s ../../node_modules/scryflow/skills/scryflow .claude/skills/scryflow
```

Agents that read `.agents/skills` take the same link there.

## Usage

- **Requirements**: the Markdown is shown to the left of the flow, and beside the app once you open a screen. Point at a line to highlight the element whose `spec` has the same words.
- **Files**: the folder button at the top right lists everything in `specs/`. Pick a file to read it.
- **Tests**: press ▶ on a feature to run its flows. A step turns red when its action fails or an element with a spec is gone. Check finer details with `sf.expect` inside `act`.
- **Branches**: `from: add.at("The form opens")` starts a flow after that step of another one. A step name that doesn’t exist is a type error.
- **Comments**: press Comment, then a screen, an element, a requirement or a flow, and talk or type. They are kept in `.scryflow/comments.json`, which is not committed.
- **Screen size and theme**: the button at the top right sets both, for the overview and the app. The theme changes `prefers-color-scheme` and `color-scheme`, not a switch of your own.
- **Keys**: Alt+V switches between the app and the overview, Alt+C comments, Alt+R opens the left pane.
- **Mocks**: `browser.route()` replaces an API response. The other functions are in [types/index.d.ts](types/index.d.ts).
- **Without Vite's server**: pass requests under `/__scryflow/` to `scryflowServer()` from `scryflow/server`, and pass your HTML through `inject()`.

## Before you use it

- Flows start with empty storage and never touch yours. Cookies and APIs are real, so writes are sent only when you press ▶.
- Captured screens stay in your browser's IndexedDB.
- Speech uses the browser's own recognition. Chrome sends the audio to Google.
- There is no way to run the flows in CI yet.

## License

[MIT](LICENSE). Licenses of the bundled packages are in `dist/THIRD-PARTY-NOTICES.md`.
