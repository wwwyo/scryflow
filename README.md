# specflow

[日本語](docs/README.ja.md)

See every screen of your running app laid out as user flows, then point at one and say what to change. Your comments go to a file your coding agent reads. Flows are written like E2E tests, and each `test` becomes one screen. It runs only under `vite` and `vite preview`, so nothing reaches your build.

This is an early prototype, and the syntax may change.

## QuickStart

```bash
bun add -d https://github.com/wwwyo/specflow/releases/download/v0.1.0/specflow-0.1.0.tgz
```

```ts
// vite.config.ts
import { specflow } from "specflow/vite";
import { defineConfig } from "vite";

export default defineConfig({ plugins: [specflow()] });
```

Write a flow in `tests/shopping.e2e.ts`, start `vite`, and press Overview at the bottom of the page. [example](example) is a complete app.

```ts
import { describe, expect, test } from "specflow/test";

describe("Never forget an item", () => {              // feature: what the user wants to do
  describe("Add an item", () => {                     // flow: crosses as many pages as it needs
    test("The list opens", async ({ app }) => {       // screen
      await app.open("/");
    });
    test("The form opens", async ({ screen }) => {    // continues from the screen above
      await screen.getByRole("link", "Add").click();
      await expect(screen.getByLabel("Name"), "add").toBeVisible(); // meets the requirement "add"
    });
    test.todo("Items are sorted by aisle");           // not built yet
  });
});
```

## Usage

- **Requirements**: write them next to the test in `tests/shopping.md`. The file is shown to the left of the flow, and beside the app once you open a screen. Point at a line such as `- add: Adding takes only a name` to highlight the element whose `expect` names it.
- **Tests**: press ▶ on a feature to run its flows. What fails turns red.
- **Comments**: press Comment, then a screen, an element, a requirement or a test case, and talk or type. They are kept in `.specflow/comments.json`, which is not committed. An agent replies with `"replies": [{ "by": "agent", "text": "…" }]` and closes one with `"done": true`.
- **Screen size and theme**: the button at the top right sets both, for the overview and the app. The theme changes `prefers-color-scheme` and `color-scheme`, not a switch of your own.
- **Keys**: Alt+V switches between the app and the overview, Alt+C comments, Alt+R opens the left pane.
- **Mocks**: `browser.route()` replaces an API response. The other functions are in [types/test.d.ts](types/test.d.ts).
- **Without Vite's server**: pass requests under `/__specflow/` to `specflowServer()` from `specflow/server`, and pass your HTML through `inject()`.

## Before you use it

- Flows start with empty storage and never touch yours. Cookies and APIs are real, so writes are sent only when you press ▶.
- Captured screens stay in your browser's IndexedDB.
- Speech uses the browser's own recognition. Chrome sends the audio to Google.
- There is no way to run the flows in CI yet.

## License

[MIT](LICENSE). Licenses of the bundled packages are in `dist/THIRD-PARTY-NOTICES.md`.
