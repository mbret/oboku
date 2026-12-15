import { SynologyDriveApiError } from "@oboku/synology"
import { describe, expect, it } from "vitest"
import { SynologyDriveAuthenticationError } from "./client"
import { toSynologyDriveUserError } from "./errors"

describe("toSynologyDriveUserError", () => {
  it.each([
    {
      apiErrorCode: 119,
      message:
        "The Synology NAS refused the session, for example because the NAS restarted. Connect again.",
    },
    {
      apiErrorCode: 1002,
      message: "Synology Drive answered with error code 1002.",
    },
    {
      apiErrorCode: undefined,
      message: "Synology Drive answered with an error.",
    },
  ])("explains the error code $apiErrorCode", ({ apiErrorCode, message }) => {
    expect(
      toSynologyDriveUserError(new SynologyDriveApiError(apiErrorCode)),
    ).toHaveProperty("message", message)
  })

  it("explains a refused session as a session error", () => {
    expect(
      toSynologyDriveUserError(new SynologyDriveAuthenticationError(401)),
    ).toHaveProperty(
      "message",
      "The Synology NAS refused the session, for example because the NAS restarted. Connect again.",
    )
  })

  it("leaves any other error to the app", () => {
    const error = new Error("NAS is down")

    expect(toSynologyDriveUserError(error)).toBe(error)
  })
})
