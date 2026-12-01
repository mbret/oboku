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

const serveKoofr = (serveInfo: (path: string) => Response) =>
  vi
    .spyOn(globalThis, "fetch")
    .mockImplementation(async function serveKoofrRequest(input) {
      const url = new URL(input instanceof Request ? input.url : String(input))

      if (url.pathname === "/api/v2.1/places") {
        return Response.json({
          places: [{ id: MOUNT_ID, name: "Koofr", isPrimary: true }],
        })
      }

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
})
