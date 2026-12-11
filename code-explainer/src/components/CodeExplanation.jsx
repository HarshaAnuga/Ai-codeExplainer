import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";

const markdownComponents = {
  h1: ({ ...props }) => <h1 className="text-xl font-bold mt-4 mb-2 text-gray-900" {...props} />,
  h2: ({ ...props }) => <h2 className="text-lg font-semibold mt-4 mb-2 text-gray-900" {...props} />,
  h3: ({ ...props }) => <h3 className="text-base font-semibold mt-3 mb-1.5 text-gray-800" {...props} />,
  p: ({ ...props }) => <p className="mb-3 leading-relaxed text-gray-800" {...props} />,
  ul: ({ ...props }) => <ul className="list-disc pl-6 mb-3 space-y-1 text-gray-800" {...props} />,
  ol: ({ ...props }) => <ol className="list-decimal pl-6 mb-3 space-y-1 text-gray-800" {...props} />,
  li: ({ ...props }) => <li className="leading-relaxed" {...props} />,
  pre: ({ ...props }) => (
    <pre
      className="bg-gray-900 text-gray-100 rounded-lg p-3 overflow-x-auto text-xs mb-3 [&_code]:bg-transparent [&_code]:text-inherit [&_code]:p-0"
      {...props}
    />
  ),
  code: ({ className, children, ...props }) => (
    <code
      className={`bg-gray-200 text-gray-900 px-1.5 py-0.5 rounded text-xs font-mono ${className || ""}`}
      {...props}
    >
      {children}
    </code>
  ),
  a: ({ ...props }) => (
    <a className="text-blue-600 hover:underline" target="_blank" rel="noreferrer" {...props} />
  ),
};

const CodeExplanation = ({ explanation }) => {
  return (
    <div className="w-full max-w-4xl mt-6 bg-gray-50 p-6 rounded-2xl shadow-lg">
      <h2 className="text-xl font-semibold mb-3">Explanation:</h2>
      <div className="text-sm">
        <Markdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
          {explanation}
        </Markdown>
      </div>
    </div>
  );
};

export default CodeExplanation;