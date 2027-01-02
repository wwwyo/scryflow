export const refOf = (names: readonly string[]) =>
  names.map((name) => name.replace(/[%/]/g, encodeURIComponent)).join("/");
