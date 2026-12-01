import { afterEach, describe, expect, it, vi } from "vitest"
import { testKoofrConnection } from "./testKoofrConnection"

const MOUNT_ID = "4c1b5a3e-0000-4000-8000-000000000001"

const connection = {
  url: "",
  username: "reader@example.com",
  password: "koofr-app-password",
}

const toFile = (name: string, type: "file" | "dir") => ({
  name,
  type,
  modified: 0,
  size: 0,
  contentType: "",
  tags: {},
})

const PRIMARY_PLACE = { id: MOUNT_ID, name: "Koofr", isPrimary: true }

const serveKoofr = (
  serveInfo: (path: string) => Response,
  places: ReadonlyArray<typeof PRIMARY_PLACE> = [PRIMARY_PLACE],
) =>
  vi
    .spyOn(globalThis, "fetch")
    .mockImplementation(async function serveKoofrRequest(input) {
      const url = new URL(input instanceof Request ? input.url : String(input))

      if (url.pathname === "/api/v2.1/places") return Response.json({ places })

      return serveInfo(url.searchParams.get("path") ?? "")
    })

describe("testKoofrConnection", () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("finds the directory in the primary place", async () => {
    const fetchSpy = serveKoofr(function serveBooksFolder(path) {
      return Response.json(toFile(path.slice(1), "dir"))
    })

    await expect(
      testKoofrConnection({ ...connection, directory: "Books/" }),
    ).resolves.toBe(true)
    expect(String(fetchSpy.mock.lastCall?.[0])).toBe(
      `https://app.koofr.net/api/v2.1/mounts/${MOUNT_ID}/files/info?path=%2FBooks`,
    )
  })

  it("fails for a directory that Koofr does not find", async () => {
    serveKoofr(function serveNotFound() {
      return Response.json(
        { error: { code: "NotFound", message: "File not found" } },
        { status: 404 },
      )
    })

    await expect(
      testKoofrConnection({ ...connection, directory: "Bokos" }),
    ).resolves.toBe(false)
  })

  it("fails for a directory that is a file", async () => {
    serveKoofr(function serveFile() {
      return Response.json(toFile("Dune.epub", "file"))
    })

    await expect(
      testKoofrConnection({ ...connection, directory: "Dune.epub" }),
    ).resolves.toBe(false)
  })

  it("checks the root of the primary place when no directory is given", async () => {
    const fetchSpy = serveKoofr(function serveRoot() {
      return Response.json(toFile("", "dir"))
    })

    await expect(testKoofrConnection(connection)).resolves.toBe(true)
    expect(String(fetchSpy.mock.lastCall?.[0])).toBe(
      `https://app.koofr.net/api/v2.1/mounts/${MOUNT_ID}/files/info?path=%2F`,
    )
  })

  it("fails for an account without a primary place", async () => {
    const fetchSpy = serveKoofr(
      function serveRoot() {
        return Response.json(toFile("", "dir"))
      },
      [{ ...PRIMARY_PLACE, isPrimary: false }],
    )

    await expect(testKoofrConnection(connection)).resolves.toBe(false)
    expect(fetchSpy).toHaveBeenCalledTimes(1)
  })
})
