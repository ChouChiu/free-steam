import type { Language } from "@shared/types/index.ts";

const MONTH_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

const MONTH_MAP: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

function parseDateParts(raw: string): [number, number, number] | null {
  const cn = raw.match(/^(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日$/);
  if (cn) {
    return [Number(cn[1]), Number(cn[2]), Number(cn[3])];
  }

  const iso = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (iso) {
    return [Number(iso[1]), Number(iso[2]), Number(iso[3])];
  }

  const mdy = raw.match(/^([A-Za-z]+)\.?\s+(\d{1,2}),?\s+(\d{4})$/);
  if (mdy) {
    const month = MONTH_MAP[mdy[1].toLowerCase()];
    if (month) {
      return [Number(mdy[3]), month, Number(mdy[2])];
    }
  }

  const dmy = raw.match(/^(\d{1,2})\s+([A-Za-z]+)\.?,?\s+(\d{4})$/);
  if (dmy) {
    const month = MONTH_MAP[dmy[2].toLowerCase()];
    if (month) {
      return [Number(dmy[3]), month, Number(dmy[1])];
    }
  }

  return null;
}

export function formatReleaseDate(raw: string, lang: Language): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";

  const parts = parseDateParts(trimmed);
  if (!parts) return trimmed;

  const [year, month, day] = parts;
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return trimmed;
  }

  if (lang === "zh-cn") {
    return `${year}年${month}月${day}日`;
  }
  return `${MONTH_SHORT[month - 1]} ${day}, ${year}`;
}
