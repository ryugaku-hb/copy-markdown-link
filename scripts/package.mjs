import { ZipArchive } from "archiver";
import {
  createWriteStream,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
} from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// ESM 没有 __dirname；cwd 会随执行目录变化，只能从本文件位置换算。
const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const distDir = join(projectRoot, "dist");
const releaseDir = join(projectRoot, "release");

function collectFiles(dir) {
  const result = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      result.push(...collectFiles(fullPath));
    } else {
      result.push(fullPath);
    }
  }
  return result;
}

if (!existsSync(distDir) || statSync(distDir).isDirectory() === false) {
  console.error("找不到 dist/，请先执行 npm run build");
  process.exit(1);
}

// 源码 manifest 的 version 是 0.0.0 占位，真版本只存在 package.json。
const pkg = JSON.parse(
  readFileSync(join(projectRoot, "package.json"), "utf-8"),
);

if (typeof pkg.version !== "string" || pkg.version === "") {
  console.error("package.json 缺少合法的 version 字段");
  process.exit(1);
}

mkdirSync(releaseDir, { recursive: true });

const zipPath = join(releaseDir, `copy-markdown-link-${pkg.version}.zip`);
const output = createWriteStream(zipPath);
const archive = new ZipArchive({ zlib: { level: 9 } });

output.on("close", () => {
  console.log(
    `已生成 ${relative(projectRoot, zipPath)}（${archive.pointer()} 字节）`,
  );
});

archive.on("error", (error) => {
  console.error("打包失败:", error.message);
  process.exit(1);
});

archive.pipe(output);

for (const file of collectFiles(distDir)) {
  // name 用相对 dist 的路径：多一层 dist/ 的话 manifest 就不在 zip 根目录，商店不收。
  archive.file(file, { name: relative(distDir, file) });
}

// 不 await 的话 Node 可能提前退出，留下被截断的 zip。
await archive.finalize();
