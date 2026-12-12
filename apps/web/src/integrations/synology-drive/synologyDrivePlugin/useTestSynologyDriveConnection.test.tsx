import { ObokuErrorCode } from "@oboku/shared"
import { cleanup, renderHook } from "@testing-library/react"
import type { ReactNode } from "react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { HttpApiClientWeb, HttpClientApiContext } from "../../../http"
import {
  NAS_URL,
  readLastProxyRequest,
  readProxiedUrls,
  stubNasAndApi,
} from "./nas.fixture"
import { useTestSynologyDriveConnection } from "./useTestSynologyDriveConnection"

const NAS_CONNECTION = {
  url: NAS_URL,
  username: "reader",
  password: "dsm-password",
  allowSelfSigned: true,
}

const renderTestSynologyDriveConnection = () => {
  const httpClientApi = new HttpApiClientWeb()

  return renderHook(useTestSynologyDriveConnection, {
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

describe("useTestSynologyDriveConnection", () => {
  afterEach(function cleanUpHookAndStubs() {
    cleanup()
    vi.unstubAllGlobals()
  })

  it("signs in through oboku's server for a connector that uses it as a proxy", async () => {
    const { api, nas } = stubNasAndApi()
    const { result } = renderTestSynologyDriveConnection()

    const isConnected = await result.current({
      ...NAS_CONNECTION,
      proxyThroughServer: true,
    })

    expect(isConnected).toBe(true)
    const [proxiedUrl] = await readProxiedUrls(api)
    expect(proxiedUrl?.pathname).toBe("/webapi/auth.cgi")
    expect(proxiedUrl?.searchParams.get("account")).toBe(
      NAS_CONNECTION.username,
    )
    expect(await readLastProxyRequest(api)).toMatchObject({
      allowSelfSigned: true,
    })
    expect(nas).not.toHaveBeenCalled()
  })

  it("fails the test when oboku's server cannot reach the NAS", async () => {
    stubNasAndApi({
      answerNasThroughServer: function answerUnreachable() {
        return Response.json(
          {
            errors: [
              {
                code: ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SERVER_UNREACHABLE,
              },
            ],
          },
          { status: 502 },
        )
      },
    })
    const { result } = renderTestSynologyDriveConnection()

    const isConnected = await result.current({
      ...NAS_CONNECTION,
      proxyThroughServer: true,
    })

    expect(isConnected).toBe(false)
  })

  it("signs in to the NAS from the browser without the proxy setting", async () => {
    const { api, nas } = stubNasAndApi()
    const { result } = renderTestSynologyDriveConnection()

    const isConnected = await result.current(NAS_CONNECTION)

    expect(isConnected).toBe(true)
    const nasRequestUrl = nas.mock.lastCall?.[0]
    expect(nasRequestUrl).toBeInstanceOf(URL)
    if (!(nasRequestUrl instanceof URL)) return
    expect(nasRequestUrl.origin).toBe(NAS_CONNECTION.url)
    expect(nasRequestUrl.pathname).toBe("/webapi/auth.cgi")
    expect(api).not.toHaveBeenCalled()
  })

  it("returns the same test on every render, so the connection test runs once", () => {
    const { result, rerender } = renderTestSynologyDriveConnection()
    const firstTest = result.current

    rerender()

    expect(result.current).toBe(firstTest)
  })
})
