type DescriptionTag =
  | "p"
  | "div"
  | "blockquote"
  | "br"
  | "strong"
  | "em"
  | "ul"
  | "ol"
  | "li"

export type DescriptionNode =
  | string
  | { tag: DescriptionTag; children: DescriptionNode[] }

const GENERIC_BLOCK_ELEMENT_NAMES = [
  "div",
  "section",
  "article",
  "header",
  "footer",
  "aside",
  "figure",
  "figcaption",
  "dl",
  "dt",
  "dd",
  "table",
  "caption",
  "tr",
  "td",
  "th",
]

const TAG_BY_ELEMENT_NAME = new Map<string, DescriptionTag>([
  ["p", "p"],
  ["blockquote", "blockquote"],
  ["br", "br"],
  ["b", "strong"],
  ["strong", "strong"],
  ["i", "em"],
  ["em", "em"],
  ["ul", "ul"],
  ["ol", "ol"],
  ["li", "li"],
  ...GENERIC_BLOCK_ELEMENT_NAMES.map((name): [string, DescriptionTag] => [
    name,
    "div",
  ]),
])

const HEADING_ELEMENT_NAMES = new Set(["h1", "h2", "h3", "h4", "h5", "h6"])

const DESCRIPTION_ELEMENT_NAMES = new Set([
  ...TAG_BY_ELEMENT_NAME.keys(),
  ...HEADING_ELEMENT_NAMES,
  "span",
  "a",
])

const UNREADABLE_ELEMENT_NAMES = new Set(["script", "style"])

const isDescriptionElement = (element: Element) =>
  DESCRIPTION_ELEMENT_NAMES.has(element.localName)

const toDescriptionNodes = (node: Node): DescriptionNode[] => {
  if (node instanceof Text) return [node.data]

  const isElementWithReadableText =
    node instanceof Element && !UNREADABLE_ELEMENT_NAMES.has(node.localName)

  if (!isElementWithReadableText) return []

  const children = [...node.childNodes].flatMap(toDescriptionNodes)

  if (HEADING_ELEMENT_NAMES.has(node.localName)) {
    return [{ tag: "div", children: [{ tag: "strong", children }] }]
  }

  const tag = TAG_BY_ELEMENT_NAME.get(node.localName)

  return tag ? [{ tag, children }] : children
}

const toLineNodes = (text: string): DescriptionNode[] =>
  text
    .split(/\r?\n/)
    .flatMap((line, index): DescriptionNode[] =>
      index === 0 ? [line] : [{ tag: "br", children: [] }, line],
    )

const hasReadableText = (node: DescriptionNode): boolean =>
  typeof node === "string"
    ? node.trim() !== ""
    : node.children.some(hasReadableText)

/**
 * Metadata providers give a description as HTML (Google Books, Calibre's
 * EPUBs) or as plain text (ComicInfo), and no field says which. A description
 * is HTML when it holds one of the elements descriptions use, so a plain text
 * such as `Press <Ctrl>` or `Read the <Summary> first` keeps its words.
 *
 * Returns no node when the description has no readable text.
 */
export const parseBookDescription = (
  description: string,
): DescriptionNode[] => {
  const parsedDocument = new DOMParser().parseFromString(
    description,
    "text/html",
  )
  const isHtml = [...parsedDocument.querySelectorAll("head *, body *")].some(
    isDescriptionElement,
  )
  const nodes = isHtml
    ? [...parsedDocument.body.childNodes].flatMap(toDescriptionNodes)
    : toLineNodes(description.trim())

  return nodes.some(hasReadableText) ? nodes : []
}

const LINE_SEPARATOR = "\u2028"

const BREAKS_LINE = {
  p: true,
  div: true,
  blockquote: true,
  ul: true,
  ol: true,
  li: true,
  br: true,
  strong: false,
  em: false,
} satisfies Record<DescriptionTag, boolean>

const LINE_END_PUNCTUATION =
  /[.!?…:;,。！？；：、\p{Pd}]\s?[\p{Pe}\p{Pf}\p{Pi}"']*$/u

const STARTS_IN_LOWERCASE = /^\p{Ll}/u

const toTextWithLineSeparators = (node: DescriptionNode): string => {
  if (typeof node === "string") return node

  const text = node.children.map(toTextWithLineSeparators).join("")

  return BREAKS_LINE[node.tag]
    ? `${LINE_SEPARATOR}${text}${LINE_SEPARATOR}`
    : text
}

const toSentence = (line: string, index: number, lines: string[]) => {
  const nextLine = lines[index + 1] ?? ""
  const continuesOnNextLine = STARTS_IN_LOWERCASE.test(nextLine)
  const endsWithPunctuation = LINE_END_PUNCTUATION.test(line)

  return continuesOnNextLine || endsWithPunctuation ? line : `${line}.`
}

/**
 * The description as plain text on one line. A paragraph or line that
 * ends without punctuation gets a period, so a heading such as `From
 * Publishers Weekly` does not run into the next sentence. A line that the
 * next line continues in lowercase gets none.
 *
 * Returns an empty string when the description has no readable text.
 */
export const getBookDescriptionText = (description: string) =>
  parseBookDescription(description)
    .map(toTextWithLineSeparators)
    .join("")
    .split(LINE_SEPARATOR)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter((line) => line !== "")
    .map(toSentence)
    .join(" ")
