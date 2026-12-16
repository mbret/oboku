import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { setPrivateNetworkRequestsAllowed } from "../../../http/userAddressAgents.js"
import { answerJson, startNas } from "../common/synologyRoutes.fixture.js"
import { signInSynologyFileStation } from "./client.js"

describe("signInSynologyFileStation", () => {
  beforeEach(() => {
    setPrivateNetworkRequestsAllowed(true)
  })

  afterEach(() => {
    setPrivateNetworkRequestsAllowed(false)
  })

  it("opens a FileStation session on the NAS", async () => {
    const nas = await startNas(function answerSignIn(_params, response) {
      answerJson(response, { success: true, data: { sid: "dsm-session-id" } })
    })

    const session = await signInSynologyFileStation({
      baseUrl: nas.url,
      username: "reader",
      password: "dsm-password",
    })

    expect(session.sid).toBe("dsm-session-id")
    expect(nas.receiveRequest).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        api: "SYNO.API.Auth",
        method: "login",
        session: "FileStation",
      }),
      expect.anything(),
    )
  })
})
