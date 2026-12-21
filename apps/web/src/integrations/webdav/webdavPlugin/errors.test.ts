import { activateLocale } from "../../../i18n/activateLocale"
import { beforeAll, describe, expect, it } from "vitest"
import { toWebdavUserError } from "./errors"

const toWebdavClientError = (status: number) =>
  Object.assign(new Error(`Invalid response: ${status}`), { status })

describe("toWebdavUserError", () => {
  beforeAll(function activateEnglish() {
    return activateLocale("en")
  })

  it("asks to check the connector when the server answers 401", () => {
    expect(toWebdavUserError(toWebdavClientError(401))).toEqual(
      new Error(
        "The server refused the username and password of the connector. Check the connector.",
      ),
    )
  })

  it("names the address and CORS when the browser cannot reach the server", () => {
    expect(toWebdavUserError(new TypeError("Failed to fetch"))).toEqual(
      new Error(
        "The browser could not reach the server. Check the address of the connector. If the server refuses requests from the browser (CORS), use oboku's server as a proxy in the connector.",
      ),
    )
  })

  it.each([403, 500])("keeps the error of an answer %i", (status) => {
    const error = toWebdavClientError(status)

    expect(toWebdavUserError(error)).toBe(error)
  })
})
