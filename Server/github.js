const SAFE_SEGMENT_RE = /^[A-Za-z0-9_.-]+$/;
const SAFE_GIST_ID_RE = /^[A-Za-z0-9]+$/;
const LINE_HASH_RE = /^#L(\d+)(?:-L?(\d+))?$/i;

const IGNORED_PATH_PARTS = new Set([
  "node_modules",
  ".git",
  "dist",
  "build",
  ".next",
  "coverage",
  "__pycache__",
  ".venv",
  "venv",
  "target",
  "vendor",
]);

const SKIPPED_FILES = new Set([
  "package-lock.json",
  "yarn.lock",
  "pnpm-lock.yaml",
  "bun.lockb",
  "poetry.lock",
  "Cargo.lock",
]);

const BINARY_EXTENSIONS = new Set([
  "png", "jpg", "jpeg", "gif", "webp", "ico", "bmp", "tiff",
  "pdf", "zip", "tar", "gz", "7z", "rar",
  "woff", "woff2", "ttf", "otf", "eot",
  "mp3", "mp4", "wav", "mov", "avi", "webm",
  "exe", "dll", "so", "dylib", "wasm", "pyc", "class", "jar",
]);

const EXTENSION_LANGUAGES = {
  js: "javascript",
  mjs: "javascript",
  cjs: "javascript",
  jsx: "javascript (JSX)",
  ts: "typescript",
  tsx: "typescript (TSX)",
  py: "python",
  java: "java",
  go: "go",
  rs: "rust",
  rb: "ruby",
  php: "php",
  c: "c",
  cpp: "cpp",
  h: "c/c++",
  cs: "csharp",
  swift: "swift",
  kt: "kotlin",
  sh: "bash",
  sql: "sql",
  html: "html",
  css: "css",
  scss: "scss",
  json: "json",
  yaml: "yaml",
  yml: "yaml",
  md: "markdown",
  toml: "toml",
};

const KEY_MANIFEST_NAMES = [
  "package.json",
  "pyproject.toml",
  "requirements.txt",
  "cargo.toml",
  "go.mod",
  "pom.xml",
  "dockerfile",
];

const ENTRY_POINT_PATTERN = /(^|\/)(index|main|app|server|cli|lib)\.(js|jsx|ts|tsx|py|go|rs|java|rb)$/i;

export class GithubFetchError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = "GithubFetchError";
    this.status = status;
  }
}

function assertSafeSegment(value, label) {
  if (!value || !SAFE_SEGMENT_RE.test(value) || value === "." || value === "..") {
    throw new GithubFetchError(`Invalid GitHub ${label}.`, 400);
  }
}

function assertSafePathSegments(segments) {
  for (const seg of segments) {
    if (!seg || seg === "." || seg === "..") {
      throw new GithubFetchError("Invalid file path in GitHub URL.", 400);
    }
  }
}

export function inferLanguage(filePath) {
  if (!filePath) return "unknown language";
  const ext = filePath.split(".").pop()?.toLowerCase();
  return EXTENSION_LANGUAGES[ext] || "unknown language";
}

function isBinaryOrIgnored(filePath) {
  const parts = filePath.split("/");
  if (parts.some((p) => IGNORED_PATH_PARTS.has(p))) return true;
  const filename = parts[parts.length - 1];
  if (SKIPPED_FILES.has(filename)) return true;
  const ext = filename.includes(".") ? filename.split(".").pop().toLowerCase() : "";
  return BINARY_EXTENSIONS.has(ext);
}

