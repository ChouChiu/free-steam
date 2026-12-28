export function truncateText(text: string, maxChars: number): string {
  const chars = [...text];
  return chars.length <= maxChars
    ? text
    : `${chars.slice(0, maxChars).join("")}…`;
}

const stripVersionPrefix = (raw: string) =>
  raw.trim().replace(/^v/i, "").trim();

interface ParsedSemver {
  major: number;
  minor: number;
  patch: number;
  prerelease: (number | string)[];
}

const SEMVER_EXACT_RE =
  /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/;
const SEMVER_COERCE_RE = /(\d+)(?:\.(\d+))?(?:\.(\d+))?(?:-([0-9A-Za-z.-]+))?/;

function parsePrerelease(raw?: string): (number | string)[] {
  if (!raw) return [];
  return raw
    .split(".")
    .filter(Boolean)
    .map((part) => (/^\d+$/.test(part) ? Number(part) : part));
}

function parseSemver(raw: string): ParsedSemver | null {
  if (!raw) return null;
  const match = SEMVER_EXACT_RE.exec(raw) ?? SEMVER_COERCE_RE.exec(raw);
  if (!match) return null;
  return {
    major: Number(match[1]),
    minor: match[2] ? Number(match[2]) : 0,
    patch: match[3] ? Number(match[3]) : 0,
    prerelease: parsePrerelease(match[4]),
  };
}

function compareSemver(a: ParsedSemver, b: ParsedSemver): number {
  if (a.major !== b.major) return a.major > b.major ? 1 : -1;
  if (a.minor !== b.minor) return a.minor > b.minor ? 1 : -1;
  if (a.patch !== b.patch) return a.patch > b.patch ? 1 : -1;
  const aPre = a.prerelease;
  const bPre = b.prerelease;
  if (!aPre.length && !bPre.length) return 0;
  if (!aPre.length) return 1;
  if (!bPre.length) return -1;
  const len = Math.min(aPre.length, bPre.length);
  for (let i = 0; i < len; i++) {
    const x = aPre[i];
    const y = bPre[i];
    if (x === y) continue;
    const xNum = typeof x === "number";
    const yNum = typeof y === "number";
    if (xNum && yNum) return x > y ? 1 : -1;
    if (xNum !== yNum) return xNum ? -1 : 1;
    return x > y ? 1 : -1;
  }
  return aPre.length === bPre.length ? 0 : aPre.length > bPre.length ? 1 : -1;
}

export function isNewerVersion(
  localVersion: string | null,
  latestVersion: string | null,
): boolean {
  if (!localVersion || !latestVersion) return false;
  const localNorm = stripVersionPrefix(localVersion);
  const latestNorm = stripVersionPrefix(latestVersion);
  if (!localNorm || !latestNorm) return false;
  if (localNorm.startsWith("local (")) return true;

  const latestSemver = parseSemver(latestNorm);
  const localSemver = parseSemver(localNorm);
  return latestSemver && localSemver
    ? compareSemver(latestSemver, localSemver) === 1
    : localNorm !== latestNorm;
}
