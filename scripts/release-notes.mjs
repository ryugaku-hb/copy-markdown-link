/**
 * @fileoverview 按提交前缀生成分类好的 Release 说明。
 *
 * 这个脚本干什么：GitHub 上发布新版本（Release）时，页面要有一段「本次更新了什么」
 * 的说明。手写容易漏、格式也乱，本脚本从 git 提交历史自动生成：
 * 读取「上一个版本标签 → 当前」之间的提交，按提交标题的前缀归类成
 * 「新功能 / 修复 / 性能 / …」几个章节，输出 Markdown 文本。
 *
 * 它依赖一套提交命名约定叫 Conventional Commits（约定式提交）：
 * 提交标题写成「类型: 描述」，如 `feat: 新增 URL 清洗`、`fix(popup): 修复闪退`。
 * 前缀就是这里的分类依据；没按约定写的提交会统一落进「其他改动」，不会丢。
 *
 * 用法：`node scripts/release-notes.mjs`，结果打印到标准输出（终端）。
 * 发布工作流（release.yml）里用 `> RELEASE_NOTES.md` 把输出重定向成文件，
 * 再交给发布动作写进 Release 正文。
 *
 * 两个新手背景知识：
 * 1. 后缀 .mjs = 强制按 ESM（import/export 的新式模块格式）运行。
 *    本文件是纯 JS（不是 TS），不在 tsconfig 类型检查范围内，
 *    由 ESLint 按普通 JS 规则检查（eslint.config.mjs 里 **\/*.mjs 那一段）。
 *    下面的 @typedef / @param 等 JSDoc 注释不影响运行，只给编辑器提供类型提示。
 * 2. git 标签（tag）= 给某次提交起的永久名字，本项目每次发版打一个 v 开头的
 *    标签（如 v1.1.6），所以「上一个标签」就是「上一个发布版本」。
 *
 * @module scripts/release-notes
 * @example
 * // node scripts/release-notes.mjs > RELEASE_NOTES.md
 */

// node:child_process 的 execSync：在脚本里执行一条 shell 命令（这里是 git），
// 同步等待它跑完，把命令打印的内容（标准输出）作为字符串返回。
// 「同步」= 命令没跑完就停在这行，不用处理回调；脚本只跑几条 git，同步版最省心。
// node: 前缀显式标明这是 Node 内置模块，不会被同名 npm 包顶上。
import { execSync } from "node:child_process";

/**
 * Release 说明里的一个章节定义（类型声明，给编辑器看的，不产生运行代码）。
 *
 * @typedef {Object} Section
 * @property {string} type 提交前缀，如 `feat`。
 * @property {string} title 章节标题，如「新功能」。
 */

/**
 * 一条提交记录（类型声明）。
 *
 * @typedef {Object} Commit
 * @property {string} hash 短哈希，如 `abc1234`。哈希是提交的唯一编号，
 *   完整的是 40 位十六进制串，取前 7 位就够区分，链接到 GitHub 也能用。
 * @property {string} subject 提交标题原文（提交信息的第一行）。
 */

/**
 * 章节定义表，数组顺序就是输出顺序。
 *
 * @remarks
 * 这些前缀来自 Conventional Commits 约定：feat=新功能、fix=修复、perf=性能优化、
 * refactor=重构（不改功能的代码调整）、docs=文档、test=测试、ci/build=持续集成与构建、
 * chore/style=杂项与格式。
 *
 * 同一标题可以对应多个前缀（`ci` 与 `build` 都归「构建与发布」），输出时按标题合并；
 * 不在表里的前缀（包括没写前缀的提交）落到 {@link FALLBACK_TITLE}。
 * 想调整章节顺序或增删分类，改这个数组就行，其余代码不用动。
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
 * 未命中任何前缀时的归类标题（兜底分类，保证没有提交被丢掉）。
 *
 * @constant {string}
 */
const FALLBACK_TITLE = "其他改动";

