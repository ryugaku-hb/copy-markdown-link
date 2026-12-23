import { readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { defineConfig, type Plugin } from "vite";
import { createHtmlPlugin } from "vite-plugin-html";
import { createAlias } from "./alias";

// src/public 会原样复制进 dist，macOS 的 .DS_Store / ._ 文件会混进发布包。
function removeMacJunk(dir: string): void {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      removeMacJunk(fullPath);
      continue;
    }
    if (entry.name === ".DS_Store" || entry.name.startsWith("._")) {
      rmSync(fullPath, { force: true });
    }
  }
}

// 版本号唯一来源是 package.json，不合法时构建直接失败。
function readPackageVersion(): string {
  const raw = readFileSync(resolve(__dirname, "package.json"), "utf-8");
  const parsed = JSON.parse(raw) as { version?: unknown };
  if (typeof parsed.version !== "string" || parsed.version === "") {
    throw new Error("package.json 缺少合法的 version 字段");
  }
  return parsed.version;
}

// manifest.json 里 version 写 0.0.0 占位，构建结束后回填真版本。
function injectManifestVersion(): Plugin {
  return {
    name: "inject-manifest-version",
    apply: "build",
    closeBundle() {
      const distDir = resolve(__dirname, "dist");
      removeMacJunk(distDir);
      const manifestPath = resolve(distDir, "manifest.json");
      const manifest = JSON.parse(
        readFileSync(manifestPath, "utf-8"),
      ) as Record<string, unknown>;
      manifest.version = readPackageVersion();
      writeFileSync(
        manifestPath,
        `${JSON.stringify(manifest, null, 2)}\n`,
        "utf-8",
      );
    },
  };
}

export default defineConfig({
  root: "src",
  define: {
    __APP_VERSION__: JSON.stringify(readPackageVersion()),
  },
  build: {
    outDir: "../dist",
    emptyOutDir: true,
    sourcemap: false,
    rollupOptions: {
      // 只有弹窗一个入口；入口 JS 固定名，避免 HTML 里的引用随哈希变化。
      input: {
        popup: resolve(__dirname, "src/popup/popup.html"),
      },
      output: {
        entryFileNames: "popup/[name].js",
      },
    },
  },
  resolve: {
    alias: createAlias(__dirname),
  },
  plugins: [createHtmlPlugin({ minify: true }), injectManifestVersion()],
});
