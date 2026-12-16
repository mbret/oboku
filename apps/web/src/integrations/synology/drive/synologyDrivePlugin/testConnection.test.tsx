import { createApiClient } from "@oboku/shared"
import { cleanup, renderHook } from "@testing-library/react"
import type { ReactNode } from "react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { HttpClientApiContext, type HttpApiClientWeb } from "../../../../http"
import { useTestSynologyConnection } from "../../common/useTestSynologyConnection"
import { signInSynologyDrive } from "./client"

const API_URL = "https://api.oboku.test"

const stubNas = () => {
  const nas = vi.fn<typeof fetch>(async function answerDsmSignIn() {
    return Response.json({ success: true, data: { sid: "dsm-session-id" } })
  })
  vi.stubGlobal("fetch", nas)

  return nas
}

const NAS_CONNECTION = {
  url: "https://nas.example.com:5001",
  username: "reader",
  password: "dsm-password",
  allowSelfSigned: true,
}

const renderTestSynologyDriveConnection = (api: typeof fetch) => {
  // The hook only calls the API through `sdkClient`; the double cast lets a
  // client on a stubbed fetch stand in for the full client.
  const httpClientApi = {
    sdkClient: createApiClient({
      baseUrl: API_URL,
      throwOnError: true,
      fetch: api,
    }),
  } as unknown as HttpApiClientWeb

  return renderHook(() => useTestSynologyConnection(signInSynologyDrive), {
    wrapper: function HttpClientApiWrapper({
      children,
    }: {
      children: ReactNode
    }) {
      return (
        <HttpClientApiContext.Provider value={httpClientApi}>
          {children}
        </HttpClientApiContext.Provider>
      )
    },
  })
}

describe("Synology Drive connection test", () => {
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  it("signs in through oboku's server, reaching no NAS, for a connector that uses it as a proxy", async () => {
    const nas = stubNas()
    const api = vi.fn<typeof fetch>(async function acceptSignIn() {
      return Response.json({ sid: "dsm-session-id" })
    })
    const { result } = renderTestSynologyDriveConnection(api)

    const isConnected = await result.current({
      ...NAS_CONNECTION,
      proxyThroughServer: true,
    })

    expect(isConnected).toBe(true)
    const apiRequest = api.mock.lastCall?.[0]
    expect(apiRequest).toBeInstanceOf(Request)
    if (!(apiRequest instanceof Request)) return
    expect(apiRequest.url).toBe(`${API_URL}/connectors/synology-drive/sign-in`)
    expect(await apiRequest.json()).toEqual({
      url: NAS_CONNECTION.url,
      username: NAS_CONNECTION.username,
      providerCredentials: { password: NAS_CONNECTION.password },
      allowSelfSigned: true,
    })
    expect(nas).not.toHaveBeenCalled()
  })

  it("fails the test when oboku's server cannot sign in to the NAS", async () => {
    const api = vi.fn<typeof fetch>(async function refuseSignIn() {
      return Response.json(
        { errors: [{ code: "ERROR_PROVIDER_CONNECTION_SIGN_IN_REFUSED" }] },
        { status: 400 },
      )
    })
    const { result } = renderTestSynologyDriveConnection(api)

    const isConnected = await result.current({
      ...NAS_CONNECTION,
      proxyThroughServer: true,
    })

    expect(isConnected).toBe(false)
  })

  it("signs in to the NAS from the browser without the proxy setting", async () => {
    const nas = stubNas()
    const api = vi.fn<typeof fetch>()
    const { result } = renderTestSynologyDriveConnection(api)

    const isConnected = await result.current(NAS_CONNECTION)

    expect(isConnected).toBe(true)
    expect(nas).toHaveBeenCalledTimes(1)
    const nasRequestUrl = nas.mock.lastCall?.[0]
    expect(nasRequestUrl).toBeInstanceOf(URL)
    if (!(nasRequestUrl instanceof URL)) return
    expect(nasRequestUrl.origin).toBe(NAS_CONNECTION.url)
    expect(nasRequestUrl.searchParams.get("method")).toBe("login")
    expect(api).not.toHaveBeenCalled()
  })

  it("returns the same test on every render, so the connection test runs once", () => {
    const { result, rerender } = renderTestSynologyDriveConnection(vi.fn())
    const firstTest = result.current

    rerender()

    expect(result.current).toBe(firstTest)
  })
})
