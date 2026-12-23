import { execSync } from "node:child_process";

// 提交标题按 Conventional Commits 写（feat: / fix(scope): / …），这里按前缀分章节。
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

const FALLBACK_TITLE = "其他改动";

function git(command) {
  return execSync(command, { encoding: "utf-8" }).trim();
}

function getPreviousTag() {
  // 新标签已打在 HEAD 上，从 HEAD 找会找到它自己，所以先退一步从 HEAD^ 找。
  for (const rev of ["HEAD^", "HEAD"]) {
    try {
      const tag = git(`git describe --tags --abbrev=0 --match "v*" ${rev}`);
      if (tag) return tag;
    } catch {
      continue;
    }
  }
  return "";
}

function getCommits(sinceTag) {
  const range = sinceTag ? `${sinceTag}..HEAD` : "HEAD";
  const raw = git(`git log ${range} --no-merges --pretty=format:%h%x09%s`);
  if (!raw) return [];
  return raw.split("\n").map((line) => {
    const [hash, ...rest] = line.split("\t");
    return { hash, subject: rest.join("\t").trim() };
  });
}

function splitSubject(subject) {
  const matched = subject.match(/^(\w+)(?:\([^)]*\))?!?:\s*(.*)$/);
  if (!matched) return { type: "", description: subject };
  return { type: matched[1].toLowerCase(), description: matched[2] || subject };
}

function formatItem(commit, description) {
  // GITHUB_REPOSITORY 只有 Actions 里才有，本地预览退化成不带链接的短哈希。
  const repo = process.env.GITHUB_REPOSITORY;
  const link = repo ? `https://github.com/${repo}/commit/${commit.hash}` : "";
  return link
    ? `- ${description} ([${commit.hash}](${link}))`
    : `- ${description} (${commit.hash})`;
}

function main() {
  const previousTag = getPreviousTag();
  const commits = getCommits(previousTag);
  if (commits.length === 0) {
    console.log("本次发布没有新的提交。");
    return;
  }

  const titleByType = new Map();
  for (const section of SECTIONS) {
    if (!titleByType.has(section.type))
      titleByType.set(section.type, section.title);
  }

  // 键用标题而不是前缀，ci 与 build 才能合并进同一章节。
  const groups = new Map();
  for (const commit of commits) {
    const { type, description } = splitSubject(commit.subject);
    const title = titleByType.get(type) ?? FALLBACK_TITLE;
    if (!groups.has(title)) groups.set(title, []);
    groups.get(title).push(formatItem(commit, description));
  }

  const orderedTitles = [...new Set(SECTIONS.map((s) => s.title))];
  const lines = [];
  for (const title of orderedTitles) {
    const items = groups.get(title);
    if (!items || items.length === 0) continue;
    lines.push(`### ${title}`, "", ...items, "");
  }

  if (previousTag) {
    const repo = process.env.GITHUB_REPOSITORY;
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
    lines.push("**首个发布版本**");
  }

  console.log(lines.join("\n"));
}

main();
