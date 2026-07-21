import type { Root } from "hast";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { unified } from "unified";

const parser = unified()
  .use(remarkParse)
  .use(remarkGfm)
  .use(remarkRehype, {
    allowDangerousHtml: false,
    footnoteLabel: "각주",
    footnoteBackLabel: "본문으로 돌아가기",
  });

export function parseMarkdown(markdown: string): Root {
  const mdast = parser.parse(markdown);
  return parser.runSync(mdast) as Root;
}

