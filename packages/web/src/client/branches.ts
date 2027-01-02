// ファイルの path の一覧を、フォルダの木にする。
export interface Branch {
  name: string;
  path: string;
  /** フォルダの中身 */ inside?: Branch[];
}
/** フォルダを先に、名前の順で並べる */
export function branches(paths: string[], at = ""): Branch[] {
  const inside = Map.groupBy(
    paths,
    (path) => path.slice(at.length).split("/")[0] ?? "",
  );
  const made = [...inside].map(([name, own]): Branch => {
    const path = at + name;
    return own.includes(path)
      ? { name, path }
      : { name, path: `${path}/`, inside: branches(own, `${path}/`) };
  });
  return made.sort(
    (a, b) =>
      Number(Boolean(b.inside)) - Number(Boolean(a.inside)) ||
      a.name.localeCompare(b.name),
  );
}
