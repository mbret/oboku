import { type LinkDocTypeForSource, ObokuErrorCode } from "@oboku/shared"
import { google } from "googleapis"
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
import { authorize } from "./helpers.js"
import { sourcePlugin as driveSourcePlugin } from "./index.js"
import { getSynchronizeAbleLibrarySyncFromItems } from "./sync.js"

const providerCredentials = { access_token: "ya29.drive-access-token" }

const bookLink: LinkDocTypeForSource<"DRIVE"> = {
  _id: "link",
  _rev: "1-link",
  rxdbMeta: { lwt: 0 },
  rx_model: "link",
  type: "DRIVE",
  book: "book",
  createdAt: "2026-01-01T00:00:00.000Z",
  modifiedAt: null,
  data: { fileId: "dune" },
}

const answerDriveError = (status: number, reason: string) =>
  new Response(
    JSON.stringify({ error: { code: status, errors: [{ reason }] } }),
    { status, headers: { "Content-Type": "application/json" } },
  )

describe("Drive source plugin", () => {
  let fetchMock: Mock<typeof fetch>

  beforeEach(() => {
    fetchMock = vi.fn<typeof fetch>()
    google.options({ fetchImplementation: fetchMock, retry: false })
  })

  afterEach(() => {
    google.options({})
  })

  it.each([
    {
      failure: "a file Drive does not find",
      answerRequest: async () => answerDriveError(404, "notFound"),
      code: ObokuErrorCode.ERROR_RESOURCE_NOT_FOUND,
    },
    {
      failure: "a rate limit that Drive answers with 403",
      answerRequest: async () => answerDriveError(403, "userRateLimitExceeded"),
      code: ObokuErrorCode.ERROR_DATASOURCE_RATE_LIMIT_EXCEEDED,
    },
    {
      failure: "a file the access token may not read",
      answerRequest: async () =>
        answerDriveError(403, "insufficientFilePermissions"),
      code: ObokuErrorCode.ERROR_DATASOURCE_UNAUTHORIZED,
    },
    {
      failure: "an access token Drive refuses",
      answerRequest: async () => answerDriveError(401, "authError"),
      code: ObokuErrorCode.ERROR_DATASOURCE_UNAUTHORIZED,
    },
    {
      failure: "Drive out of reach",
      answerRequest: async () => {
        throw new TypeError("fetch failed", {
          cause: new Error("getaddrinfo ENOTFOUND www.googleapis.com"),
        })
      },
      code: ObokuErrorCode.ERROR_DATASOURCE_UNKNOWN,
    },
  ])(
    "reads $failure from a request for a file's metadata",
    async ({ answerRequest, code }) => {
      fetchMock.mockImplementation(answerRequest)

      const reading = driveSourcePlugin.getFileMetadata({
        link: bookLink,
        providerCredentials,
      })

      await expect(readSourceErrorCode("DRIVE", reading)).resolves.toBe(code)
    },
  )

  it("reads a refused download as refused, though gaxios does not parse a streamed answer", async () => {
    fetchMock.mockResolvedValue(answerDriveError(403, "downloadQuotaExceeded"))

    const downloading = driveSourcePlugin.download(
      bookLink,
      providerCredentials,
    )

    await expect(readSourceErrorCode("DRIVE", downloading)).resolves.toBe(
      ObokuErrorCode.ERROR_DATASOURCE_UNAUTHORIZED,
    )
  })

  it("reads a file Drive does not find during a sync as not found", async () => {
    fetchMock.mockResolvedValue(answerDriveError(404, "notFound"))

    const synchronizing = getSynchronizeAbleLibrarySyncFromItems({
      items: ["dune"],
      drive: google.drive({
        version: "v3",
        auth: await authorize({ credentials: providerCredentials }),
      }),
    })

    await expect(readSourceErrorCode("DRIVE", synchronizing)).resolves.toBe(
      ObokuErrorCode.ERROR_RESOURCE_NOT_FOUND,
    )
  })
})
