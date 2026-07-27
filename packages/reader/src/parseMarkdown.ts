import type { Root } from "hast";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { unified } from "unified";
import { readerStrings, type ReaderLocale } from "./localization";

function createParser(locale: ReaderLocale) {
  const strings = readerStrings[locale];
  return unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkRehype, {
      allowDangerousHtml: false,
      footnoteBackLabel: strings.footnoteBackLabel,
      footnoteLabel: strings.footnoteLabel,
    });
}

const parsers = {
  en: createParser("en"),
  ko: createParser("ko"),
} satisfies Record<ReaderLocale, ReturnType<typeof createParser>>;

export function parseMarkdown(
  markdown: string,
  locale: ReaderLocale = "ko",
): Root {
  const parser = parsers[locale];
  const mdast = parser.parse(markdown);
  return parser.runSync(mdast) as Root;
}