export function parseGithubUrl(rawInput) {
  if (typeof rawInput !== "string" || !rawInput.trim()) {
    throw new GithubFetchError("Please provide a GitHub URL.", 400);
  }

  let normalized = rawInput.trim();
  if (!/^https?:\/\//i.test(normalized)) {
    normalized = `https://${normalized}`;
  }

  if (/(^|\/)(\.\.|%2e%2e)(\/|$)/i.test(normalized)) {
    throw new GithubFetchError("Invalid path traversal in GitHub URL.", 400);
  }

  let parsed;
  try {
    parsed = new URL(normalized);
  } catch {
    throw new GithubFetchError("Invalid URL format. Please paste a valid GitHub link.", 400);
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new GithubFetchError("Only HTTP/HTTPS GitHub links are supported.", 400);
  }

  const host = parsed.hostname.toLowerCase();
  const segments = parsed.pathname.split("/").filter(Boolean).map(decodeURIComponent);

  if (host === "gist.github.com") {
    let gistId = null;
    let owner = null;
    if (segments.length === 1 && SAFE_GIST_ID_RE.test(segments[0])) {
      gistId = segments[0];
    } else if (segments.length >= 2 && SAFE_GIST_ID_RE.test(segments[1])) {
      assertSafeSegment(segments[0], "owner");
      owner = segments[0];
      gistId = segments[1];
    }
    if (!gistId) {
      throw new GithubFetchError("Could not recognize a valid GitHub Gist ID in that link.", 400);
    }
    return {
      kind: "gist",
      owner,
      gistId,
      url: `https://gist.github.com/${owner ? `${owner}/` : ""}${gistId}`,
    };
  }

  if (host === "raw.githubusercontent.com") {
    if (segments.length < 4) {
      throw new GithubFetchError("Invalid raw.githubusercontent.com file URL.", 400);
    }
    const [owner, repo, ref, ...pathParts] = segments;
    assertSafeSegment(owner, "owner");
    assertSafeSegment(repo, "repository");
    assertSafePathSegments(pathParts);
    const path = pathParts.join("/");
    return {
      kind: "raw",
      owner,
      repo,
      ref,
      path,
      rawTail: segments.slice(2).map(encodeURIComponent).join("/"),
      url: `https://github.com/${owner}/${repo}/blob/${ref}/${path}`,
    };
  }

  if (host !== "github.com" && host !== "www.github.com") {
    throw new GithubFetchError(
      "Please paste a link from github.com, gist.github.com, or raw.githubusercontent.com.",
      400
    );
  }

  if (segments.length < 2) {
    throw new GithubFetchError(
      "Please paste a full GitHub repository or file URL (e.g. https://github.com/owner/repo).",
      400
    );
  }

  const owner = segments[0];
  const repo = segments[1].replace(/\.git$/i, "");
  assertSafeSegment(owner, "owner");
  assertSafeSegment(repo, "repository");

  if (segments.length === 2) {
    return {
      kind: "repo",
      owner,
      repo,
      url: `https://github.com/${owner}/${repo}`,
    };
  }

  const mode = segments[2];
  if (mode === "blob" && segments.length >= 5) {
    const ref = segments[3];
    const pathParts = segments.slice(4);
    assertSafePathSegments(pathParts);
    const path = pathParts.join("/");
    const lineMatch = parsed.hash ? LINE_HASH_RE.exec(parsed.hash) : null;
    const lines = lineMatch
      ? {
          start: Number(lineMatch[1]),
          end: Number(lineMatch[2] || lineMatch[1]),
        }
      : null;

    return {
      kind: "blob",
      owner,
      repo,
      ref,
      path,
      rawTail: segments.slice(3).map(encodeURIComponent).join("/"),
      lines,
      url: `https://github.com/${owner}/${repo}/blob/${ref}/${path}${parsed.hash || ""}`,
    };
  }

  if (mode === "tree" && segments.length >= 4) {
    const ref = segments[3];
    const pathParts = segments.slice(4);
    assertSafePathSegments(pathParts);
    const path = pathParts.join("/");
    return {
      kind: "tree",
      owner,
      repo,
      ref,
      path,
      url: `https://github.com/${owner}/${repo}/tree/${ref}${path ? `/${path}` : ""}`,
    };
  }

  // Fallback for URLs like /owner/repo/issues or /owner/repo/releases -> treat as repo if only extra tabs
  if (["issues", "pulls", "actions", "releases", "wiki"].includes(mode)) {
    throw new GithubFetchError(
      "Please paste a GitHub repository, folder, file, or Gist URL (issues/PR pages are not supported yet).",
      400
    );
  }

  return {
    kind: "repo",
    owner,
    repo,
    url: `https://github.com/${owner}/${repo}`,
  };
}

function buildGithubHeaders(token, accept = "application/vnd.github+json") {
  const headers = {
    Accept: accept,
    "User-Agent": "Codesplain-App",
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

async function githubFetch(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    signal: AbortSignal.timeout(10_000),
  });
  if (res.status === 404) {
    throw new GithubFetchError(
      "GitHub resource not found. Make sure the repository or file is public and the URL is correct.",
      404
    );
  }
  if (res.status === 403 || res.status === 429) {
    const remaining = res.headers.get("x-ratelimit-remaining");
    if (remaining === "0" || res.status === 429) {
      throw new GithubFetchError(
        "GitHub API rate limit reached. Please try again in a few minutes.",
        429
      );
    }
    throw new GithubFetchError("Access to this GitHub resource was forbidden (it may be private).", 403);
  }
  if (!res.ok) {
    throw new GithubFetchError(`GitHub returned status ${res.status}.`, 502);
  }
  return res;
}

