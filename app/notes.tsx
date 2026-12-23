"use client";

import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";

/** "https://github.com/o/r/pull/123" -> "#123": release notes are full of these. */
function shortLabel(children: React.ReactNode, href: string): React.ReactNode {
  const m = children === href ? href.match(/^https:\/\/github\.com\/[^/]+\/[^/]+\/(?:pull|issues)\/(\d+)$/) : null;
  return m ? `#${m[1]}` : children;
}

function resolve(href: string | undefined, base: string): string | undefined {
  try {
    return href ? new URL(href, base).toString() : undefined;
  } catch {
    return undefined;
  }
}

/** Release notes. HTML inside the Markdown is dropped, never injected: it comes from third parties. */
export default function Notes({ markdown, baseUrl }: { markdown: string; baseUrl: string }) {
  return (
    <div className="notes">
      <Markdown
        remarkPlugins={[remarkGfm]}
        skipHtml
        components={{
          a: ({ href, children }) => (
            <a href={resolve(href, baseUrl)} target="_blank" rel="noopener noreferrer">
              {shortLabel(children, href ?? "")}
            </a>
          ),
          // eslint-disable-next-line @next/next/no-img-element -- remote images of unknown size and host
          img: ({ src, alt }) => <img src={resolve(typeof src === "string" ? src : undefined, baseUrl)} alt={alt ?? ""} loading="lazy" referrerPolicy="no-referrer" />,
          h1: ({ children }) => <h3>{children}</h3>,
          h2: ({ children }) => <h3>{children}</h3>,
          h3: ({ children }) => <h4>{children}</h4>,
          h4: ({ children }) => <h5>{children}</h5>,
        }}
      >
        {markdown}
      </Markdown>
    </div>
  );
}
