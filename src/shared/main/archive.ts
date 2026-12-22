import type { UnzipFileInfo, Unzipped, Zippable } from "fflate";

let p: Promise<typeof import("fflate")> | null = null;
const load = () => (p ??= import("fflate"));
export async function unzipAsync(
  data: Uint8Array,
  filter?: (f: UnzipFileInfo) => boolean,
): Promise<Unzipped> {
  const { unzip } = await load();
  return new Promise((res, rej) => {
    const cb = (e: Error | null, f: Unzipped) => (e ? rej(e) : res(f));
    if (filter) unzip(data, { filter }, cb);
    else unzip(data, cb);
  });
}
export async function zipAsync(
  data: Zippable,
  o: { level?: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 } = {},
): Promise<Uint8Array> {
  const { zip } = await load();
  return new Promise((res, rej) =>
    zip(data, o, (e, out) => (e ? rej(e) : res(out))),
  );
}
