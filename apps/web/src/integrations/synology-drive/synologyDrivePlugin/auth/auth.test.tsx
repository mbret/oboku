import type { SynologyDriveConnectorDocType } from "@oboku/shared"
import { cleanup, renderHook } from "@testing-library/react"
import type { ReactNode } from "react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { HttpApiClientWeb, HttpClientApiContext } from "../../../../http"

const mocks = vi.hoisted(function createConnectorMocks() {
  return { extractConnectorData: vi.fn() }
})

vi.mock(
  "../../../../connectors/useExtractConnectorData",
  function mockExtractConnectorData() {
    return {
      useExtractConnectorData: function useExtractConnectorData() {
        return { mutateAsync: mocks.extractConnectorData }
      },
    }
  },
)

import {
  NAS_SID,
  NAS_URL,
  readProxiedUrls,
  stubNasAndApi,
} from "../nas.fixture"
import {
  clearSynologyDriveSession,
  useRequestSynologyDriveSession,
} from "./auth"

const nasConnectorData: SynologyDriveConnectorDocType & { password: string } = {
  id: "nas",
  type: "synology-drive",
  url: NAS_URL,
  username: "reader",
  passwordAsSecretId: "nas-secret",
  password: "dsm-password",
}

const renderRequestSession = () =>
  renderHook(() => useRequestSynologyDriveSession(), {
    wrapper: function HttpClientApiWrapper({
      children,
    }: {
      children: ReactNode
    }) {
      return (
        <HttpClientApiContext.Provider value={new HttpApiClientWeb()}>
          {children}
        </HttpClientApiContext.Provider>
      )
    },
  })

describe("useRequestSynologyDriveSession", () => {
  afterEach(function clearSessionAndStubs() {
    cleanup()
    clearSynologyDriveSession()
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  it("keeps the session of a connector that did not change", async () => {
    mocks.extractConnectorData.mockResolvedValue({ data: nasConnectorData })
    const { api, nas } = stubNasAndApi()
    const { result } = renderRequestSession()

    const first = await result.current({ connectorId: nasConnectorData.id })
    const second = await result.current({ connectorId: nasConnectorData.id })

    expect(second).toBe(first)
    expect(nas).toHaveBeenCalledOnce()
    expect(api).not.toHaveBeenCalled()
  })

  it("signs in again through oboku's server once the connector uses it as a proxy", async () => {
    mocks.extractConnectorData.mockResolvedValueOnce({
      data: nasConnectorData,
    })
    mocks.extractConnectorData.mockResolvedValueOnce({
      data: { ...nasConnectorData, proxyThroughServer: true },
    })
    const { api, nas } = stubNasAndApi()
    const { result } = renderRequestSession()

    await result.current({ connectorId: nasConnectorData.id })
    const proxiedSession = await result.current({
      connectorId: nasConnectorData.id,
    })

    expect(proxiedSession).toMatchObject({
      connectorId: nasConnectorData.id,
      proxyThroughServer: true,
      sid: NAS_SID,
    })
    expect(nas).toHaveBeenCalledOnce()
    const [proxiedUrl] = await readProxiedUrls(api)
    expect(proxiedUrl?.pathname).toBe("/webapi/auth.cgi")
  })
})
