/**
 * @fileoverview 按提交前缀生成分类好的 Release 说明。
 *
 * 用法：`node scripts/release-notes.mjs`，把 Markdown 输出到标准输出；发布工作流把它
 * 写成 Release 的 `body_path`。取上一个 `v*` 标签到 `HEAD` 之间的提交标题，
 * 按 `feat:` / `fix:` 等前缀归类；取不到上一个标签时（首个版本）列出全部提交。
 *
 * @remarks
 * **术语表**：第一次读这个文件，先把下面几条过一遍。
 *
 * - 标签（tag）：git 给某个提交起的固定名字，如 `v1.1.6`，用来标记版本。
 * - `HEAD`：当前所在提交的代号；`HEAD^` 是它的上一个提交。
 * - 捕获组：正则里用括号包住的部分会被单独取出，按顺序放进结果数组。
 * - `Map`：键值对集合，`get` / `set` / `has` 是常用方法；键是动态字符串时比普通对象好用。
 * - `Set`：自动去重的集合，`new Set([...])` 会丢掉重复项。
 * - 展开运算符 `...`：把数组摊开成一个个元素，`[...arr]` 就是「复制一份」。
 * - `??`（空值合并）：左边是 `null` / `undefined` 时取右边；其他值（包括空字符串）都算有效。
 * - 环境变量：`process.env.XXX` 读系统或 CI 注入的配置，本地通常没有，所以都要给兜底值。
 *
 * **为什么用 git 命令而不是 GitHub API**：不需要 token，本地敲一条命令就能预览下一版
 * 说明长什么样；CI 里 checkout 已经带完整历史，也不用额外授权。
 *
 * **注释约定**：JSDoc 只挂在常量、函数这类声明上方，语句内部一律用 `//`；摘要一句话，
 * 细节写进 `@remarks`。
 *
 * @module scripts/release-notes
 * @example
 * // node scripts/release-notes.mjs > RELEASE_NOTES.md
 */

// execSync：child_process 模块的同步执行函数——跑一条命令、等它结束、把输出返回。
// 本脚本只在命令行里跑几次 git，同步版最省心；要同时跑很多命令时才需要异步版。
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
 * **同标题合并**：一个标题可以对应多个前缀——`ci` 与 `build` 都归到「构建与发布」，
 * `chore` 与 `style` 都归到「其他改动」，输出时按标题合并成一节。
 *
 * **兜底**：不在这张表里的前缀（含完全没有前缀的提交）一律落到 {@link FALLBACK_TITLE}。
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
 * **为什么要指定 `encoding: "utf-8"`**：不指定时 Node 会按系统默认编码解码，
 * Windows 上中文提交信息会变成乱码。
 *
 * **为什么要 `trim()`**：命令输出结尾带换行，不去掉会让后续的字符串比较、拼接出错。
 *
 * **为什么用同步版**：脚本按顺序取一次标签、取一次日志，没有并发需求；
 * 同步写法出错会直接抛异常，比回调好排查。
 *
 * @param {string} command 要执行的 git 命令。
 * @returns {string} 命令的标准输出，已去掉首尾空白。
 * @throws {Error} 命令以非零码退出时抛出；`getPreviousTag` 正是靠这个行为判断「没有标签」。
 * @example
 * git('git log -1 --pretty=format:%h');
 * // => "abc1234"
 */
function git(command) {
  return execSync(command, { encoding: "utf-8" }).trim();
}

/**
 * 取上一个版本标签名。
 *
 * @remarks
 * **`describe` 的参数**：`--tags` 表示把标签都算上，`--abbrev=0` 只输出标签名
 * （不要 `-3-gabc123` 那样的后缀），`--match "v*"` 只看 `v` 开头的版本标签。
 *
 * **为什么用 `HEAD^` 而不是 `HEAD`**：发布时新标签已经打在当前提交上了，
 * 从 `HEAD` 往回找会找到它自己，区间就变成空的；从上一个提交找才是真正的「上一版」。
 *
 * **为什么还要退回 `HEAD`**：仓库只有一个提交时 `HEAD^` 不存在，命令会报错；
 * 这时退回 `HEAD`，首个版本也能拿到一个合理起点（后续 `git log` 会列出全部提交）。
 *
 * **为什么用 try/catch 当探测**：git 找不到标签时退出码非 0，`execSync` 会抛异常。
 * 这里不关心错误内容，只关心「这条路走不通」，所以直接把异常吞掉换下一种写法。
 *
 * @returns {string} 形如 `v1.1.1` 的标签名；取不到时返回空字符串。
 */
