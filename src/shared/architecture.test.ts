import { describe, expect, it } from "bun:test";
import fs from "node:fs";
import path from "node:path";

const SRC_ROOT = path.resolve(import.meta.dirname, "..");
const aliases = {
  "@app/": "app/",
  "@features/": "features/",
  "@shared/": "shared/",
};

function walkSourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkSourceFiles(full));
    } else if (
      /\.tsx?$/.test(entry.name) &&
      !/\.(?:test|spec|d)\.tsx?$/.test(entry.name)
    ) {
      out.push(full);
    }
  }
  return out;
}

function extractImports(content: string): string[] {
  const re =
    /(?:^|[;\n])\s*(?:import|export)\s+(?:type\s+)?(?:[\w$*,\s]*(?:\{[^}]*\}[\s\w$,]*)?\s+from\s+)?["']([^"']+)["']|\bimport\s*\(\s*["']([^"']+)["']\s*\)/g;
  return Array.from(content.matchAll(re), (match) => match[1] ?? match[2]);
}

function localPath(from: string, spec: string): string | undefined {
  for (const [prefix, target] of Object.entries(aliases)) {
    if (spec.startsWith(prefix)) {
      return path.posix.normalize(target + spec.slice(prefix.length));
    }
  }
  if (spec.startsWith("./") || spec.startsWith("../")) {
    return path.posix.join(path.posix.dirname(from), spec);
  }
  return undefined;
}

const describeFeature = (file: string) =>
  file.match(/^features\/([^/]+)(?:\/(.*))?$/);

function processLayer(file: string): string | undefined {
  return file.match(
    /^(?:app\/|shared\/|features\/[^/]+\/)(main|preload|renderer)(?:\/|$)/,
  )?.[1];
}

function boundaryViolation(from: string, spec: string): string | undefined {
  const target = localPath(from, spec);
  const fromLayer = processLayer(from);
  const targetLayer = target && processLayer(target);
  if (
    fromLayer === "renderer" &&
    (spec.startsWith("node:") ||
      spec === "electron" ||
      targetLayer === "main" ||
      targetLayer === "preload")
  ) {
    return "forbidden main import";
  }
  if (
    (fromLayer === "main" || fromLayer === "preload") &&
    targetLayer === "renderer"
  ) {
    return "forbidden renderer import";
  }
  if (!target) return undefined;
  const owner = describeFeature(from)?.[1];
  if (owner && target.startsWith("app/"))
    return "feature imports app composition";
  const feature = describeFeature(target);
  if (!feature || feature[1] === owner) return undefined;
  if (owner) return "forbidden cross-feature import";
  if (from.startsWith("shared/")) return "shared imports feature";
  const leaf = feature[2] ?? "";
  if (
    leaf &&
    !/^(?:main|renderer)(?:\/index(?:\.tsx?)?)?$|^shared\//.test(leaf)
  ) {
    return "deep feature import";
  }
  return undefined;
}

function rendererTransitiveViolations(graph: Map<string, string[]>): string[] {
  const violations = new Set<string>();
  const seen = new Set<string>();
  function visit(file: string): void {
    if (seen.has(file)) return;
    seen.add(file);
    for (const spec of graph.get(file) ?? []) {
      const target = localPath(file, spec);
      const layer = target && processLayer(target);
      if (
        spec.startsWith("node:") ||
        spec === "electron" ||
        layer === "main" ||
        layer === "preload"
      ) {
        violations.add(`${file} -> renderer reaches main import "${spec}"`);
        continue;
      }
      if (!target) continue;
      const candidates = [
        target,
        `${target}.ts`,
        `${target}.tsx`,
        `${target}/index.ts`,
        `${target}/index.tsx`,
      ];
      const resolved = candidates.find((candidate) => graph.has(candidate));
      if (resolved) visit(resolved);
    }
  }
  for (const file of graph.keys()) {
    if (processLayer(file) === "renderer") visit(file);
  }
  return [...violations];
}

describe("vertical feature-driven architecture boundaries", () => {
  it("removes legacy top-level process directories", () => {
    for (const name of ["main", "preload", "renderer", "entities"]) {
      expect(fs.existsSync(path.join(SRC_ROOT, name))).toBe(false);
    }
  });

  it("recognizes static, side-effect, re-export and dynamic imports", () => {
    expect(
      extractImports(
        [
          'import { x } from "./x";',
          'import type { A } from "./types";',
          'import "./init";',
          'export { y } from "./barrel";',
          'const page = import("./page");',
          'export const status = "not an import";',
        ].join("\n"),
      ),
    ).toEqual(["./x", "./types", "./init", "./barrel", "./page"]);
  });

  it("applies the same boundaries to alias and relative import paths", () => {
    expect(
      boundaryViolation("app/main/index.ts", "@features/tasks/main/index.ts"),
    ).toBeUndefined();
    expect(
      boundaryViolation(
        "app/renderer/shell.tsx",
        "../../features/tasks/renderer/helpers",
      ),
    ).toBe("deep feature import");
    expect(
      boundaryViolation(
        "features/library/renderer/screen.tsx",
        "../../tasks/renderer",
      ),
    ).toBe("forbidden cross-feature import");
    expect(
      boundaryViolation(
        "features/library/renderer/screen.tsx",
        "@features/tasks/renderer",
      ),
    ).toBe("forbidden cross-feature import");
    expect(
      boundaryViolation(
        "features/library/renderer/screen.tsx",
        "@app/renderer/theme",
      ),
    ).toBe("feature imports app composition");
    expect(
      boundaryViolation(
        "features/library/renderer/screen.tsx",
        "../main/index.ts",
      ),
    ).toBe("forbidden main import");
    expect(
      boundaryViolation("app/preload/index.ts", "../renderer/screen"),
    ).toBe("forbidden renderer import");
  });

  it("detects renderer access to main capabilities through a shared module", () => {
    const graph = new Map([
      ["app/renderer/index.tsx", ["@shared/steam/example"]],
      ["shared/steam/example.ts", ["./binding.ts"]],
      ["shared/steam/binding.ts", ["node:fs"]],
    ]);
    expect(rendererTransitiveViolations(graph)).toEqual([
      'shared/steam/binding.ts -> renderer reaches main import "node:fs"',
    ]);
  });

  it("enforces process isolation and feature public boundaries", () => {
    const graph = new Map(
      walkSourceFiles(SRC_ROOT).map((file) => [
        path.relative(SRC_ROOT, file).replace(/\\/g, "/"),
        extractImports(fs.readFileSync(file, "utf8")),
      ]),
    );
    const directViolations = [...graph].flatMap(([file, imports]) =>
      imports.flatMap((spec) => {
        const violation = boundaryViolation(file, spec);
        return violation ? [`${file} -> ${violation} "${spec}"`] : [];
      }),
    );
    expect([
      ...directViolations,
      ...rendererTransitiveViolations(graph),
    ]).toEqual([]);
  });
});
