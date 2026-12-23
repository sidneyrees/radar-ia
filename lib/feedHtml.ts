/** Turns the HTML that RSS/Atom feeds carry into Markdown, so every source renders the same way. */

export function decodeEntities(text: string): string {
  return text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&");
}

export function feedHtmlToMarkdown(raw: string): string {
  // Escaped once by XML, unless the feed used CDATA and the tags are already there.
  const html = /<[a-z][^>]*>/i.test(raw) ? raw : decodeEntities(raw);
  const text = html
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, "")
    .replace(/<code\b[^>]*>([\s\S]*?)<\/code>/gi, "`$1`")
    .replace(/<a\b[^>]*\bhref=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, "[$2]($1)")
    .replace(/<\/?(?:strong|b)>/gi, "**")
    .replace(/<h[1-6]\b[^>]*>/gi, "\n\n### ")
    .replace(/<li\b[^>]*>/gi, "\n- ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:p|div|ul|ol|h[1-6]|blockquote)>/gi, "\n\n")
    .replace(/<[^>]+>/g, "");
  return (
    decodeEntities(text)
      // What is still "<" is text ("a < b", "<name>"): escape it, or Markdown takes it for a tag.
      .split(/(`[^`]*`)/)
      .map((part, i) => (i % 2 === 1 ? part : part.replace(/</g, "\\<")))
      .join("")
      .replace(/^[ \t]*•[ \t]*/gm, "- ")
      .replace(/\n{3,}/g, "\n\n")
      .trim()
  );
}