function getPreviousTag() {
  // 依次尝试两种起点，先近后远；哪一个成功就立刻返回。
  for (const rev of ["HEAD^", "HEAD"]) {
    try {
      const tag = git(`git describe --tags --abbrev=0 --match "v*" ${rev}`);
      if (tag) return tag;
    } catch {
      // 该提交回溯不到任何 v* 标签（例如首个版本），继续尝试下一个 rev。
    }
  }
  return "";
}

/**
 * 取提交列表。
 *
 * @remarks
 * **格式串**：`%h%x09%s` 里 `%h` 是短哈希、`%s` 是标题、`%x09` 是制表符。
 * 用制表符分隔而不是空格，是因为标题里允许有空格，但几乎不会有制表符——
 * 按 `\t` 切分才不会把标题切碎。
 *
 * **`--no-merges`**：跳过合并提交，它们没有实际改动，写进发布说明只是占位。
 *
 * **区间写法**：`A..HEAD` 表示「A 之后到现在的提交」，不含 A 本身。
 *
 * @param {string} sinceTag 起始标签（不含该标签本身）；传空字符串表示取全部提交。
 * @returns {Commit[]} 提交数组，按时间从新到旧。
 * @example
 * getCommits("v1.1.6");
 * // => [{ hash: "abc1234", subject: "feat: 新增 URL 清洗" }, ...]
 */
function getCommits(sinceTag) {
  // 没有上一个标签时退化为 `git log HEAD`，即列出全部历史。
  const range = sinceTag ? `${sinceTag}..HEAD` : "HEAD";
  const raw = git(`git log ${range} --no-merges --pretty=format:%h%x09%s`);
  // 空仓库或区间内没有提交时，输出是空字符串，split 会得到 [""]，必须提前挡掉。
  if (!raw) return [];
  return raw.split("\n").map((line) => {
    // 解构 + 剩余参数：第一个字段给 hash，剩下的全部收进 rest 数组。
    // 标题自身可能含制表符（极少见），所以用 rest.join("\t") 拼回去，
    // 而不是只取 [1]、丢掉后半段。
    const [hash, ...rest] = line.split("\t");
    return { hash, subject: rest.join("\t").trim() };
  });
}

/**
 * 把提交标题拆成「前缀」与「描述」。
 *
 * @remarks
 * 识别 `feat: xxx`、`feat(scope): xxx`、`fix!: xxx` 这些写法，正则分段读：
 *
 *     ^(\w+)              开头一段字母数字，捕获组 1 = 类型，如 feat
 *     (?:\([^)]*\))?      可选的括号作用域，如 (popup)；?: 表示这组不单独捕获
 *     !?                  可选的感叹号，约定表示破坏性变更
 *     :\s*                冒号加任意空白
 *     (.*)$               捕获组 2 = 剩下的描述
 *
 * 类型统一转小写，避免 `Feat:` 这种写法漏掉分组。
 *
 * @param {string} subject 提交标题。
 * @returns {{ type: string, description: string }} 前缀（小写）与去掉前缀后的描述；
 *   不匹配时前缀为空、描述为原文。
 * @example
 * splitSubject("feat(popup): 支持快捷键");
 * // => { type: "feat", description: "支持快捷键" }
 */
function splitSubject(subject) {
  const matched = subject.match(/^(\w+)(?:\([^)]*\))?!?:\s*(.*)$/);
  // match 不中时返回 null，这里退回「无前缀」，让整条标题原样进入兜底分类。
  if (!matched) return { type: "", description: subject };
  // `feat:` 后面什么都没写时 matched[2] 是空串，退回整条标题，避免输出一个空列表项。
  return { type: matched[1].toLowerCase(), description: matched[2] || subject };
}

/**
 * 生成单个提交的列表项文本。
 *
 * @remarks
 * **为什么要判断 `GITHUB_REPOSITORY`**：只有 CI 会注入这个变量（形如 `owner/repo`）。
 * 本地预览时拿不到，就退化成不带链接的短哈希，不至于生成指向不存在仓库的死链。
 *
 * 输出形如 `- 描述 ([abc1234](链接))`，链接部分是标准 Markdown 语法。
 *
 * @param {Commit} commit 提交对象。
 * @param {string} description 去掉类型前缀后的描述。
 * @returns {string} 一行 Markdown 列表项。
 * @example
 * formatItem({ hash: "abc1234", subject: "feat: x" }, "新增 URL 清洗");
 * // => "- 新增 URL 清洗 (abc1234)"
 */
