export interface Branch {
  name: string;
  path: string;
  inside?: Branch[];
}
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
