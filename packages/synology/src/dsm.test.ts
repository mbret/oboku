import { describe, expect, it, vi } from "vitest"
import {
  buildSynologyEntryUrls,
  isSynologyDownloadErrorContentType,
  isSynologySessionApiError,
  isSynologySignInRefusedApiError,
  normalizeSynologyBaseUrl,
  parseSynologyDownloadFailure,
  parseSynologyLoginPayload,
  requestFirstAnsweringSynologyApiAddress,
  type SynologyApiAddressAnswer,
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

  it("gives an entry URL with the query and the session for each API address", () => {
    const urls = buildSynologyEntryUrls(
      { auth: { baseUrl: "https://nas.example.com:5001/drive" }, sid: "sid-1" },
      { api: "SYNO.SynologyDrive.Files", method: "download" },
    ).map((url) => new URL(url))

    expect(urls.map((url) => `${url.origin}${url.pathname}`)).toEqual([
      "https://nas.example.com:5001/drive/webapi/entry.cgi",
      "https://nas.example.com:5001/webapi/entry.cgi",
    ])
    expect(urls.map((url) => Object.fromEntries(url.searchParams))).toEqual([
      { api: "SYNO.SynologyDrive.Files", method: "download", _sid: "sid-1" },
      { api: "SYNO.SynologyDrive.Files", method: "download", _sid: "sid-1" },
    ])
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

  it.each([
    {
      payload: { success: false, error: { code: 408 } },
      failure: { code: 408 },
    },
    { payload: { success: false }, failure: { code: undefined } },
    { payload: { success: true }, failure: undefined },
    { payload: "not a DSM answer", failure: undefined },
  ])(
    "reads the failure of a refused download: $payload",
    ({ payload, failure }) => {
      expect(parseSynologyDownloadFailure(payload)).toEqual(failure)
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

  it.each([
    { apiErrorCode: 400, isSignInRefused: true },
    { apiErrorCode: 403, isSignInRefused: true },
    { apiErrorCode: 407, isSignInRefused: true },
    { apiErrorCode: 410, isSignInRefused: true },
    { apiErrorCode: 405, isSignInRefused: false },
    { apiErrorCode: 119, isSignInRefused: false },
    { apiErrorCode: undefined, isSignInRefused: false },
  ])(
    "tells a refused sign-in by its code: $apiErrorCode",
    ({ apiErrorCode, isSignInRefused }) => {
      expect(
        isSynologySignInRefusedApiError(new SynologyApiError(apiErrorCode)),
      ).toBe(isSignInRefused)
    },
  )
})

describe("requestFirstAnsweringSynologyApiAddress", () => {
  const notFoundError = new Error("404 at every address")

  const requestAddresses = (
    answers: Record<string, SynologyApiAddressAnswer<string>>,
  ) => {
    const request = vi.fn(async (url: string) => {
      const answer = answers[url]

      if (!answer) throw new Error(`no answer for ${url}`)

      return answer
    })

    return {
      request,
      result: requestFirstAnsweringSynologyApiAddress({
        request,
        toNotFoundError: () => notFoundError,
        urls: Object.keys(answers),
      }),
    }
  }

  it("gives the value of the first address that answers", async () => {
    const { request, result } = requestAddresses({
      primary: { type: "not-found" },
      fallback: { type: "answered", value: "items" },
    })

    await expect(result).resolves.toBe("items")
    expect(request.mock.calls).toEqual([["primary"], ["fallback"]])
  })

  it("stops at the first address that answers", async () => {
    const { request, result } = requestAddresses({
      primary: { type: "answered", value: "items" },
      fallback: { type: "answered", value: "other items" },
    })

    await expect(result).resolves.toBe("items")
    expect(request.mock.calls).toEqual([["primary"]])
  })

  it("tries the next address when one is unreachable", async () => {
    const { result } = requestAddresses({
      primary: { type: "unreachable", error: new Error("unreachable") },
      fallback: { type: "answered", value: "items" },
    })

    await expect(result).resolves.toBe("items")
  })

  it("fails with the last unreachable address before a 404", async () => {
    const unreachable = new Error("unreachable")
    const { result } = requestAddresses({
      primary: { type: "unreachable", error: unreachable },
      fallback: { type: "not-found" },
    })

    await expect(result).rejects.toBe(unreachable)
  })

  it("fails with the error of toNotFoundError when every address answers 404", async () => {
    const { result } = requestAddresses({
      primary: { type: "not-found" },
      fallback: { type: "not-found" },
    })

    await expect(result).rejects.toBe(notFoundError)
  })

  it("fails with what the request throws", async () => {
    const failure = new Error("status 500")
    const request = vi.fn(async () => {
      throw failure
    })

    await expect(
      requestFirstAnsweringSynologyApiAddress({
        request,
        toNotFoundError: () => notFoundError,
        urls: ["primary", "fallback"],
      }),
    ).rejects.toBe(failure)
    expect(request).toHaveBeenCalledTimes(1)
  })
})
