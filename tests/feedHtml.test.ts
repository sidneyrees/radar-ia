import assert from "node:assert/strict";
import { test } from "node:test";
import { feedHtmlToMarkdown } from "../lib/feedHtml.ts";

test("Claude Code's escaped paragraphs become a list", () => {
  const raw = "&lt;p&gt;• Added &lt;code&gt;/x &amp;lt;name&amp;gt;&lt;/code&gt;&lt;/p&gt;\n&lt;p&gt;• Fixed a &amp;lt; b&lt;/p&gt;";
  assert.equal(feedHtmlToMarkdown(raw), "- Added `/x <name>`\n\n- Fixed a \\< b");
});

test("CDATA HTML: headings, lists, links and scripts", () => {
  const raw = '<h2>New</h2><ul><li>One <a href="https://x.com/a">link</a></li><li><b>Two</b></li></ul><script>alert(1)</script>';
  assert.equal(feedHtmlToMarkdown(raw), "### New\n\n- One [link](https://x.com/a)\n- **Two**");
});

test("plain text stays as it is", () => {
  assert.equal(feedHtmlToMarkdown("Introducing Tom &amp; Jerry"), "Introducing Tom & Jerry");
});
