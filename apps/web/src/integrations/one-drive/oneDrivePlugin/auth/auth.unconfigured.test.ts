import { activateLocale } from "../../../../i18n/activateLocale"
import { beforeAll, expect, it } from "vitest"
import { requestMicrosoftAccessToken } from "./auth"

beforeAll(function activateEnglish() {
  return activateLocale("en")
})

it("rejects token requests until OneDrive is configured", async () => {
  await expect(
    requestMicrosoftAccessToken({
      scopes: ["Files.Read"],
    }),
  ).rejects.toThrow(
    "OneDrive is not configured. Register the application client ID in admin first.",
  )
})
