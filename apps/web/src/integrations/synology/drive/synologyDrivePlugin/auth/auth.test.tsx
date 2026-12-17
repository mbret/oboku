import type { SynologyDriveConnectorDocType } from "@oboku/shared"
import {
  onlineManager,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query"
import { cleanup, renderHook } from "@testing-library/react"
import type { ReactNode } from "react"
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest"
import { HttpClientApiContext } from "../../../../../http"

const mocks = vi.hoisted(function createSynologySessionMocks() {
  return { extractConnectorData: vi.fn(), connectors: vi.fn() }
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

vi.mock("../../../../../rxdb/RxDbProvider", async function mockRxDbProvider() {
  const { createFakeSettingsDatabaseModule } = await import(
    "../../../common/testing/fakeSettingsDatabase"
  )

  return createFakeSettingsDatabaseModule(function listSavedConnectors() {
    return mocks.connectors()
  })
})

import {
  SynologyAuthenticationError,
  type SynologyConnectorSession,
} from "../../../common/client"
import { createTestHttpClientApi } from "../../../../plugins/common/testing/testHttpClientApi"
import { useWithSynologySession } from "../../../common/useWithSynologySession"
import { synologyDriveSessionSource } from "./auth"

const API_URL = "https://api.oboku.test"
const DSM_SESSION_ID = "dsm-session-id"
const SESSION_MAX_AGE_MS = 15 * 60 * 1000

const NAS_CONNECTOR: SynologyDriveConnectorDocType = {
  id: "connector",
  type: "synology-drive",
  url: "https://nas.example.com:5001",
  username: "reader",
  passwordAsSecretId: "password-secret",
  allowSelfSigned: true,
}

const PROXIED_NAS_CONNECTOR = { ...NAS_CONNECTOR, proxyThroughServer: true }

const saveConnector = (connector: SynologyDriveConnectorDocType) => {
  mocks.connectors.mockReturnValue([connector])
  mocks.extractConnectorData.mockResolvedValue({
    data: { ...connector, password: "dsm-password" },
  })
}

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

async function readSession(session: SynologyConnectorSession) {
  return session
}

const renderSynologyDriveSession = (api: typeof fetch) => {
  const httpClientApi = createTestHttpClientApi({
    baseUrl: API_URL,
    fetch: api,
  })
  const queryClient = new QueryClient()

  return renderHook(
    function useSynologyDriveSession() {
      return useWithSynologySession(synologyDriveSessionSource)
    },
    {
      wrapper: function ProvidersWrapper({
        children,
      }: {
        children: ReactNode
      }) {
        return (
          <QueryClientProvider client={queryClient}>
            <HttpClientApiContext.Provider value={httpClientApi}>
              {children}
            </HttpClientApiContext.Provider>
          </QueryClientProvider>
        )
      },
    },
  )
}

describe("useWithSynologySession (Synology Drive)", () => {
  afterEach(() => {
    cleanup()
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  it("signs in through oboku's server, reaching no NAS, for a connector that uses it as a proxy", async () => {
    saveConnector(PROXIED_NAS_CONNECTOR)
    const nas = stubNas()
    const { result } = renderSynologyDriveSession(answerSignInThroughServer)

    const session = await result.current("connector", readSession)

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
      providerCredentials: { password: "dsm-password" },
      allowSelfSigned: true,
    })
    expect(nas).not.toHaveBeenCalled()
  })

  it("keeps the session of a connector for the next request, without the connector's password", async () => {
    saveConnector(PROXIED_NAS_CONNECTOR)
    const { result } = renderSynologyDriveSession(answerSignInThroughServer)

    const firstSession = await result.current("connector", readSession)
    const nextSession = await result.current("connector", readSession)

    expect(nextSession).toBe(firstSession)
    expect(answerSignInThroughServer).toHaveBeenCalledTimes(1)
    expect(mocks.extractConnectorData).toHaveBeenCalledTimes(1)
  })

  it("signs in once for two requests at the same time", async () => {
    saveConnector(PROXIED_NAS_CONNECTOR)
    const { result } = renderSynologyDriveSession(answerSignInThroughServer)

    await Promise.all([
      result.current("connector", readSession),
      result.current("connector", readSession),
    ])

    expect(answerSignInThroughServer).toHaveBeenCalledTimes(1)
  })

  it("signs in from the browser again once the connector stops using oboku's server as a proxy", async () => {
    saveConnector(PROXIED_NAS_CONNECTOR)
    const nas = stubNas()
    const { result } = renderSynologyDriveSession(answerSignInThroughServer)
    await result.current("connector", readSession)
    saveConnector(NAS_CONNECTOR)

    const session = await result.current("connector", readSession)

    expect(session.proxyThroughServer).toBe(false)
    expect(nas).toHaveBeenCalledTimes(1)
  })

  it("signs in to the NAS from the browser without the proxy setting", async () => {
    saveConnector(NAS_CONNECTOR)
    const nas = stubNas()
    const api = vi.fn<typeof fetch>()
    const { result } = renderSynologyDriveSession(api)

    const session = await result.current("connector", readSession)

    expect(session).toMatchObject({
      sid: DSM_SESSION_ID,
      proxyThroughServer: false,
    })
    expect(nas).toHaveBeenCalledTimes(1)
    expect(api).not.toHaveBeenCalled()
  })

  it("signs in again once the session is 15 minutes old", async () => {
    vi.useFakeTimers({ toFake: ["Date"] })
    saveConnector(PROXIED_NAS_CONNECTOR)
    const { result } = renderSynologyDriveSession(answerSignInThroughServer)
    await result.current("connector", readSession)

    vi.setSystemTime(Date.now() + SESSION_MAX_AGE_MS)
    await result.current("connector", readSession)

    expect(answerSignInThroughServer).toHaveBeenCalledTimes(2)
  })

  it("signs in again when asked to, even with a recent session", async () => {
    saveConnector(PROXIED_NAS_CONNECTOR)
    const { result } = renderSynologyDriveSession(answerSignInThroughServer)
    await result.current("connector", readSession)

    await result.current("connector", readSession, { forceRefresh: true })

    expect(answerSignInThroughServer).toHaveBeenCalledTimes(2)
  })

  it("signs in again and runs once more when the NAS refuses the session", async () => {
    saveConnector(PROXIED_NAS_CONNECTOR)
    const api = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ sid: "refused-session-id" }))
      .mockResolvedValueOnce(Response.json({ sid: DSM_SESSION_ID }))
    const run = vi
      .fn()
      .mockRejectedValueOnce(new SynologyAuthenticationError(401))
      .mockResolvedValueOnce("listed")
    const { result } = renderSynologyDriveSession(api)

    await expect(result.current("connector", run)).resolves.toBe("listed")
    expect(run.mock.calls.map(([session]) => session.sid)).toEqual([
      "refused-session-id",
      DSM_SESSION_ID,
    ])

    await result.current("connector", run)
    expect(run.mock.lastCall?.[0].sid).toBe(DSM_SESSION_ID)
    expect(api).toHaveBeenCalledTimes(2)
  })

  it("signs in again and runs once more when the NAS refuses a session that replaced another", async () => {
    saveConnector(PROXIED_NAS_CONNECTOR)
    const api = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ sid: "first-session-id" }))
      .mockResolvedValueOnce(Response.json({ sid: "refused-session-id" }))
      .mockResolvedValueOnce(Response.json({ sid: DSM_SESSION_ID }))
    const run = vi.fn(async function readSessionUnlessRefused(
      session: SynologyConnectorSession,
    ) {
      if (session.sid === "refused-session-id") {
        throw new SynologyAuthenticationError(401)
      }

      return session.sid
    })
    const { result } = renderSynologyDriveSession(api)
    await result.current("connector", readSession)

    const refreshed = result.current("connector", run, { forceRefresh: true })

    await expect(refreshed).resolves.toBe(DSM_SESSION_ID)
    expect(api).toHaveBeenCalledTimes(3)
  })

  it("runs with the session that another request got, without a new sign-in, when the NAS refused the older one", async () => {
    saveConnector(PROXIED_NAS_CONNECTOR)
    const api = vi
      .fn<typeof fetch>(async function answerExtraSignIn() {
        return Response.json({ sid: "extra-session-id" })
      })
      .mockResolvedValueOnce(Response.json({ sid: "refused-session-id" }))
      .mockResolvedValueOnce(Response.json({ sid: DSM_SESSION_ID }))
    const secondRefusal = Promise.withResolvers<void>()
    const run = vi.fn(async function readSessionUnlessRefused(
      session: SynologyConnectorSession,
    ) {
      if (session.sid !== "refused-session-id") return session.sid

      const refusedRuns = run.mock.calls.filter(
        ([{ sid }]) => sid === "refused-session-id",
      )
      const isSecondRefusedRun = refusedRuns.length === 2

      if (isSecondRefusedRun) await secondRefusal.promise

      throw new SynologyAuthenticationError(401)
    })
    const { result } = renderSynologyDriveSession(api)

    const firstRequest = result.current("connector", run)
    const secondRequest = result.current("connector", run)
    await expect(firstRequest).resolves.toBe(DSM_SESSION_ID)
    secondRefusal.resolve()

    await expect(secondRequest).resolves.toBe(DSM_SESSION_ID)
    expect(api).toHaveBeenCalledTimes(2)
  })

  it("signs in while the browser reports that it is offline", async () => {
    saveConnector(PROXIED_NAS_CONNECTOR)
    onlineManager.setOnline(false)
    onTestFinished(function restoreOnline() {
      onlineManager.setOnline(true)
    })
    const { result } = renderSynologyDriveSession(answerSignInThroughServer)

    const session = await result.current("connector", readSession)

    expect(session.sid).toBe(DSM_SESSION_ID)
  })

  it("keeps the session when a request fails for another reason", async () => {
    saveConnector(PROXIED_NAS_CONNECTOR)
    const readFailure = new Error("The NAS did not answer")
    const run = vi.fn().mockRejectedValue(readFailure)
    const { result } = renderSynologyDriveSession(answerSignInThroughServer)

    await expect(result.current("connector", run)).rejects.toBe(readFailure)
    await expect(result.current("connector", run)).rejects.toBe(readFailure)

    expect(run).toHaveBeenCalledTimes(2)
    expect(answerSignInThroughServer).toHaveBeenCalledTimes(1)
  })
})
