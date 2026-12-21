import { describe, expect, it } from "bun:test";
import fs from "node:fs";
import path from "node:path";

const SRC_ROOT = path.resolve(import.meta.dirname, "..");

function walkSourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkSourceFiles(full));
    } else if (
      (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) &&
      !entry.name.endsWith(".test.ts") &&
      !entry.name.endsWith(".d.ts")
    ) {
      out.push(full);
    }
  }
  return out;
}

function extractImports(content: string): string[] {
  const specs: string[] = [];
  const re =
    /(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?["']([^"']+)["']|import\s*\(\s*["']([^"']+)["']\s*\)/g;
  for (const m of content.matchAll(re)) {
    const spec = m[1] ?? m[2];
    if (spec) specs.push(spec);
  }
  return specs;
}

describe("vertical feature-driven architecture boundaries", () => {
  it("removes legacy top-level main/preload/renderer/entities directories", () => {
    expect(fs.existsSync(path.join(SRC_ROOT, "main"))).toBe(false);
    expect(fs.existsSync(path.join(SRC_ROOT, "preload"))).toBe(false);
    expect(fs.existsSync(path.join(SRC_ROOT, "renderer"))).toBe(false);
  });

  it("enforces strict process isolation and feature public barrel boundaries", () => {
    const violations: string[] = [];
    const files = walkSourceFiles(SRC_ROOT);

    for (const file of files) {
      const rel = path.relative(SRC_ROOT, file).replace(/\\/g, "/");
      const content = fs.readFileSync(file, "utf8");
      const imports = extractImports(content);

      const isRenderer = rel.includes("/renderer/");
      const isMain = rel.includes("/main/") || rel.startsWith("app/preload/");
      const featureMatch = rel.match(/^features\/([^/]+)\//);
      const currentFeature = featureMatch?.[1] ?? null;

      for (const spec of imports) {
        // 1. Process isolation
        if (isRenderer) {
          if (spec.startsWith("node:")) {
            violations.push(`${rel} -> forbidden node import "${spec}"`);
          }
          if (
            spec.includes("/main/") ||
            spec.endsWith("/main") ||
            spec.includes("/preload/")
          ) {
            violations.push(`${rel} -> forbidden main import "${spec}"`);
          }
        }
        if (
          isMain &&
          (spec.includes("/renderer/") || spec.endsWith("/renderer"))
        ) {
          violations.push(`${rel} -> forbidden renderer import "${spec}"`);
        }

        // 2. Cross-feature internal import guard (allow only barrel index, shared/*, or i18n from app/renderer/i18n)
        const targetMatch = spec.match(/^@features\/([^/]+)(?:\/(.*))?$/);
        if (targetMatch && targetMatch[1] !== currentFeature) {
          const rest = targetMatch[2] ?? "";
          const isI18nBundle =
            rel.startsWith("app/renderer/i18n/") &&
            rest.startsWith("renderer/i18n/");
          const isRouteLazyPage =
            rel === "features/shell/renderer/AppShellLayout.tsx" &&
            (/^renderer\/[A-Z][A-Za-z]+Page$/.test(rest) ||
              rest === "renderer/GameInspectorAside");
          const allowed =
            rest === "" ||
            rest === "renderer" ||
            rest === "renderer/index" ||
            rest === "renderer/index.ts" ||
            rest === "main" ||
            rest === "main/index" ||
            rest === "main/index.ts" ||
            rest.startsWith("shared/") ||
            isI18nBundle ||
            isRouteLazyPage;
          if (!allowed) {
            violations.push(
              `${rel} -> deep cross-feature import "${spec}" (use barrel or shared/)`,
            );
          }
        }
      }
    }

    expect(violations).toEqual([]);
  });
});
