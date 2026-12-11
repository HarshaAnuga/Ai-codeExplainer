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

function assertSafeSegment(value, label) {
  if (!value || !SAFE_SEGMENT_RE.test(value) || value === "." || value === "..") {
    throw new Error(`Invalid GitHub ${label}.`);
  }
}

function assertSafePathSegments(segments) {
  for (const seg of segments) {
    if (!seg || seg === "." || seg === "..") {
      throw new Error("Invalid file path in GitHub URL.");
    }
  }
}

function inferLanguage(filePath) {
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
    throw new Error("Please paste a GitHub URL.");
  }

  let normalized = rawInput.trim();
  if (!/^https?:\/\//i.test(normalized)) {
    normalized = `https://${normalized}`;
  }

  if (/(^|\/)(\.\.|%2e%2e)(\/|$)/i.test(normalized)) {
    throw new Error("Invalid path traversal in GitHub URL.");
  }

  let parsed;
  try {
    parsed = new URL(normalized);
  } catch {
    throw new Error("Invalid URL format. Please paste a valid GitHub link.");
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("Only HTTP/HTTPS GitHub links are supported.");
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
      throw new Error("Could not recognize a valid GitHub Gist ID in that link.");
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
      throw new Error("Invalid raw.githubusercontent.com file URL.");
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
    throw new Error(
      "Please paste a link from github.com, gist.github.com, or raw.githubusercontent.com."
    );
  }

  if (segments.length < 2) {
    throw new Error("Please paste a full GitHub repository or file URL.");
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

  if (["issues", "pulls", "actions", "releases", "wiki"].includes(mode)) {
    throw new Error(
      "Please paste a GitHub repository, folder, file, or Gist URL (issues/PR pages are not supported yet)."
    );
  }

  return {
    kind: "repo",
    owner,
    repo,
    url: `https://github.com/${owner}/${repo}`,
  };
}

export function isLikelyGithubUrl(text) {
  try {
    parseGithubUrl(text);
    return true;
  } catch {
    return false;
  }
}

