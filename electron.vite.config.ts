import path from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "electron-vite";
import pkg from "./package.json" with { type: "json" };

const sharedAliases = {
  "@shared": path.resolve(import.meta.dirname, "./src/shared"),
  "@features": path.resolve(import.meta.dirname, "./src/features"),
  "@app": path.resolve(import.meta.dirname, "./src/app"),
};

export default defineConfig({
  main: {
    resolve: {
      alias: sharedAliases,
    },
    define: {
      __APP_VERSION__: JSON.stringify(pkg.version),
    },
    build: {
      externalizeDeps: false,
      minify: true,
      target: "node24",
      outDir: "out/main",
      rolldownOptions: {
        input: {
          index: path.resolve(import.meta.dirname, "./src/app/main/index.ts"),
        },
        external: ["electron", /^node:/],
      },
    },
  },
  preload: {
    resolve: {
      alias: {
        "@shared": sharedAliases["@shared"],
      },
    },
    build: {
      externalizeDeps: false,
      minify: true,
      target: "node24",
      outDir: "out/preload",
      rolldownOptions: {
        external: ["electron"],
        input: {
          index: path.resolve(
            import.meta.dirname,
            "./src/app/preload/index.ts",
          ),
        },
        output: {
          format: "cjs",
          entryFileNames: "[name].cjs",
        },
      },
    },
  },
  renderer: {
    root: path.resolve(import.meta.dirname, "./src/app/renderer"),
    plugins: [react()],
    define: {
      __APP_VERSION__: JSON.stringify(pkg.version),
    },
    resolve: {
      alias: sharedAliases,
    },
    build: {
      outDir: path.resolve(import.meta.dirname, "./out/renderer"),
      emptyOutDir: true,
      target: "chrome134",
      cssTarget: "chrome134",
      minify: true,
      sourcemap: false,
      cssMinify: true,
      rolldownOptions: {
        input: {
          index: path.resolve(
            import.meta.dirname,
            "./src/app/renderer/index.html",
          ),
        },
        output: {
          codeSplitting: {
            groups: [
              {
                name: "vendor-react",
                test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/,
              },
              {
                name: "vendor-mantine",
                test: /node_modules[\\/]@mantine[\\/](core|hooks|modals|notifications)[\\/].*\.[cm]?js$/,
              },
              {
                name: "vendor-icons",
                test: /node_modules[\\/]@tabler[\\/]icons-react[\\/]/,
              },
              {
                name: "vendor-data",
                test: /node_modules[\\/](@tanstack|zustand)[\\/]/,
              },
            ],
          },
        },
      },
    },
  },
});
