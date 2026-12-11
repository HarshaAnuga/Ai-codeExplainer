
import { useState } from "react";
import Header from "./Header";
import CodeExplain from "./Forms/CodeExplain";
import GithubExplain from "./Forms/GithubExplain";

const CodeEntry = () => {
  const [mode, setMode] = useState("github");

  return (
    <div className="min-h-screen flex flex-col items-center p-6">
      <Header />
      <div className="w-full max-w-4xl mb-4 flex gap-2">
        <button
          type="button"
          onClick={() => setMode("github")}
          className={`px-4 py-2 rounded-lg font-semibold text-sm transition ${
            mode === "github"
              ? "bg-blue-600 text-white shadow-sm"
              : "bg-gray-100 text-gray-700 hover:bg-gray-200"
          }`}
        >
          GitHub Link
        </button>
        <button
          type="button"
          onClick={() => setMode("code")}
          className={`px-4 py-2 rounded-lg font-semibold text-sm transition ${
            mode === "code"
              ? "bg-blue-600 text-white shadow-sm"
              : "bg-gray-100 text-gray-700 hover:bg-gray-200"
          }`}
        >
          Paste Code
        </button>
      </div>
      {mode === "github" ? <GithubExplain /> : <CodeExplain />}
    </div>
  );
};

export default CodeEntry;