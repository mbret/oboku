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

/** An HTML description reduced to its text and allowed tags, without attributes. */
export type DescriptionNode =
  | string
  | { tag: DescriptionTag; children: DescriptionNode[] }

export type ParsedBookDescription =
  | { format: "html"; nodes: DescriptionNode[] }
  | { format: "text"; text: string }

const TAG_BY_ELEMENT_NAME = new Map<string, DescriptionTag>([
  ["p", "p"],
  ["div", "div"],
  ["blockquote", "blockquote"],
  ["br", "br"],
  ["b", "strong"],
  ["strong", "strong"],
  ["i", "em"],
  ["em", "em"],
  ["ul", "ul"],
  ["ol", "ol"],
  ["li", "li"],
])

const HEADING_ELEMENT_NAMES = new Set(["h1", "h2", "h3", "h4", "h5", "h6"])

const NON_TEXT_ELEMENT_NAMES = new Set(["script", "style"])

const INLINE_TAGS = new Set<DescriptionTag>(["strong", "em"])

const isKnownHtmlElement = (element: Element) =>
  !(element instanceof HTMLUnknownElement)

const toDescriptionNodes = (node: Node): DescriptionNode[] => {
  if (node instanceof Text) return [node.data]

  const isTextElement =
    node instanceof Element && !NON_TEXT_ELEMENT_NAMES.has(node.localName)

  if (!isTextElement) return []

  const children = [...node.childNodes].flatMap(toDescriptionNodes)

  if (HEADING_ELEMENT_NAMES.has(node.localName)) {
    return [{ tag: "div", children: [{ tag: "strong", children }] }]
  }

  const tag = TAG_BY_ELEMENT_NAME.get(node.localName)

  return tag ? [{ tag, children }] : children
}

/**
 * Sources store a description as HTML (Google Books, most EPUBs) or as plain
 * text (ComicInfo), and none says which. A description is HTML when it holds
 * at least one element the browser knows, so a plain text such as
 * `Press <Ctrl>` keeps its words. The parsed document is inert: its scripts
 * never run and its images never load.
 */
export const parseBookDescription = (
  description: string,
): ParsedBookDescription => {
  const parsedDocument = new DOMParser().parseFromString(
    description,
    "text/html",
  )
  const isHtml = [...parsedDocument.querySelectorAll("head *, body *")].some(
    isKnownHtmlElement,
  )

  return isHtml
    ? {
        format: "html",
        nodes: [...parsedDocument.body.childNodes].flatMap(toDescriptionNodes),
      }
    : { format: "text", text: description }
}

const toText = (node: DescriptionNode): string => {
  if (typeof node === "string") return node.replace(/\s+/g, " ")

  const text = node.children.map(toText).join("")

  return INLINE_TAGS.has(node.tag) ? text : `\n${text}\n`
}

/** The description as plain text, one line per paragraph of an HTML description. */
export const getBookDescriptionText = (description: string) => {
  const parsedDescription = parseBookDescription(description)

  return parsedDescription.format === "text"
    ? parsedDescription.text
    : parsedDescription.nodes
        .map(toText)
        .join("")
        .replace(/ *\n[\n ]*/g, "\n")
        .trim()
}
