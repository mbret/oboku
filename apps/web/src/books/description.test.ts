import { describe, expect, it } from "vitest"
import { getBookDescriptionText } from "./description"

describe("getBookDescriptionText", () => {
  it("puts each paragraph, heading and line break of an HTML description on its own line", () => {
    const calibreComments =
      '<div><p><span style="font-weight: bold">From Publishers Weekly</span></p><p>Seth previously made a splash.</p><h3>From Library Journal</h3><p>Opening with a wedding.<br><em>- Beth Ann Mills</em></p></div>'

    expect(getBookDescriptionText(calibreComments)).toBe(
      "From Publishers Weekly\nSeth previously made a splash.\nFrom Library Journal\nOpening with a wedding.\n- Beth Ann Mills",
    )
  })

  it("collapses the whitespace of an HTML description", () => {
    expect(
      getBookDescriptionText(
        "\n\t\t\t<p><i>Treasure Island</i> isn’t   just\n a tale</p>\n\t\t",
      ),
    ).toBe("Treasure Island isn’t just a tale")
  })

  it("keeps a less-than sign that opens no tag, and decodes entities", () => {
    expect(
      getBookDescriptionText(
        "<p>I <3 it, 5 < 6, Tom &amp; Jerry, the &lt;div&gt; element</p>",
      ),
    ).toBe("I <3 it, 5 < 6, Tom & Jerry, the <div> element")
  })

  it("returns a description without any known HTML element as written", () => {
    const plainText = "Press <Ctrl> to skip.\n\nThen press <Enter> &amp; read."

    expect(getBookDescriptionText(plainText)).toBe(plainText)
  })

  it("reads a description with an unknown element as HTML when it also holds a known one", () => {
    expect(
      getBookDescriptionText(
        '<p class="MsoNormal">A tale of two cities<o:p></o:p></p>',
      ),
    ).toBe("A tale of two cities")
  })

  it("leaves out the text of scripts and styles", () => {
    expect(
      getBookDescriptionText(
        "<script>window.x = 1</script><p>Visible</p><script>window.y = 1</script><style>p { color: red }</style>",
      ),
    ).toBe("Visible")
  })
})
