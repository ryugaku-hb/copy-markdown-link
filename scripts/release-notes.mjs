/**
 * @fileoverview 按提交前缀生成分类好的 Release 说明。
 *
 * 用法：`node scripts/release-notes.mjs`，把 Markdown 输出到标准输出；发布工作流
 * 把它写成 Release 的正文。取上一个 `v*` 标签到 `HEAD` 之间的提交标题，按
 * `feat:` / `fix:` 等前缀归类；取不到标签时（首个版本）列出全部提交。
 *
 * @module scripts/release-notes
 * @example
 * // node scripts/release-notes.mjs > RELEASE_NOTES.md
 */

// execSync：同步执行一条命令，等它结束再返回输出；脚本里只跑几次 git，同步版最省心。
import { execSync } from "node:child_process";

/**
 * Release 说明里的一个章节定义。
 *
 * @typedef {Object} Section
 * @property {string} type 提交前缀，如 `feat`。
 * @property {string} title 章节标题，如「新功能」。
 */

/**
 * 一条提交记录。
 *
 * @typedef {Object} Commit
 * @property {string} hash 短哈希，如 `abc1234`。
 * @property {string} subject 提交标题原文。
 */

/**
 * 章节定义表，数组顺序就是输出顺序。
 *
 * @remarks
 * 同一标题可以对应多个前缀（`ci` 与 `build` 都归「构建与发布」），输出时按标题合并；
 * 不在表里的前缀落到 {@link FALLBACK_TITLE}。
 *
 * @constant {Section[]}
 */
const SECTIONS = [
  { type: "feat", title: "新功能" },
  { type: "fix", title: "修复" },
  { type: "perf", title: "性能" },
  { type: "refactor", title: "重构" },
  { type: "docs", title: "文档" },
  { type: "test", title: "测试" },
  { type: "ci", title: "构建与发布" },
  { type: "build", title: "构建与发布" },
  { type: "chore", title: "其他改动" },
  { type: "style", title: "其他改动" },
];

/**
 * 未命中任何前缀时的归类标题。
 *
 * @constant {string}
 */
const FALLBACK_TITLE = "其他改动";

/**
 * 执行一条 git 命令，返回去掉首尾空白的输出。
 *
 * @remarks
 * 指定 `encoding: "utf-8"`，否则会按系统编码解码，Windows 上中文提交信息会乱码。
 * 命令以非零码退出时 `execSync` 会抛异常——`getPreviousTag` 正是靠这个判断「没有标签」。
 *
 * @param {string} command 要执行的命令。
 * @returns {string} 标准输出，已去掉首尾空白。
 * @throws {Error} 命令失败时抛出。
 * @example
 * git('git log -1 --pretty=format:%h'); // => "abc1234"
 */
function git(command) {
  return execSync(command, { encoding: "utf-8" }).trim();
}

/**
 * 取上一个版本标签名。
 *
 * @remarks
 * `--abbrev=0` 只输出标签名本身，不带 `-3-gabc123` 后缀；`--match "v*"` 只看版本标签。
 *
 * 从 `HEAD^` 而不是 `HEAD` 开始找：发布时新标签已经打在 `HEAD` 上，从 `HEAD` 找会
 * 找到它自己，区间就空了。仓库只有一个提交时 `HEAD^` 不存在，退回 `HEAD` 兜底。
 *
 * @returns {string} 形如 `v1.1.1` 的标签名；取不到时返回空字符串。
 */
function getPreviousTag() {
  // 找不到标签时 git 退出码非 0、execSync 抛异常，这里吞掉异常换下一个起点。
  for (const rev of ["HEAD^", "HEAD"]) {
    try {
      const tag = git(`git describe --tags --abbrev=0 --match "v*" ${rev}`);
      if (tag) return tag;
    } catch {
      // 该提交回溯不到 v* 标签，继续尝试下一个 rev。
    }
  }
  return "";
}

/**
 * 取提交列表。
 *
 * @remarks
 * 格式串 `%h%x09%s` 是「短哈希 + 制表符 + 标题」。用制表符分隔而不是空格，
 * 是因为标题里允许有空格、几乎不会有制表符，按 `\t` 切才不会把标题切碎。
 * `--no-merges` 跳过合并提交；`A..HEAD` 表示 A 之后到现在的提交（不含 A）。
 *
 * @param {string} sinceTag 起始标签（不含）；传空字符串表示取全部提交。
 * @returns {Commit[]} 提交数组，从新到旧。
 * @example
 * getCommits("v1.1.6"); // => [{ hash: "abc1234", subject: "feat: 新增 URL 清洗" }]
 */
function getCommits(sinceTag) {
  const range = sinceTag ? `${sinceTag}..HEAD` : "HEAD";
  const raw = git(`git log ${range} --no-merges --pretty=format:%h%x09%s`);
  // 空区间时输出是空字符串，split 会得到 [""]，必须提前挡掉。
  if (!raw) return [];
  return raw.split("\n").map((line) => {
    // 取第一个字段当 hash，剩下的全部拼回标题（标题理论上也可能含制表符）。
    const [hash, ...rest] = line.split("\t");
    return { hash, subject: rest.join("\t").trim() };
  });
}

