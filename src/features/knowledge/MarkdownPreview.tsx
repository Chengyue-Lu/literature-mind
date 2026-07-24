import ReactMarkdown from "react-markdown";
import rehypeKatex from "rehype-katex";
import remarkMath from "remark-math";
import "katex/dist/katex.min.css";

import type { LocalReferenceTargetType } from "../../types/knowledge";

const LOCAL_REFERENCE = /\[\[(paper|note|knowledge|module):([^\]|]+)(?:\|([^\]]+))?\]\]/g;

function renderableMarkdown(markdown: string): string {
  return markdown.replace(LOCAL_REFERENCE, (_match, type: string, id: string, label?: string) => {
    const safeLabel = String(label || id).replace(/[\[\]]/g, " ");
    return `[${safeLabel}](literaturemind-ref:${type}:${encodeURIComponent(String(id).trim())})`;
  });
}

export function MarkdownPreview({ children, onOpenLocalReference }: { children: string; onOpenLocalReference?: (targetType: LocalReferenceTargetType, targetRefId: string) => void }) {
  return (
    <div className="markdown-preview">
      <ReactMarkdown
        remarkPlugins={[remarkMath]}
        rehypePlugins={[rehypeKatex]}
        components={{
          a: ({ href, children: linkChildren }) => {
            if (href?.startsWith("literaturemind-ref:")) {
              const [, type, encodedId] = href.split(":");
              return <button className="local-reference-chip" type="button" onClick={() => onOpenLocalReference?.(type as LocalReferenceTargetType, decodeURIComponent(encodedId ?? ""))}>{linkChildren}</button>;
            }
            return <a href={href}>{linkChildren}</a>;
          },
        }}
      >
        {renderableMarkdown(children || "_暂无内容_")}
      </ReactMarkdown>
    </div>
  );
}
