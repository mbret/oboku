import {
  createApiClient,
  type SynologyDriveConnectorDocType,
} from "@oboku/shared"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { HttpApiClientWeb } from "../../../../http"
import {
  clearSynologyDriveSession,
  requestSynologyDriveSessionForConnectorData,
} from "./auth"

const API_URL = "https://api.oboku.test"

const nasConnectorData: SynologyDriveConnectorDocType & { password: string } = {
  id: "nas",
  type: "synology-drive",
  url: "https://nas.example.com",
  username: "reader",
  passwordAsSecretId: "nas-secret",
  password: "dsm-password",
}

const createHttpClientApi = (api: typeof fetch) =>
  // The session code only calls the API through `sdkClient`; the double cast
  // lets a client on a stubbed fetch stand in for the full client.
  ({
    sdkClient: createApiClient({
      baseUrl: API_URL,
      throwOnError: true,
      fetch: api,
    }),
  }) as unknown as HttpApiClientWeb

describe("requestSynologyDriveSessionForConnectorData", () => {
  const nas = vi.fn<typeof fetch>()
  const api = vi.fn<typeof fetch>()

  beforeEach(function stubNasAndApi() {
    nas.mockImplementation(async function answerNasSignIn() {
      return Response.json({ data: { sid: "browser-sid" }, success: true })
    })
    api.mockImplementation(async function answerServerSignIn() {
      return Response.json({ sid: "server-sid" })
    })
    vi.stubGlobal("fetch", nas)
  })

  afterEach(function clearSessionAndStubs() {
    clearSynologyDriveSession()
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  it("keeps the session of a connector that did not change", async () => {
    const httpClientApi = createHttpClientApi(api)

    const first = await requestSynologyDriveSessionForConnectorData({
      data: nasConnectorData,
      httpClientApi,
    })
    const second = await requestSynologyDriveSessionForConnectorData({
      data: nasConnectorData,
      httpClientApi,
    })

    expect(second).toBe(first)
    expect(nas).toHaveBeenCalledTimes(1)
    expect(api).not.toHaveBeenCalled()
  })

  it("signs in again through oboku's server once the connector uses it as a proxy", async () => {
    const httpClientApi = createHttpClientApi(api)

    await requestSynologyDriveSessionForConnectorData({
      data: nasConnectorData,
      httpClientApi,
    })
    const proxiedSession = await requestSynologyDriveSessionForConnectorData({
      data: { ...nasConnectorData, proxyThroughServer: true },
      httpClientApi,
    })

    expect(proxiedSession).toMatchObject({
      connectorId: nasConnectorData.id,
      proxyThroughServer: true,
      sid: "server-sid",
    })
    expect(nas).toHaveBeenCalledTimes(1)
    const apiRequest = api.mock.lastCall?.[0]
    expect(apiRequest).toBeInstanceOf(Request)
    if (!(apiRequest instanceof Request)) return
    expect(apiRequest.url).toBe(`${API_URL}/connectors/synology-drive/sign-in`)
  })
})
