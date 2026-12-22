import { activateLocale } from "../../../i18n/activateLocale"
import { SynologyApiError } from "@oboku/synology"
import { beforeAll, describe, expect, it } from "vitest"
import { SynologyAuthenticationError } from "./client"
import { toSynologyUserError } from "./errors"

describe("toSynologyUserError", () => {
  beforeAll(function activateEnglish() {
    return activateLocale("en")
  })

  it.each([
    {
      apiErrorCode: 119,
      message:
        "The Synology NAS refused the session, for example because the NAS restarted. Connect again.",
    },
    {
      apiErrorCode: 1002,
      message: "The Synology NAS answered with error code 1002.",
    },
    {
      apiErrorCode: undefined,
      message: "The Synology NAS answered with an error.",
    },
  ])("explains the error code $apiErrorCode", ({ apiErrorCode, message }) => {
    expect(
      toSynologyUserError(new SynologyApiError(apiErrorCode)),
    ).toHaveProperty("message", message)
  })

  it("explains a refused session as a session error", () => {
    expect(
      toSynologyUserError(new SynologyAuthenticationError(401)),
    ).toHaveProperty(
      "message",
      "The Synology NAS refused the session, for example because the NAS restarted. Connect again.",
    )
  })

  it("leaves any other error to the app", () => {
    const error = new Error("NAS is down")

    expect(toSynologyUserError(error)).toBe(error)
  })
})
