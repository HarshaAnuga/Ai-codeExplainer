import { useActionState, useRef, useState } from "react";
import { explainGithub } from "../../actions";
import { isLikelyGithubUrl } from "../../utils/github";
import CodeExplanation from "../CodeExplanation";
import Error from "../Error";

const KIND_LABELS = {
  repository: "Repository",
  folder: "Folder",
  file: "File",
  gist: "Gist",
};

const EXAMPLE_LINKS = [
  {
    label: "React Repo",
    url: "https://github.com/HarshaAnuga/Ai-codeExplainer",
  },
  {
    label: "Single File",
    url: "https://github.com/HarshaAnuga/Ai-codeExplainer/blob/main/Server/server.js",
  },
];

const GithubExplain = () => {
  const [githubUrl, setGithubUrl] = useState("");
  const [focus, setFocus] = useState("");
  const formRef = useRef(null);
  const [formState, formAction, isPending] = useActionState(explainGithub, null);

  const handlePaste = (e) => {
    const pasted = e.clipboardData?.getData("text")?.trim();
    if (!pasted || !isLikelyGithubUrl(pasted)) return;

    e.preventDefault();
    setGithubUrl(pasted);
    if (!isPending) {
      requestAnimationFrame(() => {
        formRef.current?.requestSubmit();
      });
    }
  };

  const handleExampleClick = (url) => {
    setGithubUrl(url);
    if (!isPending) {
      requestAnimationFrame(() => {
        formRef.current?.requestSubmit();
      });
    }
  };

  const meta = formState?.success ? formState.data?.meta : null;

  return (
    <div className="w-full max-w-4xl bg-white p-6 rounded-2xl shadow-lg">
      <form ref={formRef} action={formAction} className="space-y-4">
        <div>
          <label htmlFor="githubUrl" className="block mb-2 font-semibold text-gray-800">
            GitHub Link:
          </label>
          <div className="flex gap-2">
            <input
              id="githubUrl"
              name="githubUrl"
              type="url"
              required
              value={githubUrl}
              onChange={(e) => setGithubUrl(e.target.value)}
              onPaste={handlePaste}
              placeholder="Paste a GitHub repo, file, folder, or Gist URL (auto-explains on paste)..."
              className="w-full rounded-lg border p-3 text-sm bg-transparent focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            {githubUrl && (
              <button
                type="button"
                onClick={() => setGithubUrl("")}
                disabled={isPending}
                className="px-3 py-2 rounded-lg border text-sm text-gray-600 hover:bg-gray-100 transition disabled:opacity-50"
              >
                Clear
              </button>
            )}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-gray-500">
            <span>Supports repos, files (with #L10-L40), folders, raw links, and Gists.</span>
            <span className="text-gray-300">|</span>
            <span>Try:</span>
            {EXAMPLE_LINKS.map((example) => (
              <button
                key={example.url}
                type="button"
                disabled={isPending}
                onClick={() => handleExampleClick(example.url)}
                className="px-2 py-0.5 rounded bg-gray-100 text-gray-700 hover:bg-gray-200 transition disabled:opacity-50"
              >
                {example.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label htmlFor="githubFocus" className="block mb-2 font-semibold text-gray-800">
            Focus / Question <span className="font-normal text-sm text-gray-500">(optional)</span>:
          </label>
          <input
            id="githubFocus"
            name="focus"
            type="text"
            value={focus}
            onChange={(e) => setFocus(e.target.value)}
            placeholder="e.g., Explain the architecture, authentication flow, or potential bugs..."
            className="w-full rounded-lg border p-2.5 text-sm bg-transparent focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <button
          type="submit"
          disabled={isPending}
          className="px-6 py-2 rounded-lg bg-blue-600 text-white font-semibold hover:bg-blue-700 transition disabled:opacity-50"
        >
          {isPending ? "Fetching & Explaining..." : "Explain GitHub Link"}
        </button>
      </form>

      {isPending && (
        <p className="bg-gray-100 text-gray-700 my-4 px-4 py-2.5 rounded-lg text-sm">
          Fetching code from GitHub and generating explanation...
        </p>
      )}

      {!isPending && formState?.success && (
        <div className="mt-6">
          {meta && (
            <div className="bg-blue-50 border border-blue-100 rounded-xl p-4 text-sm space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded-full bg-blue-600 text-white text-xs font-semibold">
                    {KIND_LABELS[meta.kind] || "GitHub"}
                  </span>
                  <a
                    href={meta.url}
                    target="_blank"
                    rel="noreferrer"
                    className="font-semibold text-blue-800 hover:underline"
                  >
                    {meta.title}
                  </a>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-xs text-gray-600">
                  {meta.language && <span>Language: {meta.language}</span>}
                  {meta.branch && <span>Branch: {meta.branch}</span>}
                  {typeof meta.stars === "number" && <span>Stars: {meta.stars}</span>}
                </div>
              </div>
              {meta.subtitle && <p className="text-gray-700">{meta.subtitle}</p>}
              {meta.filesIncluded?.length > 0 && (
                <p className="text-xs text-gray-500">
                  Analyzed: {meta.filesIncluded.join(", ")}
                </p>
              )}
            </div>
          )}

          <CodeExplanation explanation={formState.data?.explanation} />
        </div>
      )}

      {!isPending && formState?.success === false && <Error error={formState.error} />}
    </div>
  );
};

export default GithubExplain;