function truncateText(text, maxChars) {
  if (text.length <= maxChars) return { text, truncated: false };
  return {
    text: `${text.slice(0, maxChars)}\n\n... [truncated to ${maxChars.toLocaleString()} characters]`,
    truncated: true,
  };
}

function formatLineSlice(content, lines) {
  if (!lines) return content;
  const allLines = content.split("\n");
  const start = Math.max(1, lines.start);
  const end = Math.min(allLines.length, Math.max(start, lines.end));
  const contextStart = Math.max(1, start - 15);
  const contextEnd = Math.min(allLines.length, end + 15);

  const numbered = [];
  for (let i = contextStart; i <= contextEnd; i++) {
    const marker = i >= start && i <= end ? ">" : " ";
    numbered.push(`${marker} ${String(i).padStart(4, " ")} | ${allLines[i - 1]}`);
  }
  return numbered.join("\n");
}

async function fetchSingleFile(parsed, token) {
  const encodePath = (p) => p.split("/").map(encodeURIComponent).join("/");
  let content = null;

  try {
    const apiUrl = `https://api.github.com/repos/${encodeURIComponent(parsed.owner)}/${encodeURIComponent(
      parsed.repo
    )}/contents/${encodePath(parsed.path)}?ref=${encodeURIComponent(parsed.ref)}`;
    const res = await githubFetch(apiUrl, {
      headers: buildGithubHeaders(token, "application/vnd.github.raw+json"),
    });
    content = await res.text();
  } catch (err) {
    // Support branch names containing slashes (e.g. feat/auth) via raw.githubusercontent.com
    if (err?.status === 404 && parsed.rawTail) {
      const rawUrl = `https://raw.githubusercontent.com/${encodeURIComponent(
        parsed.owner
      )}/${encodeURIComponent(parsed.repo)}/${parsed.rawTail}`;
      const rawRes = await githubFetch(rawUrl, { headers: { "User-Agent": "Codesplain-App" } });
      content = await rawRes.text();
    } else {
      throw err;
    }
  }

  const language = inferLanguage(parsed.path);
  const prepared = parsed.lines ? formatLineSlice(content, parsed.lines) : content;
  const { text, truncated } = truncateText(prepared, 38_000);

  const lineInfo = parsed.lines
    ? ` (focusing on lines ${parsed.lines.start}-${parsed.lines.end}, marked with ">")`
    : "";

  return {
    language,
    meta: {
      kind: "file",
      title: `${parsed.owner}/${parsed.repo}`,
      subtitle: parsed.path,
      url: parsed.url,
      branch: parsed.ref,
      language,
      lines: parsed.lines || null,
      truncated,
      filesIncluded: [parsed.path],
    },
    promptContext: [
      `GitHub File: ${parsed.owner}/${parsed.repo}/${parsed.path} (branch/ref: ${parsed.ref})${lineInfo}`,
      `Detected Language: ${language}`,
      "",
      `\`\`\`${language}`,
      text,
      "\`\`\`",
    ].join("\n"),
  };
}

function scoreRepoFile(filePath) {
  const lower = filePath.toLowerCase();
  const base = lower.split("/").pop();
  if (/^readme(\.md|\.txt|\.rst)?$/i.test(base) && !lower.includes("/")) return 100;
  if (KEY_MANIFEST_NAMES.includes(base) && lower.split("/").length <= 2) return 90;
  if (ENTRY_POINT_PATTERN.test(lower)) return 75 - lower.split("/").length * 5;
  if (/^src\/[^/]+\.(js|jsx|ts|tsx|py|go|rs|java)$/.test(lower)) return 60;
  return 20 - lower.split("/").length * 3;
}

