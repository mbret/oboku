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
 * Metadata providers give a description as HTML (Google Books, Calibre's
 * EPUBs) or as plain text (ComicInfo), and no field says which. A description
 * is HTML when it holds at least one element the browser knows, so a plain
 * text such as `Press <Ctrl>` keeps its words.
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
