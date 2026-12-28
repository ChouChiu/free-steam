# AGENTS.md

Engineering rules and workflow conventions for AI coding agents working in `free-steam`.

---

## First Step Before Any Task

1. Read [`docs/HANDOFF.md`](./docs/HANDOFF.md) **before starting any new task** to avoid repeating previously encountered traps, edge cases, and architectural pitfalls.
2. Whenever you discover a non-obvious pitfall, bug root cause, or environment quirk, append it to [`docs/HANDOFF.md`](./docs/HANDOFF.md) immediately.

---

## Core Engineering Ethos (Eight Honors & Eight Disgraces)

1. **Verify interfaces, never guess.** Shame on guessing interfaces blindly; honor in reading and verifying them carefully.
2. **Eliminate ambiguity early.** Shame on executing ambiguously; honor in seeking clear confirmation.
3. **Never fabricate business rules.** Shame on inventing business logic blindly; honor in confirming with humans.
4. **Reuse before creating.** Shame on reinventing interfaces; honor in reusing existing ones.
5. **Verify proactively.** Shame on skipping verification; honor in testing proactively.
6. **Respect architecture.** Shame on breaking architecture; honor in following conventions and boundaries.
7. **Be honest about unknowns.** Shame on pretending to understand; honor in being honest about unknowns.
8. **Refactor with discipline.** Shame on modifying recklessly; honor in refactoring cautiously.

---

## Working Principles

1. **First-principles thinking:** Confirm the real goal, constraints, and success criteria before writing code. Do not blindly copy conventions or cargo-cult patterns.
2. **Proportional communication:** Answer simple questions directly in concise plain text. Use `answer-me-with-html` for complex explanations, architectures, trade-offs, or visual walkthroughs.
3. **Institutional memory via `docs/HANDOFF.md`:** Document every trap and lesson learned in [`docs/HANDOFF.md`](./docs/HANDOFF.md), and always check it before starting a new task.
4. **Production performance as acceptance criteria:** For any task involving release, packaging, deployment, or production runtime behavior, treat startup time, memory footprint, bundle size, and I/O overhead as first-class design and acceptance criteria.
5. **UI minimalism:** Avoid unnecessary secondary labels and descriptions. Let the layout do the explaining.
6. **No comments by default:** Do not write code comments unless they have a direct functional role in code (e.g., compiler/linter directives such as `/// <reference ... />` or `biome-ignore`) or warn of severe consequences (e.g., breaking startup or corrupting data).
7. **Capability-focused documentation:** Documentation should focus on what the software or feature can do, rather than listing what it will not do or why excluded items were rejected.

---

## Repository Architecture & Commands

- **Stack:** Electron + React 19 + Mantine 10 + TanStack Query/Virtual + Zustand + `node:sqlite` + Zod + Biome + Bun + `electron-vite`.
- **Vertical feature slices:** `src/features/<feature>/{main,renderer,shared}` with strict process isolation enforced by `src/shared/architecture.test.ts`.
  - `renderer/` must never import `node:*`, `*/main/*`, or `*/preload/*`.
  - `main/` and `preload/` must never import `*/renderer/*`.
  - Features never import another feature or `app/`; compose cross-feature workflows in `app/` through injected ports or use genuinely shared contracts.
  - App composition imports feature public barrels (`@features/<name>/main`, `@features/<name>/renderer`) or feature `shared/*`; leaf modules import concrete local modules instead of their own barrel.
- **Shared layers:**
  - `src/shared/ipc/`: channel map (`channels.ts`), Zod schemas (`schemas.ts`), and `DesktopApi` contract (`contract.ts`, type-only import of schemas so Zod is never bundled in renderer).
  - `src/shared/renderer/i18n/`: strictly typed `zh-cn` / `en-us` JSON dictionaries with bidirectional key parity tests.
  - `src/shared/renderer/components/ui.tsx`, `lib/query.tsx`, `lib/utils.tsx`: shared UI primitives, React Query mutation/confirm helpers, and renderer utilities.
- **Verification commands (run after changes):**
  - `bun run lint` — Biome format & lint check (`biome check .`)
  - `bun run typecheck` — strict TypeScript check for both `tsconfig.node.json` and `tsconfig.web.json`
  - `bun test` — unit & architecture boundary tests
  - `bun run build` — production `electron-vite` build (`main`, `preload`, `renderer`)
