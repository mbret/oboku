import { i18n } from "@lingui/core"
import { beforeAll, describe, expect, it } from "vitest"
import { ObokuErrorCode } from "@oboku/shared"
import { activateLocale } from "../i18n/activateLocale"
import { HttpClientError } from "../http/httpClient.shared"
import { errorToMessage } from "./ErrorMessage"

const createApiError = (status: number, data: unknown) =>
  new HttpClientError(
    {
      response: new Response(),
      data,
      status,
      statusText: "",
      headers: {},
      config: { input: "https://api.example.com/koreader-sync-connection" },
    },
    undefined,
  )

describe("errorToMessage", () => {
  beforeAll(function activateEnglish() {
    return activateLocale("en")
  })

  it.each([
    {
      code: ObokuErrorCode.ERROR_DATASOURCE_UNKNOWN,
      message:
        "Google Drive did not answer oboku's server, or answered with an error. Try again later.",
    },
    {
      code: ObokuErrorCode.ERROR_DATASOURCE_UNAUTHORIZED,
      message:
        "We could not connect to Google Drive. If the problem persists, try to reload the app.",
    },
    {
      code: ObokuErrorCode.ERROR_DATASOURCE_RATE_LIMIT_EXCEEDED,
      message: "Google Drive seems to have exceeded its allowed access limit.",
    },
    {
      code: ObokuErrorCode.ERROR_DATASOURCE_TIMEOUT,
      message: "Google Drive took too long to answer oboku's server.",
    },
  ])(
    "names the source of $code, which the source caused",
    ({ code, message }) => {
      expect(errorToMessage(code, { i18n, sourceName: "Google Drive" })).toBe(
        message,
      )
    },
  )

  it("keeps the message of an internal error when the source is known", () => {
    expect(
      errorToMessage(ObokuErrorCode.ERROR_LIBRARY_SYNC_INTERNAL, {
        i18n,
        sourceName: "Google Drive",
      }),
    ).toBe(
      "oboku's server could not finish the sync. The source did not cause the problem. Try again later.",
    )
  })

  it("shows the message of the code an API error carries", () => {
    const error = createApiError(400, {
      errors: [
        { code: ObokuErrorCode.ERROR_KOREADER_SYNC_SERVER_UNAUTHORIZED },
      ],
    })

    expect(errorToMessage(error, { i18n })).toBe(
      "The sync server did not accept this username and password.",
    )
  })

  it("keeps the sign-in messages of their codes", () => {
    const error = createApiError(400, {
      errors: [{ code: ObokuErrorCode.ERROR_SIGNIN_NO_EMAIL }],
    })

    expect(errorToMessage(error, { i18n })).toBe(
      "Please make your email address accessible with this provider",
    )
  })

  it("explains a download refused by the monthly download quota", () => {
    const error = createApiError(429, {
      errors: [{ code: ObokuErrorCode.ERROR_PROXIED_DOWNLOAD_QUOTA_REACHED }],
    })

    expect(errorToMessage(error, { i18n })).toBe(
      "This download would pass your monthly download quota, or the quota of all users. Downloads through oboku's server start again next month. Profile > Quotas shows your usage.",
    )
  })

  it("tells where to save the Kindle address a send needs", () => {
    const error = createApiError(400, {
      errors: [{ code: ObokuErrorCode.ERROR_SEND_TO_KINDLE_ADDRESS_INVALID }],
    })

    expect(errorToMessage(error, { i18n })).toBe(
      "Save your Send to Kindle address first, in Integrations > Send to Kindle. It ends with @kindle.com.",
    )
  })

  it("says the connector's server refused the connector's password", () => {
    const error = createApiError(502, {
      errors: [
        { code: ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SIGN_IN_REFUSED },
      ],
    })

    expect(errorToMessage(error, { i18n })).toBe(
      "The connector's server refused this username and password, or denied them access. Check the connector.",
    )
  })

  it("says the server failed when an error carries a code oboku does not define", () => {
    const error = createApiError(400, { errors: [{ code: "not-a-code" }] })

    expect(errorToMessage(error, { i18n })).toBe(
      "Something went wrong. The server answered with status 400.",
    )
  })

  it("says the server failed when an error carries no code", () => {
    const error = createApiError(500, {
      statusCode: 500,
      message: "Internal server error",
    })

    expect(errorToMessage(error, { i18n })).toBe(
      "Something went wrong. The server answered with status 500.",
    )
  })

  it("says the server could not send the email of a sign-up or a magic link", () => {
    const error = createApiError(500, {
      errors: [{ code: ObokuErrorCode.ERROR_AUTH_EMAIL_NOT_SENT }],
    })

    expect(errorToMessage(error, { i18n })).toBe(
      "oboku's server could not send the email. Try again later.",
    )
  })
})
