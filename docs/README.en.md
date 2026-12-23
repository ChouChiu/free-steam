<div align="center">

<img src="../build/icon.svg" alt="Free Steam" width="96" height="96" />

# Free Steam

Free Steam — A brand-new Steam library tool built on Electron, fully open-source, feature-rich, and with a beautiful interface.

![Linux](https://img.shields.io/badge/Linux-4b5563?logo=linux&logoColor=white)
![Windows](https://img.shields.io/badge/Windows-4b5563?logo=data%3Aimage%2Fsvg%2Bxml%3Bbase64%2CPHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAxNiAxNiIgZmlsbD0iI2ZmZiI%2BPHBhdGggZD0iTTAgMGg3LjR2Ny40SDB6bTguNiAwSDE2djcuNEg4LjZ6TTAgOC42aDcuNFYxNkgwem04LjYgMEgxNlYxNkg4LjZ6Ii8%2BPC9zdmc%2B)
![macOS](https://img.shields.io/badge/macOS-4b5563?logo=apple&logoColor=white)
![Electron](https://img.shields.io/badge/Electron-45-2f4858?logo=electron&logoColor=white)
![React](https://img.shields.io/badge/React-19-147c94?logo=react&logoColor=white)

[简体中文](../README.md) | English

</div>

## Features

- Browse Steam store feeds or look up games by title, AppID, Steam store URL, or SteamDB URL.
- Fetch manifests and depot keys from built-in or custom GitHub repositories and HTTP APIs, with multi-source fallback, latency tracking, and circuit breaking.
- Manage locally installed games, depots, and DLC toggles, and restart Steam directly from the app.
- Import local `.zip`, `.lua`, or `.manifest` files, and export installed games individually or in batches as `.zip` archives.
- Detect installed backends automatically, check upstream releases, and install or update supported backends in-app.
- Includes a task queue, quick search (`Ctrl/Cmd + K`), light/dark themes, and Chinese/English UI, plus settings for custom Steam paths, HTTP/SOCKS5 proxies, GitHub mirrors, and GitHub tokens.

Source provenance, request headers, and quality screening are documented in [`data-sources.md`](./data-sources.md).

## Supported Backends

| Backend               | Platform        | Notes                                          |
| --------------------- | --------------- | ---------------------------------------------- |
| slsteam-moon          | Linux           | Lua + SteamStub; in-app install & update       |
| SLSsteam              | Linux           | `config.yaml` + VDF; in-app install & update   |
| Millennium / LuaTools | Linux / Windows | `ext/plugins` + Lua; in-app install & update   |
| LuaPlugin             | Windows         | Compatible with BST / SteamTools / `stplug-in` |
| GreenLuma             | Windows         | `AppList` + VDF                                |
| Manual Export         | Cross-platform  | Exports Lua or zip archives                    |

## Development

Requires [Bun](https://bun.sh/).

```bash
bun install      # Install dependencies
bun run dev      # Run in development mode
bun run build    # Build production bundle
bun run package  # Package installers into release/
```

Packaging targets Linux (AppImage / deb), Windows (NSIS / Portable), and macOS (dmg).

Lint, typecheck, and tests:

```bash
bun run lint
bun run typecheck
bun test
```

## Contributing

Issues and pull requests are welcome! See [`CONTRIBUTING.md`](./CONTRIBUTING.md) for development setup, architecture boundaries, coding conventions, testing guidelines, and PR workflow, and [`CODE_OF_CONDUCT.md`](./CODE_OF_CONDUCT.md) for our Code of Conduct.

## License

Licensed under [GNU AGPL-3.0-or-later](../LICENSE).
