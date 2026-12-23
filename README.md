<div align="center">

<img src="./build/icon.svg" alt="Free Steam" width="96" height="96" />

# Free Steam

Free Steam —— 一款基于 Electron 构建的全新 Steam 入库工具，完全开源、功能齐全、界面美观。

![Linux](https://img.shields.io/badge/Linux-4b5563?logo=linux&logoColor=white)
![Windows](https://img.shields.io/badge/Windows-4b5563?logo=data%3Aimage%2Fsvg%2Bxml%3Bbase64%2CPHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAxNiAxNiIgZmlsbD0iI2ZmZiI%2BPHBhdGggZD0iTTAgMGg3LjR2Ny40SDB6bTguNiAwSDE2djcuNEg4LjZ6TTAgOC42aDcuNFYxNkgwem04LjYgMEgxNlYxNkg4LjZ6Ii8%2BPC9zdmc%2B)
![macOS](https://img.shields.io/badge/macOS-4b5563?logo=apple&logoColor=white)
![Electron](https://img.shields.io/badge/Electron-45-2f4858?logo=electron&logoColor=white)
![React](https://img.shields.io/badge/React-19-147c94?logo=react&logoColor=white)

简体中文 | [English](./docs/README.en.md)

</div>

## 功能

- 浏览 Steam 商店榜单，或直接通过游戏名、AppID、商店链接与 SteamDB 链接检索并入库。
- 内置多个 GitHub 仓库与 HTTP API 清单源，拉取时自动多源回退、记录延迟并在源异常时熔断，也支持自定义添加。
- 管理本地已入库游戏、Depot 清单与 DLC 开关，可在应用内一键重启 Steam。
- 导入本地 `.zip`、`.lua`、`.manifest` 离线文件，或将已入库游戏单个/批量打包导出为 `.zip`。
- 自动检测系统上可用的解锁/插件后端，检查上游更新，部分后端可直接从应用内安装或升级。
- 自带任务队列、全局搜索（`Ctrl/Cmd + K`）、深浅主题与中英文界面；如遇网络受限，可在设置中配置自定义 Steam 路径、HTTP/SOCKS5 代理、GitHub 镜像与 Token。

数据源、请求头与质量筛选记录见 [`docs/data-sources.md`](./docs/data-sources.md)。

## 支持的后端

| 后端                  | 平台            | 说明                                    |
| --------------------- | --------------- | --------------------------------------- |
| slsteam-moon          | Linux           | Lua + SteamStub，支持自动安装与更新     |
| SLSsteam              | Linux           | `config.yaml` + VDF，支持自动安装与更新 |
| Millennium / LuaTools | Linux / Windows | `ext/plugins` + Lua，支持自动安装与更新 |
| LuaPlugin             | Windows         | 兼容 BST / SteamTools / `stplug-in`     |
| GreenLuma             | Windows         | `AppList` + VDF                         |
| Manual Export         | 全平台          | 导出 Lua 或 Zip 文件                    |

## 开发与构建

环境依赖：[Bun](https://bun.sh/)。

```bash
bun install      # 安装依赖
bun run dev      # 启动开发环境
bun run build    # 构建生产产物
bun run package  # 打包安装包，输出到 release/
```

打包目标包含 Linux（AppImage / deb）、Windows（NSIS / Portable）和 macOS（dmg）。

代码检查与测试：

```bash
bun run lint
bun run typecheck
bun test
```

## 参与贡献

欢迎提交 Issue 与 Pull Request！详细的开发环境搭建、架构规范、测试要求与提交流程请参阅 [`docs/CONTRIBUTING.md`](./docs/CONTRIBUTING.md)，社区行为准则请参阅 [`docs/CODE_OF_CONDUCT.md`](./docs/CODE_OF_CONDUCT.md)。

## 开源协议

本项目基于 [GNU AGPL-3.0-or-later](./LICENSE) 许可证开源。
