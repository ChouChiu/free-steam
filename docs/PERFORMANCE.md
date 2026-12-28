# 性能与发布验证

## 固定比较条件

- 使用同一台机器、Electron 版本、锁文件、显示后端、刷新率、DPI 和固定数据。
- 对照源码从原始提交快照构建；当前源码另行构建。比较同一种封装，不将开发版与安装包混用。
- 新建 profile 的冷启动与复用 profile 的暖启动分开报告；这不代表系统文件页缓存已清空。
- 启动和 UI 验证顺序运行，基准期间避免并行构建、压缩或其他测试。

## 自动检查

```bash
bun run lint
bun run typecheck
bun test
bun run build
bun run test:ui
```

`test:ui` 使用实际生产 renderer、preload 和隔离 Electron。它保留 Mantine Portal 行为，在临时 HOME/XDG 与 Steam 目录中检查真实设置、库扫描及导航。商店响应和原生目录选择是明确标记的 runtime fixture；测试不执行安装、卸载或 Steam 重启。JSON、IPC 日志与截图写入 `.tmp/optimization/qa-ui`。

```bash
node scripts/ui-smoke.mjs --root /absolute/baseline --out .tmp/optimization/qa-before --screenshots
node scripts/ui-smoke.mjs --root . --out .tmp/optimization/qa-after --screenshots
```

截图的 390px 视口是补充压力测试；生产窗口最小尺寸仍为 960×620。实际动态回归与静态检查互补，静态 Mantine 检查器对命名空间导入存在漏检。

## 性能基准

```bash
bun scripts/bench.mjs --help
bun scripts/bench.mjs --runs 20 --root /absolute/baseline --with-electron --sample-duration 3200 --out .tmp/optimization/before.json
bun scripts/bench.mjs --runs 20 --with-electron --sample-duration 3200 --out .tmp/optimization/after.json
bun scripts/bench.mjs --runs 20 --packaged --out .tmp/optimization/packaged.json
```

正式对照推荐交错 ABBA：原版、当前版、当前版、原版；每轮各使用新的隔离 profile，再复用该 profile 暖重启。报告 p50/p95、原始样本、失败数、二进制/源码摘要和环境。

- 外部 `externalSpawnToStartupMs` 统一测量进程启动至首个窗口显示事件。内部计时只用于同一版本的阶段诊断。`showReason=fallback` 必须单列，不当作真实 ready-to-show。
- CPU 来自同一 PID/starttime 的进程树 utime/stime 差值，100% 表示一个逻辑核；采样器开销在测试进程中，不计入应用进程树。
- `steadyWindow` 只统计窗口显示后至少 1000ms 的完整区间。它不等于经过长期观察的真正空闲状态。
- Linux PSS/USS 读取 `smaps_rollup`，缺测为 null。RSS 相加会重复计入共享页。
- GPU fdinfo 只给本进程树可读的累积引擎计数；GPU 进程 CPU 不等于 GPU 利用率。可显式提供 `--gpu-driver PATH`，设备全局值不得归因于本应用。
- `--packaged` 使用 `release/staging/linux-unpacked/free-steam`，也可用 `--electron-bin PATH` 指定准确的成品二进制；缺失即报告错误，不回退到开发版。
- 基准去除子进程的 `ELECTRON_RUN_AS_NODE`，在退出确认后清理 profile；启动错误、GPU 崩溃或清理失败保留诊断，不报告零占用。
- Chromium DNS 规则阻止外部域名解析，但不是操作系统网络隔离。离线结果与真实代理/慢网场景分别报告。

## 运行时场景矩阵

| 场景                  | 验证内容                                                                  |
| --------------------- | ------------------------------------------------------------------------- |
| 空库 / 固定 5000 项库 | 首屏可搜索、首次路由、过滤排序、帧时、PSS/USS、CPU                        |
| 前台 / 遮挡 / 最小化  | 30、120、300 秒采样，恢复首帧、缓存命中与请求数                           |
| 在途下载              | 代理、流式 body、封面和任务在隐藏期间继续完成，退出时正确收尾             |
| 连续操作              | 重复打开/关闭详情、菜单、导入导出，检查内存增长和监听器清理               |
| GPU / 视频            | 检查合成与解码能力，额外用本地 codec 样本验证实际 decoder、视频引擎与掉帧 |
| DPI / 动效            | 100/125/150%、Wayland、亮暗主题、减少动态、焦点环和过渡末帧               |

本机未获得的驱动、codec 或平台数据标记为未测，并保留操作步骤。GPU feature status 启用仅说明能力，不证明某段视频实际使用了硬解。

## 发布最终化

```bash
bun run package
bun run package:lite
```

完整包构建过程：生产构建 → `release/staging` 中的 Builder 成品 → 验证并最终化 → 原子发布 `release/finalized`。构建阶段使用 `--publish never`，不会提前上传。

- AppImage 保留 Builder 原字节、签名相关内容与内嵌 blockmap；不再在 metadata 生成后重压。
- deb 重压比较原/新 data.tar 与 control.tar 的完整字节摘要，涵盖文件内容、权限和链接；仅当更小且验证通过时采用。
- 最终文件名采用 Builder 的 safeArtifactName 映射；校正所有 metadata size/sha512/path，并保留对应 sidecar。
- `artifact-manifest.json` 记录原始与最终摘要、deb 载荷摘要及 blockmap 结构验证。AppImage 的验证范围是 Builder 全包摘要与 footer/map 覆盖，不重复实现分块校验算法。
- 已存在的 finalized 目录受保护。重新打包前先自行归档该目录；`--prepare` 归档旧 staging，不自动删除旧有效发布。
- Windows/macOS 的元数据与 sidecar 用 fixture 校验；真实签名、安装和启动需在对应平台验证。
- lite 包依赖系统 Electron，体积单列，不与自带 Chromium 的完整包直接比较。
