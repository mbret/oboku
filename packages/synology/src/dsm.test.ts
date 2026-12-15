import { describe, expect, it } from "vitest"
import {
  isSynologyDownloadErrorContentType,
  isSynologySessionApiError,
  normalizeSynologyBaseUrl,
  parseSynologyLoginPayload,
  SynologyApiError,
} from "./dsm"

describe("DSM helpers", () => {
  it("normalizes trailing slashes and strips search params", () => {
    expect(
      normalizeSynologyBaseUrl(
        "https://nas.example.com:5001/drive/?foo=bar#hash",
      ),
    ).toBe("https://nas.example.com:5001/drive")
  })

  it.each([
    { contentType: "application/json; charset=utf-8", isError: true },
    { contentType: "Application/JSON", isError: true },
    { contentType: "application/octet-stream", isError: false },
    { contentType: null, isError: false },
    { contentType: undefined, isError: false },
  ])(
    "tells a download error from a file by its content type: $contentType",
    ({ contentType, isError }) => {
      expect(isSynologyDownloadErrorContentType(contentType)).toBe(isError)
    },
  )

  it("names the error code of an answer that failed", () => {
    function parseRefusedLogin() {
      return parseSynologyLoginPayload({
        success: false,
        error: { code: 400 },
      })
    }

    expect(parseRefusedLogin).toThrow(SynologyApiError)
    expect(parseRefusedLogin).toThrow(
      expect.objectContaining({
        apiErrorCode: 400,
        message: "synology_request_failed:400",
      }),
    )
  })

  it.each([
    { apiErrorCode: 105, isSessionError: true },
    { apiErrorCode: 106, isSessionError: true },
    { apiErrorCode: 107, isSessionError: true },
    { apiErrorCode: 119, isSessionError: true },
    { apiErrorCode: 408, isSessionError: false },
    { apiErrorCode: undefined, isSessionError: false },
  ])(
    "tells a session error by its code: $apiErrorCode",
    ({ apiErrorCode, isSessionError }) => {
      expect(
        isSynologySessionApiError(new SynologyApiError(apiErrorCode)),
      ).toBe(isSessionError)
    },
  )
})
