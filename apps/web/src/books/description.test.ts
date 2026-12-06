import { describe, expect, it } from "vitest"
import { parseBookDescription } from "./description"

describe("parseBookDescription", () => {
  it("keeps the paragraphs, line breaks and emphasis of Calibre comments, without attributes", () => {
    const calibreComments =
      '<div><p><span style="font-weight: bold">From Publishers Weekly</span></p><p>Opening with a wedding.<br><em>- Beth Ann Mills</em></p></div>'

    expect(parseBookDescription(calibreComments)).toEqual({
      format: "html",
      nodes: [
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
      ],
    })
  })

  it("turns a heading into a bold line", () => {
    expect(parseBookDescription("<h3>From Library Journal</h3>")).toEqual({
      format: "html",
      nodes: [
        {
          tag: "div",
          children: [{ tag: "strong", children: ["From Library Journal"] }],
        },
      ],
    })
  })

  it("keeps a less-than sign that opens no tag, and decodes entities", () => {
    expect(
      parseBookDescription(
        "<p>I <3 it, 5 < 6, Tom &amp; Jerry, the &lt;div&gt; element</p>",
      ),
    ).toEqual({
      format: "html",
      nodes: [
        {
          tag: "p",
          children: ["I <3 it, 5 < 6, Tom & Jerry, the <div> element"],
        },
      ],
    })
  })

  it("returns a description without any known HTML element as written", () => {
    const plainText = "Press <Ctrl> to skip.\n\nThen press <Enter> &amp; read."

    expect(parseBookDescription(plainText)).toEqual({
      format: "text",
      text: plainText,
    })
  })

  it("reads a description with an unknown element as HTML when it also holds a known one", () => {
    expect(
      parseBookDescription(
        '<p class="MsoNormal">A tale of two cities<o:p></o:p></p>',
      ),
    ).toEqual({
      format: "html",
      nodes: [{ tag: "p", children: ["A tale of two cities"] }],
    })
  })

  it("leaves out scripts, styles, links and images", () => {
    expect(
      parseBookDescription(
        '<script>window.x = 1</script><p>Hi <a href="javascript:window.y = 1">there</a><img src="cover.png" onerror="window.z = 1"></p><style>p { color: red }</style>',
      ),
    ).toEqual({
      format: "html",
      nodes: [{ tag: "p", children: ["Hi ", "there"] }],
    })
  })
})
