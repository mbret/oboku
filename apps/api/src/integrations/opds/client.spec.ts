import { text } from "node:stream/consumers"
import { inspect } from "node:util"
import { ObokuErrorCode } from "@oboku/shared"
import { isNonPublicAddressError } from "../../http/publicAddress.js"
import { getUserAddressRequestOptions } from "../../http/userAddressAgents.js"
import {
  allowServers,
  basicAuthorization,
  type ConnectorOptions,
  connectorFor,
  forgetAllowedServers,
  startServer,
} from "./catalog.fixture.js"
import { readSourceErrorCode } from "../plugins/throwSourceError.fixture.js"
import { getFromCatalog } from "./client.js"

vi.mock(
  "../../http/userAddressAgents.js",
  async function spyOnUserAddressRequestOptions(importOriginal) {
    const userAddressAgents =
      await importOriginal<typeof import("../../http/userAddressAgents.js")>()

    return {
      ...userAddressAgents,
      getUserAddressRequestOptions: vi.fn(
        userAddressAgents.getUserAddressRequestOptions,
      ),
    }
  },
)

const readFromCatalog = async ({
  url,
  ...connector
}: ConnectorOptions & { url: string }) => {
  const { stream } = await getFromCatalog(connectorFor(connector), new URL(url))

  return text(stream)
}

