import { describe, expect, it } from "vitest"
import { parseBookDescription } from "./description"

describe("parseBookDescription", () => {
  it("keeps the paragraphs, line breaks and emphasis of Calibre comments, without attributes", () => {
    const calibreComments =
      '<div><p><span style="font-weight: bold">From Publishers Weekly</span></p><p>Opening with a wedding.<br><em>- Beth Ann Mills</em></p></div>'

    expect(parseBookDescription(calibreComments)).toEqual([
      {
        tag: "div",
        children: [
          { tag: "p", children: ["From Publishers Weekly"] },
          {
            tag: "p",
            children: [
              "Opening with a wedding.",
              { tag: "br", children: [] },
              { tag: "em", children: ["- Beth Ann Mills"] },
            ],
          },
        ],
      },
    ])
  })

  it("turns a heading into a bold line", () => {
    expect(parseBookDescription("<h3>From Library Journal</h3>")).toEqual([
      {
        tag: "div",
        children: [{ tag: "strong", children: ["From Library Journal"] }],
      },
    ])
  })

  it("keeps a block element it has no tag for as a block", () => {
    expect(
      parseBookDescription(
        "<section>Part one</section><dl><dt>Author</dt><dd>Bio</dd></dl>",
      ),
    ).toEqual([
      { tag: "div", children: ["Part one"] },
      {
        tag: "div",
        children: [
          { tag: "div", children: ["Author"] },
          { tag: "div", children: ["Bio"] },
        ],
      },
    ])
  })

  it("keeps a less-than sign that opens no tag, and decodes entities", () => {
    expect(
      parseBookDescription(
        "<p>I <3 it, 5 < 6, Tom &amp; Jerry, the &lt;div&gt; element</p>",
      ),
    ).toEqual([
      {
        tag: "p",
        children: ["I <3 it, 5 < 6, Tom & Jerry, the <div> element"],
      },
    ])
  })

  it("keeps a description without the elements descriptions use as written, line by line", () => {
    expect(
      parseBookDescription(
        "\n\t\tRead the <Summary> first.\r\n\r\nThen press <Ctrl> &amp; read.\n\t",
      ),
    ).toEqual([
      "Read the <Summary> first.",
      { tag: "br", children: [] },
      "",
      { tag: "br", children: [] },
      "Then press <Ctrl> &amp; read.",
    ])
  })

  it.each([
    "Press <Ctrl-C> to copy.",
    "Learn how the <script> element loads code.",
    "<title>Foo</title>",
  ])("keeps the words of the plain text %j", (plainText) => {
    expect(parseBookDescription(plainText)).toEqual([plainText])
  })

  it("reads a description with an unknown element as HTML when it also holds a known one", () => {
    expect(
      parseBookDescription(
        '<p class="MsoNormal">A tale of two cities<o:p></o:p></p>',
      ),
    ).toEqual([{ tag: "p", children: ["A tale of two cities"] }])
  })

  it.each(["<div><p></p></div>", "<p>&nbsp;</p>", " \n "])(
    "returns no node for the description without text %j",
    (emptyDescription) => {
      expect(parseBookDescription(emptyDescription)).toEqual([])
    },
  )
})