/**
 * 执行一条 git 命令，返回去掉首尾空白的输出。
 *
 * @remarks
 * 指定 `encoding: "utf-8"`，否则返回的是二进制 Buffer，且按系统编码解码时
 * Windows 上的中文提交信息会乱码。`.trim()` 去掉首尾空白和末尾换行，
 * 免得拼进 Markdown 时多出空行。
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
 * git describe 各参数的含义：
 * - `--tags`：把普通标签也算进来（默认只认「附注标签」）；
 * - `--abbrev=0`：只输出标签名本身，不带 `-3-gabc123` 这种「之后又有几个提交」的后缀；
 * - `--match "v*"`：只看 v 开头的版本标签，忽略其他用途的标签。
 * 整体效果：从指定提交往回找，返回最近的一个 v* 标签名。
 *
 * 为什么从 `HEAD^` 而不是 `HEAD` 开始找：`HEAD` = 当前最新提交，`HEAD^` = 它的上一个。
 * 发布时新标签已经打在 `HEAD` 上（release.yml 先打标签再跑本脚本），从 `HEAD` 找会
 * 找到刚打的新标签自己，「上一版到当前」的区间就空了。所以先退一步从 `HEAD^` 找。
 * 仓库只有一个提交时 `HEAD^` 不存在（git 报错），退回 `HEAD` 兜底——
 * 首个版本本来就该列出全部提交。
 *
 * @returns {string} 形如 `v1.1.1` 的标签名；取不到时返回空字符串。
 */
function getPreviousTag() {
  // try/catch = 「试着执行，出错就接住」：找不到标签时 git 退出码非 0、
  // execSync 抛异常，这里吞掉异常换下一个起点继续试，而不是让整个脚本崩掉。
  for (const rev of ["HEAD^", "HEAD"]) {
    try {
      const tag = git(`git describe --tags --abbrev=0 --match "v*" ${rev}`);
      if (tag) return tag;
    } catch {
      // 该提交回溯不到 v* 标签，继续尝试下一个 rev。
    }
  }
  // 两个起点都找不到 → 返回空串，调用方据此判定「首个版本」。
  return "";
}

/**
 * 取提交列表。
 *
 * @remarks
 * git log 各参数的含义：
 * - `A..HEAD`：A 之后到当前提交之间的提交（不含 A 本身）；不带范围直接写 HEAD
 *   就是全部历史。
 * - `--no-merges`：跳过合并提交（merge 提交只是把两条历史合到一起，没有实际改动，
 *   列进更新说明是噪音）。
 * - `--pretty=format:%h%x09%s`：自定义每行输出格式。%h=短哈希，%x09=制表符
 *   （Tab 的十六进制写法），%s=提交标题。即每行「短哈希<Tab>标题」。
 *
 * 为什么用制表符分隔而不是空格：标题里允许有空格、几乎不会有制表符，
 * 按 `\t` 切才不会把标题切碎。
 *
 * @param {string} sinceTag 起始标签（不含）；传空字符串表示取全部提交。
 * @returns {Commit[]} 提交数组，从新到旧（git log 的默认顺序）。
 * @example
 * getCommits("v1.1.6"); // => [{ hash: "abc1234", subject: "feat: 新增 URL 清洗" }]
 */
function getCommits(sinceTag) {
  // 三元表达式：有标签就取「标签..HEAD」区间，没有（空串）就取全部历史。
  const range = sinceTag ? `${sinceTag}..HEAD` : "HEAD";
  const raw = git(`git log ${range} --no-merges --pretty=format:%h%x09%s`);
  // 空区间时输出是空字符串，split 会得到 [""]（含一个空串的数组），必须提前挡掉，
  // 否则会凭空多出一条 hash 为空的假提交。
  if (!raw) return [];
  return raw.split("\n").map((line) => {
    // 解构赋值：第一个字段当 hash，...rest 收集剩下的全部字段。
    // 标题理论上也可能含制表符，所以剩下的要用 join 拼回去，不能只取第二段。
    const [hash, ...rest] = line.split("\t");
    return { hash, subject: rest.join("\t").trim() };
  });
}

/**
 * 把提交标题拆成「前缀」与「描述」。
 *
 * @remarks
 * 识别 `feat: xxx`、`feat(scope): xxx`、`fix!: xxx` 三种写法
 * （scope=作用域，标明改动范围；!=约定里的破坏性变更标记）。正则逐段读：
 *
 *     ^(\w+)            行首开始，捕获组 1 = 类型；\w 匹配字母/数字/下划线，+ 表示至少一个
 *     (?:\([^)]*\))?    可选的作用域 (popup)：\(...\) 匹配一对括号，[^)]* 是括号内任意内容；
 *                       ?: 表示这组只参与匹配、不单独捕获（我们不需要作用域内容）；
 *                       末尾 ? 表示整段可有可无
 *     !?                可选的感叹号（约定表示破坏性变更），有或没有都认
 *     :\s*              冒号加任意个空白（\s 匹配空格/制表符等，* 表示零个或多个）
 *     (.*)$             捕获组 2 = 描述，.* 匹配到行尾（$）
 *
 * match() 匹配成功返回数组（[0]=整条匹配，[1]=组1，[2]=组2），失败返回 null。
 * 类型转小写（toLowerCase），避免 `Feat:` 这种大写写法漏掉分组。
 *
 * @param {string} subject 提交标题。
 * @returns {{ type: string, description: string }} 前缀与描述；不匹配时前缀为空。
 * @example
 * splitSubject("feat(popup): 支持快捷键");
 * // => { type: "feat", description: "支持快捷键" }
 */
