import { describe, expect, it } from "vitest"
import { extractDirectives, toDirectives } from "./directives"

describe("toDirectives", () => {
  it("writes directives that extractDirectives reads back", () => {
    const values = {
      isShelf: true,
      isNotAShelf: true,
      isIgnored: true,
      tags: ["manga", "good"],
      series: true,
      year: "1999",
      metadataTitle: "ワンピース",
      metadataProviderOnly: "comicvine",
      isbn: "1588989865",
      googleVolumeId: "xDoiuklsd23",
      ignoreMetadataFile: true,
      ignoreMetadataProviders: true,
      isWebtoon: true,
      direction: "rtl" as const,
    }

    expect(extractDirectives(toDirectives(values))).toEqual(values)
  })

  it("writes nothing for values that state nothing", () => {
    expect(toDirectives(extractDirectives([]))).toEqual([])
  })

  it("writes not-shelf for its former name, no_collection", () => {
    expect(toDirectives(extractDirectives(["no_collection"]))).toEqual([
      "not-shelf",
    ])
  })
})