async function fetchRawFileSafe(owner, repo, branch, path, token) {
  const encodePath = path.split("/").map(encodeURIComponent).join("/");
  const url = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(
    repo
  )}/contents/${encodePath}?ref=${encodeURIComponent(branch)}`;
  const res = await fetch(url, {
    headers: buildGithubHeaders(token, "application/vnd.github.raw+json"),
    signal: AbortSignal.timeout(8_000),
  });
  if (!res.ok) return null;
  return await res.text();
}

async function fetchRepoOrTree(parsed, token) {
  const headers = buildGithubHeaders(token);
  const repoApiUrl = `https://api.github.com/repos/${encodeURIComponent(
    parsed.owner
  )}/${encodeURIComponent(parsed.repo)}`;
  const repoRes = await githubFetch(repoApiUrl, { headers });
  const repoData = await repoRes.json();

  const branch = parsed.ref || repoData.default_branch || "main";
  const prefix = parsed.path ? `${parsed.path.replace(/\/+$/, "")}/` : "";

  const treeUrl = `https://api.github.com/repos/${encodeURIComponent(
    parsed.owner
  )}/${encodeURIComponent(parsed.repo)}/git/trees/${encodeURIComponent(branch)}?recursive=1`;

  let treePaths = [];
  const treeRes = await fetch(treeUrl, { headers, signal: AbortSignal.timeout(10_000) });
  if (treeRes.ok) {
    const treeData = await treeRes.json();
    treePaths = (treeData.tree || [])
      .filter((item) => item.type === "blob" && (!prefix || item.path.startsWith(prefix)))
      .map((item) => item.path)
      .filter((p) => !isBinaryOrIgnored(p));
  }

  const candidatePaths = [...treePaths]
    .sort((a, b) => scoreRepoFile(b) - scoreRepoFile(a))
    .slice(0, 6);

  const fetchedFiles = [];
  let remainingBudget = 32_000;

  const contents = await Promise.all(
    candidatePaths.map(async (filePath) => ({
      filePath,
      content: await fetchRawFileSafe(parsed.owner, parsed.repo, branch, filePath, token),
    }))
  );

  for (const { filePath, content } of contents) {
    if (!content || remainingBudget <= 500) continue;
    const perFileLimit = Math.min(8_500, remainingBudget);
    const { text } = truncateText(content, perFileLimit);
    remainingBudget -= text.length;
    fetchedFiles.push({ path: filePath, content: text });
  }

  const treePreview = treePaths.slice(0, 120).join("\n");
  const filesSection = fetchedFiles
    .map((f) => `### File: ${f.path}\n\`\`\`\n${f.content}\n\`\`\``)
    .join("\n\n");

  const scopeLabel = parsed.path ? `folder "${parsed.path}"` : "repository";

  return {
    language: repoData.language || "repository",
    meta: {
      kind: parsed.path ? "folder" : "repository",
      title: repoData.full_name || `${parsed.owner}/${parsed.repo}`,
      subtitle: parsed.path || repoData.description || "GitHub Repository",
      url: parsed.url,
      branch,
      language: repoData.language || "Mixed",
      stars: repoData.stargazers_count ?? null,
      filesIncluded: fetchedFiles.map((f) => f.path),
    },
    promptContext: [
      `GitHub ${scopeLabel}: ${repoData.full_name} (branch: ${branch})`,
      `Description: ${repoData.description || "None provided"}`,
      `Primary Language: ${repoData.language || "Mixed"}`,
      repoData.topics?.length ? `Topics: ${repoData.topics.join(", ")}` : "",
      "",
      `## File Tree (${treePaths.length} text/code files${treePaths.length > 120 ? ", showing first 120" : ""}):`,
      "```",
      treePreview || "(empty or unavailable)",
      "```",
      "",
      "## Key Files:",
      filesSection || "(no readable text files found)",
    ]
      .filter(Boolean)
      .join("\n"),
  };
}

async function fetchGist(parsed, token) {
  const headers = buildGithubHeaders(token);
  const res = await githubFetch(`https://api.github.com/gists/${encodeURIComponent(parsed.gistId)}`, {
    headers,
  });
  const gist = await res.json();
  const files = Object.values(gist.files || {});

  let remainingBudget = 36_000;
  const sections = [];
  const fileNames = [];

  for (const file of files) {
    if (!file?.content || remainingBudget <= 400) continue;
    const { text } = truncateText(file.content, Math.min(12_000, remainingBudget));
    remainingBudget -= text.length;
    fileNames.push(file.filename);
    sections.push(
      `### ${file.filename} (${file.language || "text"})\n\`\`\`${(file.language || "").toLowerCase()}\n${text}\n\`\`\``
    );
  }

  const primaryLang = files[0]?.language || "Mixed";

  return {
    language: primaryLang,
    meta: {
      kind: "gist",
      title: gist.owner?.login ? `${gist.owner.login} / Gist` : `Gist ${parsed.gistId}`,
      subtitle: gist.description || fileNames.join(", "),
      url: gist.html_url || parsed.url,
      language: primaryLang,
      filesIncluded: fileNames,
    },
    promptContext: [
      `GitHub Gist: ${gist.html_url || parsed.url}`,
      `Description: ${gist.description || "None"}`,
      "",
      sections.join("\n\n"),
    ].join("\n"),
  };
}

export async function fetchGithubContext(inputUrl, token = process.env.GITHUB_TOKEN) {
  const parsed = parseGithubUrl(inputUrl);
  if (parsed.kind === "blob" || parsed.kind === "raw") {
    return await fetchSingleFile(parsed, token);
  }
  if (parsed.kind === "gist") {
    return await fetchGist(parsed, token);
  }
  return await fetchRepoOrTree(parsed, token);
}