function splitSubject(subject) {
  const matched = subject.match(/^(\w+)(?:\([^)]*\))?!?:\s*(.*)$/);
  // 没按约定写前缀 → type 给空串，描述保留整条标题，后面会落进兜底分类。
  if (!matched) return { type: "", description: subject };
  // `feat:` 后面没写东西时描述是空串（|| 左边为假取右边），退回整条标题，
  // 避免输出「- 」这种空列表项。
  return { type: matched[1].toLowerCase(), description: matched[2] || subject };
}

/**
 * 生成单个提交的列表项文本（一行 Markdown）。
 *
 * @remarks
 * `process.env` 是环境变量表（操作系统/CI 传给进程的键值对）。
 * `GITHUB_REPOSITORY` 只有 GitHub Actions 会注入（形如 `owner/repo`）。
 * 本地预览时拿不到（undefined），就退化成不带链接的短哈希，
 * 避免生成指向不存在仓库的死链。三元表达式按「有没有仓库名」二选一。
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
 * 这样同一类提交不会因提交时间而散落，输出顺序也稳定（不受提交先后影响）。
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

  // ② 建「前缀 → 章节标题」查找表。
  // Map = 键值对容器（类似对象，但键的存取用 .get/.set/.has 方法，语义更明确）。
  // 同一标题对应多个前缀时只写入第一次（has 检查防止覆盖，其实值相同，防的是重复写入）。
  /** @type {Map<string, string>} */
  const titleByType = new Map();
  for (const section of SECTIONS) {
    if (!titleByType.has(section.type))
      titleByType.set(section.type, section.title);
  }

  // ③ 以章节标题为键聚合条目：ci 与 build 会落到同一个「构建与发布」里。
  // 注意键是「标题」不是「前缀」——这正是多个前缀能合并进同一章节的原因。
  /** @type {Map<string, string[]>} */
  const groups = new Map();
  for (const commit of commits) {
    const { type, description } = splitSubject(commit.subject);
    // `??`（空值合并）只在左边是 null / undefined 时取右边；
    // Map.get 查不到键返回 undefined，所以未知前缀（含空串）都会落到兜底标题。
    const title = titleByType.get(type) ?? FALLBACK_TITLE;
    // 第一次遇到这个标题时先放空数组，再追加，避免对 undefined 调 push 报错。
    if (!groups.has(title)) groups.set(title, []);
    groups.get(title).push(formatItem(commit, description));
  }

  // ④ 按 SECTIONS 的顺序输出。
  // Set = 自动去重的集合：「构建与发布」「其他改动」各出现两次，去重后只留一份；
  // Set 保留插入顺序，所以章节顺序仍与 SECTIONS 一致。... 展开成数组。
  const orderedTitles = [...new Set(SECTIONS.map((s) => s.title))];
  /** @type {string[]} */
  const lines = [];
  for (const title of orderedTitles) {
    const items = groups.get(title);
    // 本次没有这类提交就跳过（continue = 跳过本轮循环进入下一轮），不输出空章节。
    if (!items || items.length === 0) continue;
    // 标题 + 空行 + 条目 + 空行：Markdown 里章节之间必须有空白行，否则渲染会粘连。
    lines.push(`### ${title}`, "", ...items, "");
  }

  // ⑤ 追加「完整对比」链接：GitHub 的 compare 页面能看两个版本间的全部差异。
  if (previousTag) {
    const repo = process.env.GITHUB_REPOSITORY;
    // GITHUB_REF_NAME = CI 里触发发布的引用名（这里就是新标签名，如 v1.1.7）。
    // 终点优先用它，链接才显示成 v1.1.1...v1.1.3；本地没有这个变量时退回 HEAD。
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

  // join("\n") 把数组拼成多行文本一次性输出；console.log 末尾自带一个换行。
  console.log(lines.join("\n"));
}

// 顶层直接执行：任何未捕获异常都会让 Node 以非零码退出，工作流随即失败，
// 而不是拿一份空说明去发 Release。
main();