/**
 * 把提交标题拆成「前缀」与「描述」。
 *
 * @remarks
 * 识别 `feat: xxx`、`feat(scope): xxx`、`fix!: xxx`。正则分段读：
 *
 *     ^(\w+)            捕获组 1 = 类型，如 feat
 *     (?:\([^)]*\))?    可选的作用域 (popup)；?: 表示这组不单独捕获
 *     !?                可选的感叹号（约定表示破坏性变更）
 *     :\s*              冒号加任意空白
 *     (.*)$             捕获组 2 = 描述
 *
 * 类型转小写，避免 `Feat:` 漏掉分组。
 *
 * @param {string} subject 提交标题。
 * @returns {{ type: string, description: string }} 前缀与描述；不匹配时前缀为空。
 * @example
 * splitSubject("feat(popup): 支持快捷键");
 * // => { type: "feat", description: "支持快捷键" }
 */
function splitSubject(subject) {
  const matched = subject.match(/^(\w+)(?:\([^)]*\))?!?:\s*(.*)$/);
  if (!matched) return { type: "", description: subject };
  // `feat:` 后面没写东西时描述是空串，退回整条标题，避免输出空列表项。
  return { type: matched[1].toLowerCase(), description: matched[2] || subject };
}

/**
 * 生成单个提交的列表项文本。
 *
 * @remarks
 * `GITHUB_REPOSITORY` 只有 CI 会注入（形如 `owner/repo`）。本地预览时拿不到，
 * 就退化成不带链接的短哈希，避免生成指向不存在仓库的死链。
 *
 * @param {Commit} commit 提交对象。
 * @param {string} description 去掉前缀后的描述。
 * @returns {string} 一行 Markdown 列表项。
 * @example
 * formatItem({ hash: "abc1234", subject: "feat: x" }, "新增 URL 清洗");
 * // => "- 新增 URL 清洗 (abc1234)"
 */
function formatItem(commit, description) {
  const repo = process.env.GITHUB_REPOSITORY;
  const link = repo ? `https://github.com/${repo}/commit/${commit.hash}` : "";
  return link
    ? `- ${description} ([${commit.hash}](${link}))`
    : `- ${description} (${commit.hash})`;
}

/**
 * 主流程：归类提交并输出 Markdown。
 *
 * @remarks
 * 先把提交按章节标题聚合好，再按 {@link SECTIONS} 的顺序输出，
 * 这样同一类提交不会因提交时间而散落，输出顺序也稳定。
 *
 * @returns {void}
 */
function main() {
  // ① 确定起点与提交列表；没有标签说明是首个版本，区间退化为全部历史。
  const previousTag = getPreviousTag();
  const commits = getCommits(previousTag);
  if (commits.length === 0) {
    console.log("本次发布没有新的提交。");
    return;
  }

  // ② 建「前缀 → 章节标题」查找表；同一标题对应多个前缀时只写入第一次。
  /** @type {Map<string, string>} */
  const titleByType = new Map();
  for (const section of SECTIONS) {
    if (!titleByType.has(section.type))
      titleByType.set(section.type, section.title);
  }

  // ③ 以章节标题为键聚合条目：ci 与 build 会落到同一个「构建与发布」里。
  /** @type {Map<string, string[]>} */
  const groups = new Map();
  for (const commit of commits) {
    const { type, description } = splitSubject(commit.subject);
    // `??` 只在左边是 null / undefined 时取右边；空字符串查不到表，也会落到兜底标题。
    const title = titleByType.get(type) ?? FALLBACK_TITLE;
    // 第一次遇到这个标题时先放空数组，再追加，避免对 undefined 调 push。
    if (!groups.has(title)) groups.set(title, []);
    groups.get(title).push(formatItem(commit, description));
  }

  // ④ 按 SECTIONS 的顺序输出；Set 去掉重复标题（「构建与发布」出现过两次）。
  const orderedTitles = [...new Set(SECTIONS.map((s) => s.title))];
  /** @type {string[]} */
  const lines = [];
  for (const title of orderedTitles) {
    const items = groups.get(title);
    if (!items || items.length === 0) continue;
    // 标题 + 空行 + 条目 + 空行：Markdown 里章节之间必须有空白行。
    lines.push(`### ${title}`, "", ...items, "");
  }

  // ⑤ 追加「完整对比」链接。
  if (previousTag) {
    const repo = process.env.GITHUB_REPOSITORY;
    // 终点优先用标签名，链接才显示成 v1.1.1...v1.1.3；本地没有 GITHUB_REF_NAME 时退回 HEAD。
    const headRef = process.env.GITHUB_REF_NAME || "HEAD";
    const compare = repo
      ? `https://github.com/${repo}/compare/${previousTag}...${headRef}`
      : "";
    lines.push(
      compare
        ? `**完整对比**：[${previousTag}...${headRef}](${compare})`
        : `**完整对比**：${previousTag}...${headRef}`,
    );
  } else {
    // 首个版本没有可比对的起点，明确标注。
    lines.push("**首个发布版本**");
  }

  console.log(lines.join("\n"));
}

// 顶层直接执行：任何未捕获异常都会让 Node 以非零码退出，工作流随即失败，
// 而不是拿一份空说明去发 Release。
main();