describe("getFromCatalog", () => {
  afterEach(function resetRequests() {
    forgetAllowedServers()
    vi.mocked(getUserAddressRequestOptions).mockClear()
  })

  it("sends the connector's credentials to its origin only, redirects included", async () => {
    const files = await startServer({
      "/1.epub": { body: "epub bytes" },
    })
    const catalog = await startServer({
      "/opds/books/1/file": { body: "epub bytes" },
      "/opds/books/1/redirect": {
        status: 307,
        headers: { location: `${files.origin}/1.epub` },
      },
    })
    allowServers(catalog, files)
    const connectorUrl = `${catalog.origin}/opds`

    await expect(
      readFromCatalog({
        url: `${catalog.origin}/opds/books/1/file`,
        connectorUrl,
      }),
    ).resolves.toBe("epub bytes")
    await expect(
      readFromCatalog({
        url: `${catalog.origin}/opds/books/1/redirect`,
        connectorUrl,
      }),
    ).resolves.toBe("epub bytes")
    await expect(
      readFromCatalog({ url: `${files.origin}/1.epub`, connectorUrl }),
    ).resolves.toBe("epub bytes")

    expect(catalog.onRequest.mock.calls).toEqual([
      [{ path: "/opds/books/1/file", authorization: basicAuthorization }],
      [{ path: "/opds/books/1/redirect", authorization: basicAuthorization }],
    ])
    expect(files.onRequest.mock.calls).toEqual([
      [{ path: "/1.epub", authorization: undefined }],
      [{ path: "/1.epub", authorization: undefined }],
    ])
  })

  it("accepts a self-signed certificate from the connector's origin only", async () => {
    const files = await startServer({
      "/1.epub": { body: "epub bytes" },
    })
    const catalog = await startServer({
      "/opds/books/1/file": {
        status: 302,
        headers: { location: `${files.origin}/1.epub` },
      },
    })
    allowServers(catalog, files)

    await readFromCatalog({
      url: `${catalog.origin}/opds/books/1/file`,
      connectorUrl: catalog.origin,
      allowSelfSigned: true,
    })

    expect(vi.mocked(getUserAddressRequestOptions).mock.calls).toEqual([
      [{ allowSelfSigned: true }],
      [{ allowSelfSigned: false }],
    ])
  })

  it("answers with the URL the answer came from, after redirects", async () => {
    const catalog = await startServer({
      "/opds": { status: 301, headers: { location: "/opds/v1/" } },
      "/opds/v1/": { body: "feed" },
    })
    allowServers(catalog)

    const { stream, url } = await getFromCatalog(
      connectorFor({ connectorUrl: catalog.origin }),
      new URL(`${catalog.origin}/opds`),
    )

    await expect(text(stream)).resolves.toBe("feed")
    expect(url.href).toBe(`${catalog.origin}/opds/v1/`)
  })

  it("reports an answer cut short as a failed request, without the request's credentials", async () => {
    const catalog = await startServer({
      "/opds/books/1/file": { body: "epub bytes", keepsAnswerOpen: true },
    })
    allowServers(catalog)
    const download = new AbortController()

    const { stream } = await getFromCatalog(
      connectorFor({ connectorUrl: catalog.origin }),
      new URL(`${catalog.origin}/opds/books/1/file`),
      { signal: download.signal },
    )
    const chunks = stream[Symbol.asyncIterator]()
    await chunks.next()
    download.abort()
    const nextChunk = chunks.next()

    await expect(nextChunk).rejects.toThrow(
      `OPDS request to ${catalog.origin} failed: canceled`,
    )
    await expect(nextChunk).rejects.toMatchObject({ kind: "no-answer" })
    await expect(nextChunk).rejects.not.toHaveProperty("config")
  })

  it("reports an answer that passes its deadline as timed out", async () => {
    const catalog = await startServer({
      "/opds": { body: "<feed>", keepsAnswerOpen: true },
    })
    allowServers(catalog)
    const deadline = new AbortController()

    const { stream } = await getFromCatalog(
      connectorFor({ connectorUrl: catalog.origin }),
      new URL(`${catalog.origin}/opds`),
      { signal: deadline.signal },
    )
    const chunks = stream[Symbol.asyncIterator]()
    await chunks.next()
    deadline.abort(new DOMException("The feed timed out", "TimeoutError"))
    const nextChunk = chunks.next()

    await expect(nextChunk).rejects.toMatchObject({ kind: "timed-out" })
    await expect(readSourceErrorCode("opds", nextChunk)).resolves.toBe(
      ObokuErrorCode.ERROR_DATASOURCE_TIMEOUT,
    )
  })

  it("closes the answer when its reader stops early", async () => {
    const catalog = await startServer({
      "/opds/books/1/file": { body: "epub bytes", keepsAnswerOpen: true },
    })
    allowServers(catalog)

    const { stream } = await getFromCatalog(
      connectorFor({ connectorUrl: catalog.origin }),
      new URL(`${catalog.origin}/opds/books/1/file`),
    )
    stream.destroy()

    await vi.waitFor(function expectAnswerClosed() {
      expect(catalog.onAnswerClosed).toHaveBeenCalledWith("/opds/books/1/file")
    })
  })

  it("reports a catalog refusing the login with the status it answered", async () => {
    const catalog = await startServer({
      "/opds": { status: 401, headers: { "www-authenticate": "Basic" } },
    })
    allowServers(catalog)

    await expect(
      readFromCatalog({
        url: `${catalog.origin}/opds`,
        connectorUrl: catalog.origin,
      }),
    ).rejects.toMatchObject({ status: 401 })
  })

  it("gives up after five redirects", async () => {
    const catalog = await startServer({
      "/opds": { status: 302, headers: { location: "/opds" } },
    })
    allowServers(catalog)

    const reading = readFromCatalog({
      url: `${catalog.origin}/opds`,
      connectorUrl: catalog.origin,
    })

    await expect(reading).rejects.toThrow(
      `OPDS request to ${catalog.origin} was redirected more than 5 times`,
    )
    await expect(readSourceErrorCode("opds", reading)).resolves.toBe(
      ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SERVER_UNREACHABLE,
    )
    expect(catalog.onRequest).toHaveBeenCalledTimes(6)
  })

  it("refuses a redirect to an address that does not parse", async () => {
    const catalog = await startServer({
      "/opds": { status: 302, headers: { location: "http://[catalog" } },
    })
    allowServers(catalog)

    const reading = readFromCatalog({
      url: `${catalog.origin}/opds`,
      connectorUrl: catalog.origin,
    })

    await expect(reading).rejects.toThrow(
      `OPDS request to ${catalog.origin} was redirected to an invalid address`,
    )
    await expect(readSourceErrorCode("opds", reading)).resolves.toBe(
      ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SERVER_UNREACHABLE,
    )
  })

  it("refuses a redirect out of http(s)", async () => {
    const catalog = await startServer({
      "/opds": {
        status: 302,
        headers: { location: "ftp://catalog.example.com/opds" },
      },
    })
    allowServers(catalog)

    const reading = readFromCatalog({
      url: `${catalog.origin}/opds`,
      connectorUrl: catalog.origin,
    })

    await expect(reading).rejects.toThrow("ftp: is not http(s)")
    await expect(readSourceErrorCode("opds", reading)).resolves.toBe(
      ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SERVER_UNREACHABLE,
    )
  })

  it("refuses a catalog on a private network the instance does not allow, without the request's credentials", async () => {
    const catalog = await startServer({ "/opds": { body: "feed" } })

    const reading = readFromCatalog({
      url: `${catalog.origin}/opds`,
      connectorUrl: catalog.origin,
    })

    await expect(reading).rejects.toSatisfy(isNonPublicAddressError)
    await expect(readSourceErrorCode("opds", reading)).resolves.toBe(
      ObokuErrorCode.ERROR_ADDRESS_NOT_ALLOWED,
    )
    await expect(
      reading.catch(function printInFull(error: unknown) {
        return inspect(error, { depth: Number.POSITIVE_INFINITY })
      }),
    ).resolves.not.toContain(basicAuthorization)
  })
})
