import type { SourceType, StoredDirectives } from "@oboku/shared"
import { describe, expect, it } from "vitest"
import type { SynchronizeAbleItem } from "../../integrations/plugins/types.js"
import { createStoredDirectivesFinder } from "./storedDirectives.js"

const MOUNT_ID = "4c1b5a3e-0000-4000-8000-000000000001"

const toItem = (
  type: SynchronizeAbleItem["type"],
  linkData: SynchronizeAbleItem["linkData"],
  items?: SynchronizeAbleItem[],
): SynchronizeAbleItem => ({
  type,
  name: "item",
  modifiedAt: "2026-11-01T10:00:00.000Z",
  linkData,
  ...(items ? { items } : {}),
})

const koofrFolder = (filePath: string, items?: SynchronizeAbleItem[]) =>
  toItem("folder", { connectorId: "koofr", mountId: MOUNT_ID, filePath }, items)

const koofrTarget = (filePath: string) => ({
  connectorId: "koofr",
  mountId: MOUNT_ID,
  filePath,
})

const createFinder = (
  sourceType: SourceType,
  directives: ReadonlyArray<StoredDirectives>,
  listing: SynchronizeAbleItem[],
) =>
  createStoredDirectivesFinder(
    { sourceType, librarySync: { directives } },
    listing,
  )

describe("createStoredDirectivesFinder", () => {
  it("finds the directives of a Google Drive file by its file id", () => {
    const file = toItem("file", { fileId: "dune" })
    const findStoredDirectives = createFinder(
      "DRIVE",
      [{ target: { fileId: "dune" }, directives: ["ignore"] }],
      [file],
    )

    expect(findStoredDirectives(file)).toEqual(["ignore"])
  })

  it("finds the directives of an item at any depth, and none for the others", () => {
    const sciFi = koofrFolder("/Books/Sci-Fi")
    const books = koofrFolder("/Books", [sciFi])
    const findStoredDirectives = createFinder(
      "koofr",
      [{ target: koofrTarget("/Books/Sci-Fi"), directives: ["not-shelf"] }],
      [books],
    )

    expect(findStoredDirectives(sciFi)).toEqual(["not-shelf"])
    expect(findStoredDirectives(books)).toBeUndefined()
  })

  it("finds the directives of a Koofr folder whatever the case of its path", () => {
    const books = koofrFolder("/Books")
    const findStoredDirectives = createFinder(
      "koofr",
      [{ target: koofrTarget("/books"), directives: ["no_collection"] }],
      [books],
    )

    expect(findStoredDirectives(books)).toEqual(["no_collection"])
  })

  it("gives the directives of a Koofr path only to its exact item when two names differ by case only", () => {
    const upperCase = koofrFolder("/Books")
    const lowerCase = koofrFolder("/books")
    const findStoredDirectives = createFinder(
      "koofr",
      [{ target: koofrTarget("/Books"), directives: ["no_collection"] }],
      [upperCase, lowerCase],
    )

    expect(findStoredDirectives(upperCase)).toEqual(["no_collection"])
    expect(findStoredDirectives(lowerCase)).toBeUndefined()
  })

  it("matches a WebDAV path in its exact case only", () => {
    const books = toItem("folder", { connectorId: "nas", filePath: "/Books" })
    const findStoredDirectives = createFinder(
      "webdav",
      [
        {
          target: { connectorId: "nas", filePath: "/books" },
          directives: ["ignore"],
        },
      ],
      [books],
    )

    expect(findStoredDirectives(books)).toBeUndefined()
  })

  it("finds no directives for an item of a connector source with no connector", () => {
    const books = toItem("folder", { filePath: "/Books" })
    const findStoredDirectives = createFinder(
      "webdav",
      [{ target: { filePath: "/Books" }, directives: ["ignore"] }],
      [books],
    )

    expect(findStoredDirectives(books)).toBeUndefined()
  })

  it("finds an OPDS folder by its feed and an OPDS book by its entry", () => {
    const book = toItem("file", {
      connectorId: "kavita",
      entryId: "urn:dune",
      title: "Dune",
      acquisition: { href: "https://kavita.local/dune.epub", type: "epub" },
    })
    const series = toItem(
      "folder",
      {
        connectorId: "kavita",
        feedUrl: "https://kavita.local/series/1",
        title: "Dune",
      },
      [book],
    )
    const findStoredDirectives = createFinder(
      "opds",
      [
        {
          target: {
            connectorId: "kavita",
            feedUrl: "https://kavita.local/series/1",
          },
          directives: ["not-shelf"],
        },
        {
          target: { connectorId: "kavita", entryId: "urn:dune" },
          directives: ["ignore"],
        },
      ],
      [series],
    )

    expect(findStoredDirectives(series)).toEqual(["not-shelf"])
    expect(findStoredDirectives(book)).toEqual(["ignore"])
  })
})
