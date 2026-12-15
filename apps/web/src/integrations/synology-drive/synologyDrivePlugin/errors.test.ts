import { SynologyDriveApiError } from "@oboku/synology"
import { describe, expect, it } from "vitest"
import { SynologyDriveAuthenticationError } from "./client"
import { toSynologyDriveErrorMessage } from "./errors"

describe("toSynologyDriveErrorMessage", () => {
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
      toSynologyDriveErrorMessage(new SynologyDriveApiError(apiErrorCode)),
    ).toBe(message)
  })

  it("explains a refused session as a session error", () => {
    expect(
      toSynologyDriveErrorMessage(new SynologyDriveAuthenticationError(401)),
    ).toBe(
      "The Synology NAS refused the session, for example because the NAS restarted. Connect again.",
    )
  })

  it("explains any other error as the app does", () => {
    expect(toSynologyDriveErrorMessage(new Error("NAS is down"))).toBe(
      "NAS is down",
    )
  })
})