async function githubFetch(url, accept = "application/vnd.github+json") {
  const res = await fetch(url, {
    headers: { Accept: accept },
  });
  if (res.status === 404) {
    throw new Error(
      "GitHub resource not found. Make sure the repository or file is public and the URL is correct."
    );
  }
  if (res.status === 403 || res.status === 429) {
    throw new Error("GitHub API rate limit reached or access forbidden.");
  }
  if (!res.ok) {
    throw new Error(`GitHub returned status ${res.status}.`);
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

function scoreRepoFile(filePath) {
  const lower = filePath.toLowerCase();
  const base = lower.split("/").pop();
  if (/^readme(\.md|\.txt|\.rst)?$/i.test(base) && !lower.includes("/")) return 100;
  if (KEY_MANIFEST_NAMES.includes(base) && lower.split("/").length <= 2) return 90;
  if (ENTRY_POINT_PATTERN.test(lower)) return 75 - lower.split("/").length * 5;
  if (/^src\/[^/]+\.(js|jsx|ts|tsx|py|go|rs|java)$/.test(lower)) return 60;
  return 20 - lower.split("/").length * 3;
}

export async function fetchGithubContextClient(inputUrl) {
  const parsed = parseGithubUrl(inputUrl);

  if (parsed.kind === "blob" || parsed.kind === "raw") {
    const encodePath = (p) => p.split("/").map(encodeURIComponent).join("/");
    let content;
    try {
      const apiUrl = `https://api.github.com/repos/${encodeURIComponent(
        parsed.owner
      )}/${encodeURIComponent(parsed.repo)}/contents/${encodePath(
        parsed.path
      )}?ref=${encodeURIComponent(parsed.ref)}`;
      const res = await githubFetch(apiUrl, "application/vnd.github.raw+json");
      content = await res.text();
    } catch (err) {
      if (parsed.rawTail) {
        const rawUrl = `https://raw.githubusercontent.com/${encodeURIComponent(
          parsed.owner
        )}/${encodeURIComponent(parsed.repo)}/${parsed.rawTail}`;
        const rawRes = await githubFetch(rawUrl, "text/plain");
        content = await rawRes.text();
      } else {
        throw err;
      }
    }

    const language = inferLanguage(parsed.path);
    const prepared = parsed.lines ? formatLineSlice(content, parsed.lines) : content;
    const { text, truncated } = truncateText(prepared, 38_000);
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
      promptContext: `// GitHub File: ${parsed.owner}/${parsed.repo}/${parsed.path} (${parsed.ref})\n${text}`,
    };
  }

  if (parsed.kind === "gist") {
    const res = await githubFetch(`https://api.github.com/gists/${encodeURIComponent(parsed.gistId)}`);
    const gist = await res.json();
    const files = Object.values(gist.files || {});
    let remaining = 36_000;
    const sections = [];
    const fileNames = [];
    for (const file of files) {
      if (!file?.content || remaining <= 400) continue;
      const { text } = truncateText(file.content, Math.min(12_000, remaining));
      remaining -= text.length;
      fileNames.push(file.filename);
      sections.push(`// File: ${file.filename}\n${text}`);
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
      promptContext: `// GitHub Gist: ${gist.description || parsed.gistId}\n\n${sections.join("\n\n")}`,
    };
  }

  const repoRes = await githubFetch(
    `https://api.github.com/repos/${encodeURIComponent(parsed.owner)}/${encodeURIComponent(
      parsed.repo
    )}`
  );
  const repoData = await repoRes.json();
  const branch = parsed.ref || repoData.default_branch || "main";
  const prefix = parsed.path ? `${parsed.path.replace(/\/+$/, "")}/` : "";

  let treePaths = [];
  const treeRes = await fetch(
    `https://api.github.com/repos/${encodeURIComponent(parsed.owner)}/${encodeURIComponent(
      parsed.repo
    )}/git/trees/${encodeURIComponent(branch)}?recursive=1`
  );
  if (treeRes.ok) {
    const treeData = await treeRes.json();
    treePaths = (treeData.tree || [])
      .filter((item) => item.type === "blob" && (!prefix || item.path.startsWith(prefix)))
      .map((item) => item.path)
      .filter((p) => !isBinaryOrIgnored(p));
  }

  const candidatePaths = [...treePaths]
    .sort((a, b) => scoreRepoFile(b) - scoreRepoFile(a))
    .slice(0, 5);

  let remaining = 30_000;
  const fetchedFiles = [];
  const encodePath = (p) => p.split("/").map(encodeURIComponent).join("/");

  const contents = await Promise.all(
    candidatePaths.map(async (filePath) => {
      const r = await fetch(
        `https://api.github.com/repos/${encodeURIComponent(parsed.owner)}/${encodeURIComponent(
          parsed.repo
        )}/contents/${encodePath(filePath)}?ref=${encodeURIComponent(branch)}`,
        { headers: { Accept: "application/vnd.github.raw+json" } }
      );
      return { filePath, content: r.ok ? await r.text() : null };
    })
  );

  for (const { filePath, content } of contents) {
    if (!content || remaining <= 500) continue;
    const { text } = truncateText(content, Math.min(8_000, remaining));
    remaining -= text.length;
    fetchedFiles.push({ path: filePath, content: text });
  }

  const summaryHeader = [
    `Repository: ${repoData.full_name} (branch: ${branch})`,
    `Description: ${repoData.description || "None"}`,
    `Primary Language: ${repoData.language || "Mixed"}`,
    `Files (${treePaths.length}): ${treePaths.slice(0, 80).join(", ")}`,
  ].join("\n");

  const filesText = fetchedFiles
    .map((f) => `--- ${f.path} ---\n${f.content}`)
    .join("\n\n");

  return {
    language: repoData.language || "repository architecture",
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
    promptContext: `${summaryHeader}\n\n${filesText}`.slice(0, 44_000),
  };
}
