const SYM: Record<string, string> = {
  CNY: "¥",
  USD: "$",
  EUR: "€",
  GBP: "£",
  JPY: "¥",
  HKD: "HK$",
  TWD: "NT$",
  KRW: "₩",
  RUB: "₽",
};
export function formatSteamPrice(
  p: number | null | undefined,
  cur: string | null | undefined,
  free: string,
): string | null {
  if (p == null) return null;
  if (p === 0) return free;
  const c = (cur ?? "USD").toUpperCase();
  const v =
    c === "JPY" || c === "KRW"
      ? String(Math.round(p / 100))
      : (p / 100).toFixed(2).replace(/\.00$/, "");
  return `${SYM[c] ?? `${c} `}${v}`;
}
