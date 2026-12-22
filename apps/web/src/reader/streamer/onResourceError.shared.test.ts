import { describe, expect, it } from "vitest"
import {
  StreamerFileDrmError,
  StreamerFileNotFoundError,
  StreamerFileNotSupportedError,
} from "../../errors/errors.shared"
import {
  getStreamerResponseError,
  onResourceError,
} from "./onResourceError.shared"

describe("getStreamerResponseError", () => {
  it.each([
    ["a book with DRM", StreamerFileDrmError],
    ["a book file the streamer cannot read", StreamerFileNotSupportedError],
    ["a book file this device does not have", StreamerFileNotFoundError],
  ])(
    "gives back the error of %s that the streamer answered with",
    (_, StreamerError) => {
      const response = onResourceError(new StreamerError())

      expect(getStreamerResponseError(response)).toBeInstanceOf(StreamerError)
    },
  )

  it("gives back the response of any other error", () => {
    const response = onResourceError(new Error("broken book"))

    expect(getStreamerResponseError(response)).toBe(response)
  })
})
