const KEY_LINE_RE = /^AdditionalApps\s*:(.*)$/;
const ITEM_LINE_RE = /^\s+-\s*["']?(\d+)["']?\s*(?:#.*)?$/;

function findAdditionalAppsBounds(lines: string[]): {
  keyIndex: number;
  endIndex: number;
  inlineValue: string;
} | null {
  for (let i = 0; i < lines.length; i++) {
    const match = KEY_LINE_RE.exec(lines[i]);
    if (!match) continue;
    let end = i + 1;
    while (end < lines.length) {
      const line = lines[end];
      if (!line.trim() || line.trimStart().startsWith("#")) {
        end++;
        continue;
      }
      if (/^\s+/.test(line)) {
        end++;
        continue;
      }
      break;
    }
    return { keyIndex: i, endIndex: end, inlineValue: match[1].trim() };
  }
  return null;
}

export function readYamlAdditionalApps(content: string): Set<number> {
  const appIds = new Set<number>();
  if (!content.trim()) return appIds;
  const lines = content.split(/\r?\n/);
  const bounds = findAdditionalAppsBounds(lines);
  if (!bounds) return appIds;

  if (bounds.inlineValue.startsWith("[")) {
    for (const match of bounds.inlineValue.matchAll(/\d+/g)) {
      appIds.add(Number(match[0]));
    }
    return appIds;
  }

  for (let i = bounds.keyIndex + 1; i < bounds.endIndex; i++) {
    const item = ITEM_LINE_RE.exec(lines[i]);
    if (item) appIds.add(Number(item[1]));
  }
  return appIds;
}

export function writeYamlAdditionalAppsContent(
  content: string,
  appIds: Set<number>,
): string {
  const sorted = [...appIds].sort((a, b) => a - b);
  const block = sorted.length
    ? ["AdditionalApps:", ...sorted.map((id) => `  - ${id}`)]
    : ["AdditionalApps: []"];

  if (!content.trim()) return `${block.join("\n")}\n`;

  const hasTrailingNewline = content.endsWith("\n");
  const lines = content.replace(/\r\n/g, "\n").split("\n");
  if (hasTrailingNewline) lines.pop();

  const bounds = findAdditionalAppsBounds(lines);
  if (bounds) {
    lines.splice(bounds.keyIndex, bounds.endIndex - bounds.keyIndex, ...block);
  } else {
    lines.push(...block);
  }
  return `${lines.join("\n")}\n`;
}
