import { ObokuErrorCode } from "@oboku/shared"
import { afterEach, describe, expect, it, vi } from "vitest"
import { HttpApiClientWeb } from "../../../http"
import {
  createGetFromNas,
  SynologyDriveAuthenticationError,
  signInSynologyDrive,
} from "./client"
import {
  answerAsNas,
  NAS_URL,
  readProxiedUrls,
  stubNasAndApi,
} from "./nas.fixture"

const signInThroughServer = (baseUrl: string) =>
  signInSynologyDrive(
    { baseUrl, username: "reader", password: "dsm-password" },
    createGetFromNas({
      httpClientApi: new HttpApiClientWeb(),
      proxyThroughServer: true,
    }),
  )

describe("signInSynologyDrive through oboku's server", () => {
  afterEach(function restoreFetch() {
    vi.unstubAllGlobals()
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

    await signInThroughServer(`${NAS_URL}/drive`)

    const proxiedPaths = (await readProxiedUrls(api)).map((url) => url.pathname)
    expect(proxiedPaths).toEqual(["/drive/webapi/auth.cgi", "/webapi/auth.cgi"])
  })

  it("reports a NAS that refuses the sign-in as it does from the browser", async () => {
    stubNasAndApi({
      answerNasThroughServer: function refuseSignIn() {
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

    await expect(signInThroughServer(NAS_URL)).rejects.toBeInstanceOf(
      SynologyDriveAuthenticationError,
    )
  })
})
