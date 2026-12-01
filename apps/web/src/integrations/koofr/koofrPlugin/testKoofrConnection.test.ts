import { afterEach, describe, expect, it, vi } from "vitest"
import { testKoofrConnection } from "./testKoofrConnection"

const connection = {
  url: "",
  username: "reader@example.com",
  password: "koofr-app-password",
}

const servePlaces = (response: () => Response) =>
  vi.spyOn(globalThis, "fetch").mockImplementation(async function serve() {
    return response()
  })

describe("testKoofrConnection", () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("succeeds when Koofr lists the places of the account", async () => {
    const fetchSpy = servePlaces(function servePlacesOfAccount() {
      return Response.json({
        places: [{ id: "place", name: "Koofr", isPrimary: true }],
      })
    })

    await expect(testKoofrConnection(connection)).resolves.toBe(true)
    expect(String(fetchSpy.mock.lastCall?.[0])).toBe(
      "https://app.koofr.net/api/v2.1/places",
    )
  })

  it("fails when Koofr refuses the app password", async () => {
    servePlaces(function refuseAppPassword() {
      return new Response(null, { status: 401 })
    })

    await expect(testKoofrConnection(connection)).resolves.toBe(false)
  })
})
