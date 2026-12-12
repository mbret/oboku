import { createApiClient } from "@oboku/shared"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { HttpApiClientWeb } from "../../../http"
import {
  browseSynologyDrive,
  getSynologyDriveBrowseItem,
  type SynologyDriveSession,
} from "./client"

const API_URL = "https://api.oboku.test"

const proxiedSession: SynologyDriveSession = {
  auth: { baseUrl: "https://nas.example.com", username: "reader" },
  sid: "dsm-session-id",
  allowSelfSigned: true,
  proxyThroughServer: true,
}

const duneItem = {
  fileId: "42",
  hasChildren: false,
  id: "file:42",
  name: "Dune.epub",
  path: "/mydrive/Books/Dune.epub",
  type: "file",
}

const createHttpClientApi = (api: typeof fetch) =>
  // The client only calls the API through `sdkClient`; the double cast lets a
  // client on a stubbed fetch stand in for the full client.
  ({
    sdkClient: createApiClient({
      baseUrl: API_URL,
      throwOnError: true,
      fetch: api,
    }),
  }) as unknown as HttpApiClientWeb

const readApiRequest = async (api: ReturnType<typeof vi.fn<typeof fetch>>) => {
  const apiRequest = api.mock.lastCall?.[0]

  if (!(apiRequest instanceof Request)) throw new Error("No API request")

  return { url: apiRequest.url, body: await apiRequest.json() }
}

describe("with a session oboku's server opened", () => {
  const nas = vi.fn<typeof fetch>()

  beforeEach(function stubNas() {
    vi.stubGlobal("fetch", nas)
  })

  afterEach(function restoreFetch() {
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  it("lists a folder through oboku's server", async () => {
    const api = vi.fn<typeof fetch>(async function answerItems() {
      return Response.json({ items: [duneItem] })
    })

    const { items } = await browseSynologyDrive({
      httpClientApi: createHttpClientApi(api),
      nodeId: "folder:7",
      session: proxiedSession,
    })

    expect(items).toEqual([duneItem])
    expect(await readApiRequest(api)).toEqual({
      url: `${API_URL}/connectors/synology-drive/items`,
      body: {
        url: proxiedSession.auth.baseUrl,
        sid: proxiedSession.sid,
        allowSelfSigned: true,
        nodeId: "folder:7",
      },
    })
    expect(nas).not.toHaveBeenCalled()
  })

  it("reads an item through oboku's server", async () => {
    const api = vi.fn<typeof fetch>(async function answerItem() {
      return Response.json(duneItem)
    })

    const item = await getSynologyDriveBrowseItem({
      fileId: "42",
      httpClientApi: createHttpClientApi(api),
      session: proxiedSession,
    })

    expect(item).toEqual(duneItem)
    expect(await readApiRequest(api)).toEqual({
      url: `${API_URL}/connectors/synology-drive/item`,
      body: {
        url: proxiedSession.auth.baseUrl,
        sid: proxiedSession.sid,
        allowSelfSigned: true,
        fileId: "42",
      },
    })
    expect(nas).not.toHaveBeenCalled()
  })
})