function formatItem(commit, description) {
  const repo = process.env.GITHUB_REPOSITORY;
  // 三元的嵌套：有仓库名就生成提交链接，没有就留空字符串。
  const link = repo ? `https://github.com/${repo}/commit/${commit.hash}` : "";
  return link
    ? `- ${description} ([${commit.hash}](${link}))`
    : `- ${description} (${commit.hash})`;
}

/**
 * 主流程：归类提交并输出 Markdown。
 *
 * @remarks
 * **结构是「先建索引，再按固定顺序渲染」**：先把提交按章节标题聚合好，
 * 再按 {@link SECTIONS} 的顺序输出。这样同一类提交不会因为提交时间而散落各处，
 * 输出顺序也和提交顺序无关，稳定可预期。
 *
 * **六步**：① 取上一个标签 → ② 取提交列表 → ③ 建「前缀 → 标题」映射 →
 * ④ 按标题分组 → ⑤ 按固定顺序渲染 → ⑥ 追加对比链接。
 *
 * @returns {void}
 * @example
 * // 由文件末尾直接调用，输出到 stdout：
 * // ### 新功能
 * // - 新增 URL 清洗 (abc1234)
 */
function main() {
  // ① 先确定起点标签；没有标签说明是首个版本，区间会退化为全部历史。
  const previousTag = getPreviousTag();
  const commits = getCommits(previousTag);
  // 区间里没有提交时不输出空的章节标题，留一句人话即可。
  if (commits.length === 0) {
    console.log("本次发布没有新的提交。");
    return;
  }

  // ③ 建「前缀 → 章节标题」的查找表。同一标题可能对应多个前缀（如 ci 与 build），
  // 只在第一次遇到时写入，避免后来的覆盖前面的。
  /** @type {Map<string, string>} */
  const titleByType = new Map();
  for (const section of SECTIONS) {
    if (!titleByType.has(section.type))
      titleByType.set(section.type, section.title);
  }

  // ④ 以章节标题为键聚合条目：ci 和 build 会落到同一个「构建与发布」里。
  /** @type {Map<string, string[]>} */
  const groups = new Map();
  for (const commit of commits) {
    const { type, description } = splitSubject(commit.subject);
    // `??` 只在左边是 null / undefined 时取右边；没匹配到的前缀是空字符串，
    // 空字符串查不到表，返回 undefined，于是落到兜底标题。
    const title = titleByType.get(type) ?? FALLBACK_TITLE;
    // 第一次遇到这个标题时先放一个空数组，再往里追加，避免 undefined.push 报错。
    if (!groups.has(title)) groups.set(title, []);
    groups.get(title).push(formatItem(commit, description));
  }

  // ⑤ 按 SECTIONS 里出现的顺序输出章节。
  // Set 负责去掉重复标题（「构建与发布」在表里出现两次），
  // 展开运算符再把它变回数组，顺序就是首次出现的次序。
  const orderedTitles = [...new Set(SECTIONS.map((s) => s.title))];
  /** @type {string[]} */
  const lines = [];
  for (const title of orderedTitles) {
    const items = groups.get(title);
    // 没有条目的章节整节跳过，不在说明里留下空标题。
    if (!items || items.length === 0) continue;
    // 标题、一个空行、若干条目、再一个空行：
    // Markdown 里章节之间必须有空白行，否则会和下一节粘成一坨。
    lines.push(`### ${title}`, "", ...items, "");
  }

  // ⑥ 追加「完整对比」链接。
  if (previousTag) {
    const repo = process.env.GITHUB_REPOSITORY;
    // 终点用标签名而不是 HEAD，链接才会显示成 v1.1.1...v1.1.3；
    // 本地没有 GITHUB_REF_NAME 时退回 HEAD，链接就变成 v1.1.1...HEAD。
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
    // 首个版本没有可比对的起点，明确标注，避免读者去点一个不存在的对比链接。
    lines.push("**首个发布版本**");
  }

  // 用空行把所有行拼起来，一次写出去，比逐行 console.log 更清爽。
  console.log(lines.join("\n"));
}

// 顶层直接执行：任何未捕获异常（如 git 命令失败）都会让 Node 以非零码退出，
// 工作流会立刻失败，而不是拿一份空说明去发 Release。
main();
