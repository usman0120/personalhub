import Link from "next/link";
import type { ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { anchorOf } from "@/lib/help/content";

const text = (children: ReactNode): string =>
  Array.isArray(children) ? children.map(text).join("") : typeof children === "string" || typeof children === "number" ? String(children) : children && typeof children === "object" && "props" in children ? text((children as { props: { children?: ReactNode } }).props.children) : "";

/** Renders a Help topic (Markdown, GFM tables). Server component; content is our own repo files. */
export function HelpArticle({ body }: { body: string }) {
  return (
    <div className="help-article text-[14px] leading-relaxed">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h2: ({ children }) => <h2 id={anchorOf(text(children))} className="mt-8 mb-2 scroll-mt-20 text-[16px] font-semibold tracking-tight">{children}</h2>,
          h3: ({ children }) => <h3 className="mt-5 mb-1.5 text-[14px] font-semibold">{children}</h3>,
          p: ({ children }) => <p className="my-2.5">{children}</p>,
          ul: ({ children }) => <ul className="my-2.5 list-disc space-y-1 pl-5">{children}</ul>,
          ol: ({ children }) => <ol className="my-2.5 list-decimal space-y-1 pl-5">{children}</ol>,
          a: ({ href = "", children }) =>
            href.startsWith("/") ? <Link href={href} className="text-primary underline underline-offset-2">{children}</Link> : <a href={href} target="_blank" rel="noreferrer noopener" className="text-primary underline underline-offset-2">{children}</a>,
          code: ({ children, className }) =>
            className ? <code className={className}>{children}</code> : <code className="rounded bg-muted px-1 py-0.5 font-mono text-[12.5px]">{children}</code>,
          // Scrollable on narrow screens, so keyboard-focusable (axe scrollable-region-focusable).
          pre: ({ children }) => <pre tabIndex={0} className="my-3 overflow-x-auto rounded-lg border bg-muted p-3 font-mono text-[12.5px] leading-normal">{children}</pre>,
          table: ({ children }) => <div tabIndex={0} role="region" aria-label="Table" className="my-3 overflow-x-auto rounded-lg border"><table className="w-full text-[13px]">{children}</table></div>,
          th: ({ children }) => <th className="border-b bg-muted/50 px-3 py-1.5 text-left font-medium">{children}</th>,
          td: ({ children }) => <td className="border-b px-3 py-1.5 align-top last:border-b-0">{children}</td>,
        }}
      >
        {body}
      </ReactMarkdown>
    </div>
  );
}
