import { describe, expect, it } from "vitest"
import { formatBytes } from "./formatBytes"

describe("formatBytes", () => {
  it("returns undefined for nullish, empty or invalid inputs", () => {
    expect(formatBytes(undefined, "en")).toBeUndefined()
    expect(formatBytes(null, "en")).toBeUndefined()
    expect(formatBytes("", "en")).toBeUndefined()
    expect(formatBytes("not-a-number", "en")).toBeUndefined()
    expect(formatBytes(-1, "en")).toBeUndefined()
    expect(formatBytes(Number.NaN, "en")).toBeUndefined()
  })

  it("formats bytes below 1 kB without decimals", () => {
    expect(formatBytes(0, "en")).toBe("0 bytes")
    expect(formatBytes(512, "en")).toBe("512 bytes")
    expect(formatBytes(999, "en")).toBe("999 bytes")
  })

  it("formats kB / MB / GB with one decimal", () => {
    expect(formatBytes(1000, "en")).toBe("1.0 kB")
    expect(formatBytes(1500, "en")).toBe("1.5 kB")
    expect(formatBytes(1000 ** 2, "en")).toBe("1.0 MB")
    expect(formatBytes(1000 ** 3, "en")).toBe("1.0 GB")
    expect(formatBytes(1000 ** 3 * 4.2, "en")).toBe("4.2 GB")
  })

  it("accepts numeric strings (some providers expose size as text)", () => {
    expect(formatBytes("0", "en")).toBe("0 bytes")
    expect(formatBytes("2000", "en")).toBe("2.0 kB")
    expect(formatBytes(`${1000 ** 2 * 95}`, "en")).toBe("95.0 MB")
  })

  it("formats in the language of the locales", () => {
    const noBreakSpace = "\u00a0"
    const narrowNoBreakSpace = "\u202f"

    expect(formatBytes(512, "fr")).toBe(`512${noBreakSpace}octets`)
    expect(formatBytes(1500, "fr")).toBe(`1,5${narrowNoBreakSpace}ko`)
    expect(formatBytes(1000 ** 3 * 4.2, "fr")).toBe(
      `4,2${narrowNoBreakSpace}Go`,
    )
  })
})
