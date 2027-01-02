# apps/web

scryflow が deploy して動かす HP と画面。裏側の route もここに足す。

- format と lint は repo の root で `bun fmt`・`bun lint` を打つ。Void の文書にある `vp check`・`vp lint`・`vp fmt` は使わない
- 型検査は `bun run check`。手元で開くのは `bun run dev`
- deploy と `void connect` は owner がする

<!--injected-by-void-v1.20.1-->
## Void

- This project uses [Void](https://void.cloud), a full-stack Vite framework for Cloudflare Workers with file-based API routing, server-rendered pages, and typed backend services.
- Use Void's CLI and typed APIs. Before working with Void, read the relevant Markdown docs in `node_modules/void/docs/`; start with `guide/quickstart.md` for setup and `reference/cli.md` for commands.

<!--/injected-by-void-->
