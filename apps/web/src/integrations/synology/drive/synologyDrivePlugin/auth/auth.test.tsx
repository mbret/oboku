import { createApiClient } from "@oboku/shared"
import { cleanup, renderHook } from "@testing-library/react"
import type { ReactNode } from "react"
import { afterEach, describe, expect, it, vi } from "vitest"
import {
  HttpClientApiContext,
  type HttpApiClientWeb,
} from "../../../../../http"

const mocks = vi.hoisted(function createSynologySessionMocks() {
  return { extractConnectorData: vi.fn() }
})

vi.mock(
  "../../../../../connectors/useExtractConnectorData",
  function mockExtractConnectorData() {
    return {
      useExtractConnectorData: function useExtractConnectorData() {
        return { mutateAsync: mocks.extractConnectorData }
      },
    }
  },
)

import { useRequestSynologySession } from "../../../common/useRequestSynologySession"
import { clearSynologyDriveSession, synologyDriveSessionSource } from "./auth"

const API_URL = "https://api.oboku.test"
const DSM_SESSION_ID = "dsm-session-id"

const NAS_CONNECTOR = {
  id: "connector",
  type: "synology-drive",
  url: "https://nas.example.com:5001",
  username: "reader",
  password: "dsm-password",
  passwordAsSecretId: "password-secret",
  allowSelfSigned: true,
}

const PROXIED_NAS_CONNECTOR = { ...NAS_CONNECTOR, proxyThroughServer: true }

const stubNas = () => {
  const nas = vi.fn<typeof fetch>(async function answerDsmSignIn() {
    return Response.json({ success: true, data: { sid: DSM_SESSION_ID } })
  })
  vi.stubGlobal("fetch", nas)

  return nas
}

const answerSignInThroughServer = vi.fn<typeof fetch>(
  async function answerServerSignIn() {
    return Response.json({ sid: DSM_SESSION_ID })
  },
)

const renderRequestSynologyDriveSession = (api: typeof fetch) => {
  // The hook only calls the API through `sdkClient`; the double cast lets a
  // client on a stubbed fetch stand in for the full client.
  const httpClientApi = {
    sdkClient: createApiClient({
      baseUrl: API_URL,
      throwOnError: true,
      fetch: api,
    }),
  } as unknown as HttpApiClientWeb

  return renderHook(
    function useRequestSynologyDriveSession() {
      return useRequestSynologySession(synologyDriveSessionSource)
    },
    {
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
    },
  )
}

describe("useRequestSynologySession (Synology Drive)", () => {
  afterEach(() => {
    cleanup()
    clearSynologyDriveSession()
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  it("signs in through oboku's server, reaching no NAS, for a connector that uses it as a proxy", async () => {
    mocks.extractConnectorData.mockResolvedValue({
      data: PROXIED_NAS_CONNECTOR,
    })
    const nas = stubNas()
    const { result } = renderRequestSynologyDriveSession(
      answerSignInThroughServer,
    )

    const session = await result.current({ connectorId: "connector" })

    expect(session).toMatchObject({
      auth: { baseUrl: NAS_CONNECTOR.url, username: NAS_CONNECTOR.username },
      sid: DSM_SESSION_ID,
      proxyThroughServer: true,
      allowSelfSigned: true,
    })
    const apiRequest = answerSignInThroughServer.mock.lastCall?.[0]
    expect(apiRequest).toBeInstanceOf(Request)
    if (!(apiRequest instanceof Request)) return
    expect(apiRequest.url).toBe(`${API_URL}/connectors/synology-drive/sign-in`)
    expect(await apiRequest.json()).toEqual({
      url: NAS_CONNECTOR.url,
      username: NAS_CONNECTOR.username,
      providerCredentials: { password: NAS_CONNECTOR.password },
      allowSelfSigned: true,
    })
    expect(nas).not.toHaveBeenCalled()
  })

  it("keeps the session that oboku's server opened for the next request", async () => {
    mocks.extractConnectorData.mockResolvedValue({
      data: PROXIED_NAS_CONNECTOR,
    })
    const { result } = renderRequestSynologyDriveSession(
      answerSignInThroughServer,
    )

    const firstSession = await result.current({ connectorId: "connector" })
    const nextSession = await result.current({ connectorId: "connector" })

    expect(nextSession).toBe(firstSession)
    expect(answerSignInThroughServer).toHaveBeenCalledTimes(1)
  })

  it("signs in from the browser again once the connector stops using oboku's server as a proxy", async () => {
    mocks.extractConnectorData.mockResolvedValue({
      data: PROXIED_NAS_CONNECTOR,
    })
    const nas = stubNas()
    const { result } = renderRequestSynologyDriveSession(
      answerSignInThroughServer,
    )
    await result.current({ connectorId: "connector" })
    mocks.extractConnectorData.mockResolvedValue({ data: NAS_CONNECTOR })

    const session = await result.current({ connectorId: "connector" })

    expect(session.proxyThroughServer).toBe(false)
    expect(nas).toHaveBeenCalledTimes(1)
  })

  it("signs in to the NAS from the browser without the proxy setting", async () => {
    mocks.extractConnectorData.mockResolvedValue({ data: NAS_CONNECTOR })
    const nas = stubNas()
    const api = vi.fn<typeof fetch>()
    const { result } = renderRequestSynologyDriveSession(api)

    const session = await result.current({ connectorId: "connector" })

    expect(session).toMatchObject({
      sid: DSM_SESSION_ID,
      proxyThroughServer: false,
    })
    expect(nas).toHaveBeenCalledTimes(1)
    expect(api).not.toHaveBeenCalled()
  })
})
