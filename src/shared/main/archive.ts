import type { UnzipFileInfo, Unzipped, Zippable } from "fflate";

let fflatePromise: Promise<typeof import("fflate")> | null = null;

function loadFflate(): Promise<typeof import("fflate")> {
  if (!fflatePromise) fflatePromise = import("fflate");
  return fflatePromise;
}

export async function unzipAsync(
  data: Uint8Array,
  filter?: (file: UnzipFileInfo) => boolean,
): Promise<Unzipped> {
  const { unzip } = await loadFflate();
  return new Promise((resolve, reject) => {
    const cb = (err: Error | null, files: Unzipped) => {
      if (err) reject(err);
      else resolve(files);
    };
    if (filter) unzip(data, { filter }, cb);
    else unzip(data, cb);
  });
}

export async function zipAsync(
  data: Zippable,
  opts: { level?: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 } = {},
): Promise<Uint8Array> {
  const { zip } = await loadFflate();
  return new Promise((resolve, reject) => {
    zip(data, opts, (err, compressed) => {
      if (err) reject(err);
      else resolve(compressed);
    });
  });
}
