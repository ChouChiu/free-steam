const CURRENCY_SYMBOLS: Record<string, string> = {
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
  finalPrice: number | null | undefined,
  currency: string | null | undefined,
  freeLabel: string,
): string | null {
  if (finalPrice === null || finalPrice === undefined) {
    return null;
  }
  if (finalPrice === 0) {
    return freeLabel;
  }
  const code = (currency ?? "USD").toUpperCase();
  const symbol = CURRENCY_SYMBOLS[code] ?? `${code} `;
  const value =
    code === "JPY" || code === "KRW"
      ? String(Math.round(finalPrice / 100))
      : (finalPrice / 100).toFixed(2).replace(/\.00$/, "");
  return `${symbol}${value}`;
}
