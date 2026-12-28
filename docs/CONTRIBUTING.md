# 贡献指南

感谢你对 **Free Steam** 的关注与支持！无论是提交 Bug 报告、提出功能建议、完善翻译、维护数据源、新增后端适配器，还是直接提交代码，我们都非常欢迎。

参与本项目交流与协作时，请遵守 [`CODE_OF_CONDUCT.md`](./CODE_OF_CONDUCT.md)（贡献者公约 3.0）。

---

## 目录

- [贡献方式](#贡献方式)
- [开发环境搭建](#开发环境搭建)
- [常用命令速查](#常用命令速查)
- [技术栈与项目架构](#技术栈与项目架构)
- [常见开发指南](#常见开发指南)
- [代码规范与工程实践](#代码规范与工程实践)
- [测试指南](#测试指南)
- [Git 工作流与 Pull Request 规范](#git-工作流与-pull-request-规范)
- [开源协议](#开源协议)

---

## 贡献方式

### 1. 提交 Bug 报告

提交 Issue 前，请先搜索是否已有类似问题。为了帮助快速定位问题，请尽量提供以下信息：

- **运行环境**：操作系统与版本（如 Arch Linux / Ubuntu / Windows 11 / macOS）、Linux 桌面环境与显示协议（Wayland / X11 及缩放比例）。
- **应用信息**：Free Steam 版本、所使用的解锁后端（如 `slsteam-moon`、`SLSsteam`、`Millennium`、`LuaPlugin`、`GreenLuma` 等）。
- **复现步骤**：从启动到触发问题的最小步骤。
- **预期与实际行为**：期望的结果以及实际发生的现象（如有报错信息、截图或相关 AppID 请一并附上）。

### 2. 提出功能建议

请在 Issue 中清晰说明：

- 你希望解决的实际场景与痛点。
- 期望的功能形态与交互方式。
- 是否涉及特定平台、特定后端或数据源。

### 3. 代码、翻译与文档贡献

适合直接提交 Pull Request 的内容包括但不限于：

- 修复缺陷、优化性能或改进界面体验。
- 新增或改进后端适配器、数据源解析与补全逻辑。
- 完善或校对中英文界面文案（`zh-cn.json` / `en-us.json`）。
- 补充或更新使用文档、数据源说明与测试覆盖。

> 对于较大规模的新功能或架构调整，建议先开启 Issue 讨论方案，确认方向后再开始实现。

---

## 开发环境搭建

### 前置要求

- [Bun](https://bun.sh/)（包管理、脚本执行与单元测试运行器）
- [Git](https://git-scm.com/)
- 如需构建精简 `.deb` 包或执行完整打包，Linux 环境建议具备 `xz` 工具链。

### 安装与启动

```bash
# 1. Fork 仓库后克隆到本地
git clone https://github.com/<你的用户名>/free-steam.git
cd free-steam

# 2. 安装依赖（同时会自动下载 Electron 并配置 .githooks）
bun install

# 3. 启动开发环境（支持主进程/预加载构建与渲染进程热更新）
bun run dev
```

`bun install` 会自动执行 `prepare` 脚本，将 Git 钩子目录设置为 `.githooks`。其中 `.githooks/pre-commit` 会在每次 `git commit` 前自动对暂存文件运行 `bunx biome check --staged --no-errors-on-unmatched`。

---

## 常用命令速查

| 命令                    | 说明                                                                        |
| ----------------------- | --------------------------------------------------------------------------- |
| `bun run dev`           | 启动 `electron-vite` 开发模式                                               |
| `bun run build`         | 构建生产产物到 `out/`（`main`、`preload`、`renderer`）                      |
| `bun run preview`       | 预览生产构建结果                                                            |
| `bun run package`       | 构建到 `release/staging`，校验并最终化到 `release/finalized`                |
| `bun run package:lite`  | 构建并生成精简版 Linux `.deb` 安装包                                        |
| `bun run lint`          | 使用 Biome 检查格式、导入顺序与 Lint 规则                                   |
| `bun run lint:fix`      | 使用 Biome 自动修复可修复的格式与 Lint 问题                                 |
| `bun run typecheck`     | 同时校验主进程（`tsconfig.node.json`）与渲染进程（`tsconfig.web.json`）类型 |
| `bun test`              | 运行全部单元测试与架构边界测试                                              |
| `bun run test:ui`       | 用隔离 Electron 验证生产界面、Portal、设置和虚拟列表                        |
| `bun run bench`         | 运行性能基准脚本（`scripts/bench.mjs`）                                     |
| `bun run audit:sources` | 探测与审计内置清单源可用性（`scripts/audit-sources.mjs`）                   |

---

## 技术栈与项目架构

### 核心技术栈

| 领域       | 技术选型                                           |
| ---------- | -------------------------------------------------- |
| 桌面容器   | Electron 45 + `electron-vite` + `electron-builder` |
| 前端框架   | React 19 + TypeScript（严格模式）+ Vite 8          |
| UI 组件库  | Mantine 10（CSS Modules）+ Tabler Icons            |
| 状态与数据 | TanStack Query + TanStack Virtual + Zustand        |
| 本地存储   | Node 内置 `node:sqlite`                            |
| 数据校验   | Zod v4（`zod/mini`）                               |
| 工具链     | Bun + Biome                                        |

### 目录结构（垂直功能切片）

本项目采用 **Vertical Feature Slices（垂直功能切片）** 架构，按业务领域划分目录，每个切片内部按运行进程隔离为 `main/`、`renderer/`、`shared/`：

```text
free-steam/
├── build/                      # 图标、资源裁剪、artifact 记录、deb 载荷验证
├── docs/                       # 项目文档（CONTRIBUTING、CODE_OF_CONDUCT、data-sources、HANDOFF、README.en）
├── scripts/                    # 性能基准、UI 回归、源审计、发布最终化及 lite 打包
├── src/
│   ├── app/                    # 应用入口与壳层
│   │   ├── main/               # Electron 主进程启动、窗口管理、Chromium 启动参数
│   │   ├── preload/            # contextBridge 预加载脚本
│   │   └── renderer/           # React 入口、全局样式、主题与路由壳层
│   ├── features/               # 垂直业务功能切片
│   │   ├── backends/           # 解锁/插件后端检测、安装、更新与适配
│   │   ├── discover/           # Steam 商店榜单浏览、搜索与游戏详情
│   │   ├── inspector/          # 游戏详情面板、Depot 与 DLC 视图
│   │   ├── library/            # 本地已入库游戏管理、DLC 切换与卸载
│   │   ├── packages/           # 本地 .zip/.lua/.manifest 导入与打包导出
│   │   ├── settings/           # 应用设置（Steam 路径、代理、GitHub 镜像/Token、外观等）
│   │   ├── shell/              # 顶栏/侧栏导航、全局快捷键、系统主题色适配
│   │   ├── sources/            # 清单源管理、多源竞速融合、密钥池、CDN 拉取与熔断
│   │   └── tasks/              # 任务队列与进度追踪
│   └── shared/                 # 跨功能共享层
│       ├── ipc/                # IPC 通道表、Zod 校验 Schema、DesktopApi 类型契约
│       ├── main/               # 主进程公共能力（SQLite、网络栈、ZIP 归档、LRU、并发控制等）
│       ├── renderer/           # 渲染进程公共组件、i18n、React Query 封装、通用工具
│       ├── steam/              # Steam 协议/格式解析（VDF、Lua 脚本、进程控制、URL/查询解析）
│       └── types/              # 跨进程共享领域类型
└── .githooks/                  # Git pre-commit 钩子
```

### 路径别名

在 TypeScript 与 Vite 配置中定义了三个标准路径别名：

- `@app/*` → `./src/app/*`
- `@features/*` → `./src/features/*`
- `@shared/*` → `./src/shared/*`

### 架构边界约束（自动测试强制执行）

仓库内置 [`src/shared/architecture.test.ts`](../src/shared/architecture.test.ts)，会在 `bun test` 时扫描所有源码并强制执行以下规则：

1. **严格的进程隔离**：
   - `renderer/` 下的文件禁止导入任何 `node:*` 模块，禁止导入 `*/main/*`、`*/main` 或 `*/preload/*`。
   - `main/` 与 `app/preload/` 下的文件禁止导入 `*/renderer/*` 或 `*/renderer`。
2. **禁止跨 Feature 直接耦合**：
   - `src/features/<A>/` 下的文件禁止直接导入 `@features/<B>/...`。若两个功能需要共享类型或逻辑，请将其提升到 `src/shared/`。
   - 非 feature 代码（如 `src/app/`）引用某个 feature 时，只能通过其公开 barrel（`@features/<name>/main`、`@features/<name>/renderer`）或 `@features/<name>/shared/*`，禁止深层导入内部文件。
   - feature 禁止引用 app 组合层；叶模块直接导入同功能的 queries/state/service，barrel 面向外部消费者。
   - alias 和相对路径执行相同约束；渲染模块经 shared 间接引入 Node/main 也会被检查。

---

## 常见开发指南

### 1. 新增或修改 IPC 接口

新增一个跨进程 API 时，请按以下顺序完整更新链路：

1. **定义通道名**：在 `src/shared/ipc/channels.ts` 中添加通道常量。
2. **定义参数校验 Schema**：在 `src/shared/ipc/schemas.ts` 中使用 `zod/mini` 编写入参 Schema，并在 `src/shared/ipc/schemas.test.ts` 补充校验测试。
3. **声明类型契约**：在 `src/shared/ipc/contract.ts` 中扩展 `DesktopApi` 接口。
   - **关键约束**：`contract.ts` 会被渲染进程引用，而 `schemas.ts` 不参与渲染进程编译。引用 Schema 推导类型时**必须**使用 `import type`（例如 `import type * as Schemas from "./schemas.ts"`），确保 Zod 运行时不会被打包进渲染进程。
4. **预加载桥接**：在 `src/app/preload/` 中将新方法映射到 `ipcRenderer.invoke` / 事件订阅。
5. **主进程实现**：在对应 `src/features/<feature>/main/` 中注册 `ipcMain.handle` 处理器，使用前述 Schema 校验入参。

### 2. 新增或扩展后端适配器（Backend）

后端实现位于 `src/features/backends/main/`：

- 保持 `types.ts` 仅包含类型定义与纯常量，不要在 `types.ts` 中静态导入具体适配器文件，以避免 ESM 循环初始化（TDZ）错误。
- 在独立模块中实现新的适配器逻辑，并在 `registry.ts` 中注册到 `BackendRegistry`。
- 在 `src/features/backends/main/backends.test.ts` 中补充单元测试。

### 3. 新增或维护清单数据源（Sources）

- 修改内置源或解析策略前，请先阅读 [`docs/data-sources.md`](./data-sources.md) 了解现有源的格式、请求头要求与筛选标准。
- 新增或调整内置数据源后，运行 `bun run audit:sources` 实测连通性、响应头与数据完整性。
- **数据库兼容性**：若需要给 SQLite 表新增字段，请通过 `PRAGMA table_info(...)` 检测后使用 `ALTER TABLE` 渐进迁移，避免直接抬高 `DB_SCHEMA_VERSION` 导致现有用户的游戏库、任务与设置被清空。

### 4. 国际化（i18n）与翻译

界面文案位于 `src/shared/renderer/i18n/locales/`：

- 简体中文：`src/shared/renderer/i18n/locales/zh-cn.json`
- 英文：`src/shared/renderer/i18n/locales/en-us.json`

`src/shared/renderer/i18n/index.tsx` 通过 `AssertExactKeys` 在编译期强制要求中英文 JSON 的键集合完全一致，同时 `src/shared/renderer/i18n/i18n.test.ts` 会在测试阶段校验键值完整性。新增或删除任何 UI 文案键时，请同步更新两个语言文件。

### 5. UI 与样式规范

- **简洁直观**：避免堆砌冗余的辅助标签与说明文字，通过清晰的排版与层级传达信息。
- **组件与样式**：优先复用 `src/shared/renderer/components/` 中的共享组件与 Mantine 10 原语，组件样式使用 CSS Modules。
- **高分屏与跨平台细节**：
  - 圆角带边框控件在分数缩放（如 `1.5×` DPI）下使用全局 CSS 变量 `--rounded-border-width` 并配合 `background-clip: padding-box`，以保持边缘锐利。
  - 页面切换过渡请通过 `src/shared/renderer/lib/utils.tsx` 中的 `withViewTransition` 触发，以兼容 Linux Wayland 环境。
  - `@tabler/icons-react` 请保持具名导入（Named Imports），避免引入全量图标类型影响 `tsc` 性能。

---

## 代码规范与工程实践

### 格式化与 Lint（Biome）

项目使用 Biome 统一管理格式化与静态检查（见 `biome.json`）：

- 缩进：2 个空格；字符串：双引号；自动整理导入顺序（`organizeImports: "on"`）。
- 遵循 `recommended` 规则集，特别注意：
  - 避免在条件表达式内赋值（`noAssignInExpressions`）。
  - CSS 中基础类规则应声明在父级 `:hover` / `:focus-within` 覆盖规则之前（`noDescendingSpecificity`）。

### TypeScript 严格模式

主进程（`tsconfig.node.json`）与渲染进程（`tsconfig.web.json`）均开启了：

- `strict: true`
- `noUnusedLocals: true`
- `noUnusedParameters: true`
- `noFallthroughCasesInSwitch: true`

### 注释风格

保持代码简洁自解释，默认不编写描述性注释；仅在以下场景保留注释：

- 编译器、类型系统或 Linter 指令（如 `/// <reference ... />`、`biome-ignore`）。
- 针对易导致启动失败、数据损坏或平台特定缺陷的关键警示。

### 性能、数据库与打包规范

- **优先复用原生能力**：网络请求走 `src/shared/main/net.ts`（基于 Electron Chromium 网络栈，支持系统/自定义代理），ZIP 归档走 `src/shared/main/archive.ts`（基于 `node:zlib`），数据库使用 `node:sqlite`。
- **显式 SQL 列名**：在 `INSERT` / `UPDATE` 语句中显式列出字段名与绑定参数，不要通过 `Object.values(obj)` 依赖对象键顺序。
- **关注包体与运行时开销**：避免把仅在主进程或懒加载页面使用的依赖引入渲染进程首屏包；涉及运行时或打包调整时，可通过 `bun run build` 与 `bun run bench` 验证体积与性能。

---

## 测试指南

项目使用 `bun:test` 编写与执行测试，测试文件与被测源码就近放置（`*.test.ts` / `*.test.tsx`）。

```bash
# 运行全部测试
bun test

# 运行单个测试文件
bun test src/shared/architecture.test.ts

# 按名称过滤测试
bun test --test-name-pattern "vdf"
```

### 编写测试时的关键注意事项

1. **避免在单元测试中触发 Electron 运行时绑定**：`bun test` 运行在独立的 Bun 进程中，而非 Electron 内部。请将纯业务逻辑、解析器、注册表与不依赖 `ipcMain` 的模块拆分开，测试文件直接导入纯逻辑模块；若模块在运行时可选依赖 `electron`，应使用 `Boolean(process.versions.electron)` 保护动态导入。
2. **严禁影响宿主机真实环境**：涉及 Steam 进程控制、文件系统写入或外部网络请求的测试，必须通过依赖注入或临时目录进行隔离 Mock，不得操作宿主机的真实 Steam 进程或配置目录。

生产 UI、冷暖启动、PSS/CPU/GPU 及安装包校验的完整步骤见 [PERFORMANCE.md](./PERFORMANCE.md)。

---

## Git 工作流与 Pull Request 规范

### 分支建议

从最新的 `main` 分支切出语义化的工作分支：

```bash
git checkout -b feat/my-new-feature
# 或 fix/steam-restart-race、docs/update-sources、perf/vdf-parser
```

### Commit Message 规范

本项目采用 [Conventional Commits](https://www.conventionalcommits.org/) 格式：

```text
<type>(<scope>): <简明描述>
```

常用 `type`：

- `feat`：新功能
- `fix`：缺陷修复
- `refactor`：重构（既不新增功能也不修复缺陷）
- `perf`：性能优化
- `docs`：文档变更
- `test`：新增或调整测试
- `build`：构建系统、打包脚本或依赖变更
- `chore`：杂项维护（工具配置、Git 钩子等）

参考示例：

```text
feat(sources,dlc): optimize manifest sources, add multi-source fusion and full DLC completion
fix(main): restore GPU hardware acceleration and shader cache on Linux
perf(sources): pre-warm transport and origins for accurate first-ping RTT
refactor(ui): migrate to Mantine 10 CSS Modules
docs(contributing): add detailed contributor guide
```

### 提交 PR 前的检查清单

在发起 Pull Request 之前，请确保本地已全部通过以下检查：

```bash
bun run lint
bun run typecheck
bun test
bun run build
```

并核对以下事项：

- [ ] PR 改动范围聚焦于单一主题，避免混入无关格式化或重构。
- [ ] 新增或修改 UI 文案时，已同步更新 `zh-cn.json` 与 `en-us.json`。
- [ ] 新增核心逻辑或修复 Bug 时，已补充相应的单元测试。
- [ ] 如涉及 UI 变动，请在 PR 描述中附上深色/浅色主题的对比截图。
- [ ] 如涉及打包、数据源或性能改动，请在 PR 描述中说明验证方式与结果。

---

## 开源协议

本项目基于 [GNU AGPL-3.0-or-later](../LICENSE) 开源。向本仓库提交任何代码、翻译或文档，即表示你同意你的贡献在相同的开源协议下发布。
