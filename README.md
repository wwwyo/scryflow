<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/wwwyo/scryflow/main/apps/web/public/logo-dark.svg">
    <img src="https://raw.githubusercontent.com/wwwyo/scryflow/main/apps/web/public/logo-light.svg" alt="scryflow" width="220">
  </picture>
</h1>

[日本語](docs/README.ja.md)

See every screen of your running app laid out as user flows, then point at one and say what to change. Your coding agent reads your comments with `scryflow comments`, fixes what they ask and replies. You write user flows with what each screen must do, and the flows run as tests. It runs only under `vite` and `vite preview`, so nothing reaches your build.

This is an early prototype, and the syntax may change.

## QuickStart

```bash
bun add -d scryflow
```

```ts
// vite.config.ts
import { scryflow } from "scryflow/vite";
import { defineConfig } from "vite";

export default defineConfig({ plugins: [scryflow()] });
```

Write a feature in a `*.flow.ts` file, anywhere in the project, like next to its screen. Then start `vite`, and press Overview at the bottom of the page. [examples/web](examples/web) is a complete app.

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
    expect: { // what this screen must do, checked by the test
      "Only the name is asked": ({ screen }) => screen.getByLabel("Name"),
    },
    note: "The price is left out on purpose", // anything else worth knowing
  })
  .todo("Items are sorted by aisle", { expect: "Each shop has its own order" }); // not built yet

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

- **Specs**: `expect` says what a screen must do. Return an element to check that it is visible, or use `sf.expect` for anything else. A plain sentence is shown but not checked.
- **Notes**: `note` says anything else, on a flow or a screen: a sentence, `{ name, text }`, an imported Markdown file, or `{ "text": ({ screen }) => element }` to put it on an element. Take an array for several.
- **Overview**: all flows of a feature at once. Specs and notes sit around the screen, next to their element. Pick a flow on the left to zoom in, and click a document to read it full screen.
- **Features**: `sf.spec(text, { flows })` takes Markdown or a string, and a file can have several.
- **Files**: the folder button at the top right lists every flow file and the Markdown it imports. Pick a file to read it.
- **Other names**: `scryflow({ include: "flows/**/*.scry.ts" })` takes one glob or several, and replaces `**/*.flow.ts`. It never looks in `node_modules`, `dist` or folders that start with `.`.
- **Tests**: press ▶ on a feature to run its flows. A step turns red when its action fails or a spec does not hold. Checks inside `act` run too, but are not shown. From a terminal, `npx scryflow run --url http://localhost:5173` runs them in your Chrome while the dev server is up, and exits with 1 when one fails. `npx scryflow render --url … "<feature>/<flow>/<step>"` writes a PNG of one screen, and `render --comment <id>` the screen a comment is about.
- **Branches**: `from: add.at("The form opens")` starts a flow after that step of another one. A step name that doesn’t exist is a type error.
- **Comments**: press Comment, then a screen, an element, a requirement or a flow, and talk or type. Paste or attach an image to show what you mean. They are kept outside your project, under `~/.local/state/scryflow/`, and every worktree of the repository sees the same ones. Your agent lists them with `npx scryflow comments`, answers with `comments reply` and closes them with `comments resolve`.
- **Screen size and theme**: the button at the top right sets both, for the overview and the app. The theme changes `prefers-color-scheme` and `color-scheme`, not a switch of your own.
- **Keys**: Alt+V switches between the app and the overview, Alt+C comments, Alt+R opens the left pane.
- **Mocks**: `browser.route()` replaces an API response. The other functions are in [types/index.d.ts](packages/web/types/index.d.ts).
- **Without Vite's server**: pass requests under `/__scryflow/` to `scryflowServer(root, { include })` from `scryflow/server`, and pass your HTML through `inject()`.

## Before you use it

- Flows start with empty storage and never touch yours. Cookies and APIs are real, so writes are sent only when you press ▶ or run `scryflow run` or `render`.
- Captured screens stay in your browser's IndexedDB.
- Speech uses the browser's own recognition. Chrome sends the audio to Google.
- `scryflow run` and `render` need the app to be running and Chrome, Chromium or Edge on the machine. Set `CHROME_PATH` when it isn’t found.

## License

[MIT](LICENSE). Licenses of the bundled packages are in `dist/THIRD-PARTY-NOTICES.md`.
