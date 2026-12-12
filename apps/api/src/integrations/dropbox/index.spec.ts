import { type LinkDocTypeForSource, ObokuErrorCode } from "@oboku/shared"
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  type Mock,
  vi,
} from "vitest"
import { readSourceErrorCode } from "../plugins/toSourceErrorCode.fixture.js"
import { sourcePlugin as dropboxSourcePlugin } from "./index.js"

const providerCredentials = {
  accessToken: "dropbox-access-token",
  accessTokenExpiresAt: "2026-12-31T00:00:00.000Z",
  clientId: "dropbox-client-id",
  codeVerifier: "dropbox-code-verifier",
}

const bookLink: LinkDocTypeForSource<"dropbox"> = {
  _id: "link",
  _rev: "1-link",
  rxdbMeta: { lwt: 0 },
  rx_model: "link",
  type: "dropbox",
  book: "book",
  createdAt: "2026-01-01T00:00:00.000Z",
  modifiedAt: null,
  data: { fileId: "id:dune" },
}

const answerDropboxError = (status: number, errorSummary: string) =>
  new Response(JSON.stringify({ error_summary: errorSummary, error: {} }), {
    status,
    headers: { "Content-Type": "application/json" },
  })

describe("Dropbox source plugin", () => {
  let fetchMock: Mock<typeof fetch>

  beforeEach(() => {
    fetchMock = vi.fn<typeof fetch>()
    vi.stubGlobal("fetch", fetchMock)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it.each([
    {
      failure: "a path Dropbox does not find",
      answerRequest: async () => answerDropboxError(409, "path/not_found/.."),
      code: ObokuErrorCode.ERROR_RESOURCE_NOT_FOUND,
    },
    {
      failure: "any other conflict of Dropbox",
      answerRequest: async () => answerDropboxError(409, "path/not_file/.."),
      code: ObokuErrorCode.ERROR_DATASOURCE_UNKNOWN,
    },
    {
      failure: "an access token Dropbox refuses",
      answerRequest: async () =>
        answerDropboxError(401, "expired_access_token/.."),
      code: ObokuErrorCode.ERROR_DATASOURCE_UNAUTHORIZED,
    },
    {
      failure: "a rate limit of Dropbox",
      answerRequest: async () =>
        answerDropboxError(429, "too_many_requests/.."),
      code: ObokuErrorCode.ERROR_DATASOURCE_RATE_LIMIT_EXCEEDED,
    },
    {
      failure: "Dropbox out of reach",
      answerRequest: async () => {
        throw new TypeError("fetch failed", {
          cause: new Error("getaddrinfo ENOTFOUND api.dropboxapi.com"),
        })
      },
      code: ObokuErrorCode.ERROR_DATASOURCE_UNKNOWN,
    },
    {
      failure: "a request that fetch refuses to send, as oboku's own",
      answerRequest: async () => {
        throw new TypeError("Invalid header value")
      },
      code: undefined,
    },
  ])(
    "reads $failure from a request for a file's metadata",
    async ({ answerRequest, code }) => {
      fetchMock.mockImplementation(answerRequest)

      const reading = dropboxSourcePlugin.getFileMetadata({
        link: bookLink,
        providerCredentials,
      })

      await expect(readSourceErrorCode("dropbox", reading)).resolves.toBe(code)
    },
  )

  it("reads a download of a path Dropbox does not find as not found", async () => {
    fetchMock.mockResolvedValue(answerDropboxError(409, "path/not_found/.."))

    const downloading = dropboxSourcePlugin.download(
      bookLink,
      providerCredentials,
    )

    await expect(readSourceErrorCode("dropbox", downloading)).resolves.toBe(
      ObokuErrorCode.ERROR_RESOURCE_NOT_FOUND,
    )
  })
})
