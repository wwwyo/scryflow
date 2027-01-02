declare module "*.md" {
  const text: import("./index.js").Markdown;
  export default text;
}
