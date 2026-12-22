import type { Language } from "@shared/types/index.ts";

const MS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
const mi = (s: string) =>
  MS.findIndex((m) => m.toLowerCase() === s.slice(0, 3).toLowerCase()) + 1;
function parse(s: string): [number, number, number] | null {
  const a = s.match(
    /^(\d{4})(?:\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日|-(\d{1,2})-(\d{1,2}))$/,
  );
  if (a) return [+a[1], +(a[2] ?? a[4]), +(a[3] ?? a[5])];
  const b = s.match(/^([A-Za-z]+)\.?\s+(\d{1,2}),?\s+(\d{4})$/);
  if (b) {
    const m = mi(b[1]);
    return m ? [+b[3], m, +b[2]] : null;
  }
  const c = s.match(/^(\d{1,2})\s+([A-Za-z]+)\.?,?\s+(\d{4})$/);
  if (c) {
    const m = mi(c[2]);
    return m ? [+c[3], m, +c[1]] : null;
  }
  return null;
}
export function formatReleaseDate(raw: string, lang: Language): string {
  const s = raw.trim();
  const p = s ? parse(s) : null;
  if (!p) return s;
  const [y, m, d] = p;
  if (m < 1 || m > 12 || d < 1 || d > 31) return s;
  return lang === "zh-cn" ? `${y}年${m}月${d}日` : `${MS[m - 1]} ${d}, ${y}`;
}
