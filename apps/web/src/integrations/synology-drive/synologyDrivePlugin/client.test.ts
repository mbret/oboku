import { ObokuErrorCode } from "@oboku/shared"
import { afterEach, describe, expect, it, vi } from "vitest"
import { HttpApiClientWeb } from "../../../http"
import {
  browseSynologyDrive,
  getSynologyDriveBrowseItem,
  SynologyDriveAuthenticationError,
  type SynologyDriveSession,
} from "./client"
import {
  answerAsNas,
  NAS_SID,
  NAS_URL,
  readLastProxyRequest,
  readProxiedUrls,
  stubNasAndApi,
} from "./nas.fixture"

const proxiedSession: SynologyDriveSession = {
  auth: { baseUrl: NAS_URL, username: "reader" },
  sid: NAS_SID,
  allowSelfSigned: true,
  proxyThroughServer: true,
}

describe("with a connector that uses oboku's server as a proxy", () => {
  afterEach(function restoreFetch() {
    vi.unstubAllGlobals()
  })

  it("has oboku's server send the request the browser would send to the NAS", async () => {
    const { api, nas } = stubNasAndApi()

    const item = await getSynologyDriveBrowseItem({
      fileId: "42",
      httpClientApi: new HttpApiClientWeb(),
      session: proxiedSession,
    })

    expect(item.name).toBe("Dune.epub")
    const [proxiedUrl] = await readProxiedUrls(api)
    expect(proxiedUrl?.origin).toBe(NAS_URL)
    expect(proxiedUrl?.pathname).toBe("/webapi/entry.cgi")
    expect(proxiedUrl?.searchParams.get("method")).toBe("get")
    expect(proxiedUrl?.searchParams.get("_sid")).toBe(NAS_SID)
    expect(await readLastProxyRequest(api)).toMatchObject({
      allowSelfSigned: true,
    })
    expect(nas).not.toHaveBeenCalled()
  })

  it("tries the NAS's root address when oboku's server answers 404 for the address under the connector's path", async () => {
    const { api } = stubNasAndApi({
      answerNasThroughServer: function answerAtRootOnly(url) {
        const isUnderConnectorPath = url.pathname.startsWith("/drive/")

        return isUnderConnectorPath
          ? Response.json(
              { errors: [{ code: ObokuErrorCode.ERROR_RESOURCE_NOT_FOUND }] },
              { status: 404 },
            )
          : answerAsNas(url)
      },
    })

    const { items } = await browseSynologyDrive({
      httpClientApi: new HttpApiClientWeb(),
      nodeId: "folder:7",
      session: {
        ...proxiedSession,
        auth: { ...proxiedSession.auth, baseUrl: `${NAS_URL}/drive` },
      },
    })

    expect(items).toEqual([])
    const proxiedPaths = (await readProxiedUrls(api)).map((url) => url.pathname)
    expect(proxiedPaths).toEqual([
      "/drive/webapi/entry.cgi",
      "/webapi/entry.cgi",
    ])
  })

  it("reports a NAS that refuses the session through oboku's server as it does without the setting", async () => {
    stubNasAndApi({
      answerNasThroughServer: function refuseSession() {
        return Response.json(
          {
            errors: [
              {
                code: ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SIGN_IN_REFUSED,
              },
            ],
          },
          { status: 400 },
        )
      },
    })

    await expect(
      browseSynologyDrive({
        httpClientApi: new HttpApiClientWeb(),
        nodeId: "folder:7",
        session: proxiedSession,
      }),
    ).rejects.toBeInstanceOf(SynologyDriveAuthenticationError)
  })

  it("sends the request to the NAS from the browser without the setting", async () => {
    const { api, nas } = stubNasAndApi()

    const { items } = await browseSynologyDrive({
      httpClientApi: new HttpApiClientWeb(),
      nodeId: "folder:7",
      session: { ...proxiedSession, proxyThroughServer: false },
    })

    expect(items).toEqual([])
    expect(nas).toHaveBeenCalledOnce()
    expect(api).not.toHaveBeenCalled()
  })
})
