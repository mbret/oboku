import { activateLocale } from "../../../i18n/activateLocale"
import { KoofrApiError } from "@oboku/shared"
import { beforeAll, describe, expect, it } from "vitest"
import { toKoofrUserError } from "./errors"

describe("toKoofrUserError", () => {
  beforeAll(function activateEnglish() {
    return activateLocale("en")
  })

  it("asks to check the connector when Koofr refuses the app password", () => {
    expect(toKoofrUserError(new KoofrApiError(401, ""))).toEqual(
      new Error(
        "Koofr refused the app password. Check the email and app password of the connector.",
      ),
    )
  })

  it("keeps Koofr's own message", () => {
    const error = new KoofrApiError(404, "File not found")

    expect(toKoofrUserError(error)).toBe(error)
  })

  it("explains an answer that carries no message from Koofr", () => {
    expect(toKoofrUserError(new KoofrApiError(502, ""))).toEqual(
      new Error("Koofr could not answer. Try again later."),
    )
  })
})
