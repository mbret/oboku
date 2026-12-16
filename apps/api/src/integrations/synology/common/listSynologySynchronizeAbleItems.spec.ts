import { describe, expect, it, vi } from "vitest"
import {
  listSynologySynchronizeAbleItems,
  type SynologySyncEntry,
} from "./listSynologySynchronizeAbleItems.js"

type NasItem = { path: string; isFolder: boolean }

const MODIFIED_AT = "2026-01-01T00:00:00.000Z"

const file = (path: string): NasItem => ({ path, isFolder: false })
const folder = (path: string): NasItem => ({ path, isFolder: true })

/** The items of each folder of the NAS, by the path of the folder. */
const NAS_FOLDERS: Record<string, ReadonlyArray<NasItem>> = {
  "/books": [
    file("/books/Dune.epub"),
    file("/books/notes.docx"),
    folder("/books/Empty"),
    folder("/books/Sci-Fi"),
  ],
  "/books/Empty": [],
  "/books/Sci-Fi": [file("/books/Sci-Fi/Foundation.epub")],
  "/series": [folder("/series/Dune"), folder("/series/Foundation")],
  "/series/Dune": [folder("/series/Dune/1"), folder("/series/Dune/2")],
  "/series/Dune/1": [file("/series/Dune/1/Dune.epub")],
  "/series/Dune/2": [file("/series/Dune/2/Dune Messiah.epub")],
  "/series/Foundation": [
    folder("/series/Foundation/1"),
    folder("/series/Foundation/2"),
  ],
  "/series/Foundation/1": [file("/series/Foundation/1/Foundation.epub")],
  "/series/Foundation/2": [
    file("/series/Foundation/2/Foundation and Empire.epub"),
  ],
}

const wait = (delay: number) =>
  new Promise(function resolveAfterDelay(resolve) {
    setTimeout(resolve, delay)
  })

const listFromNas = ({
  picks,
  listFolder = async (path: string) => NAS_FOLDERS[path] ?? [],
}: {
  picks: string[]
  listFolder?: (path: string) => Promise<ReadonlyArray<NasItem>>
}) =>
  listSynologySynchronizeAbleItems({
    picks,
    readPick: async (path) => (path in NAS_FOLDERS ? folder(path) : file(path)),
    toPickPath: (item) => item.path,
    toSyncEntry: function toEntry(
      item,
    ): SynologySyncEntry<"synology-drive", NasItem> {
      const fields = {
        linkData: { connectorId: "nas", fileId: item.path },
        modifiedAt: MODIFIED_AT,
        name: item.path.slice(item.path.lastIndexOf("/") + 1),
      }

      if (!item.isFolder) {
        return item.path.endsWith(".epub")
          ? { ...fields, type: "file" }
          : undefined
      }

      return {
        ...fields,
        type: "folder",
        listChildren: () => listFolder(item.path),
      }
    },
  })

describe("listSynologySynchronizeAbleItems", () => {
  it("keeps the kept items of each folder, and leaves out a folder that keeps none", async () => {
    const items = await listFromNas({ picks: ["/books"] })

    expect(items).toEqual([
      {
        type: "folder",
        name: "books",
        modifiedAt: MODIFIED_AT,
        linkData: { connectorId: "nas", fileId: "/books" },
        items: [
          expect.objectContaining({ type: "file", name: "Dune.epub" }),
          expect.objectContaining({
            type: "folder",
            name: "Sci-Fi",
            items: [expect.objectContaining({ name: "Foundation.epub" })],
          }),
        ],
      },
    ])
  })

  it("reads a pick inside another pick, or picked twice, once", async () => {
    const items = await listFromNas({
      picks: ["/books/Sci-Fi", "/books", "/books"],
    })

    expect(items).toEqual([expect.objectContaining({ name: "books" })])
  })

  it("lists at most two folders at the same time, at any depth", async () => {
    const runningCounts = vi.fn<(count: number) => void>()
    let running = 0

    await listFromNas({
      picks: ["/series"],
      listFolder: async function countRunningListings(path) {
        running += 1
        runningCounts(running)
        await wait(5)
        running -= 1

        return NAS_FOLDERS[path] ?? []
      },
    })

    expect(runningCounts).toHaveBeenCalledTimes(7)
    expect(Math.max(...runningCounts.mock.calls.map(([count]) => count))).toBe(
      2,
    )
  })

  it("fails with the error of a folder that the NAS cannot list", async () => {
    await expect(
      listFromNas({
        picks: ["/books"],
        listFolder: async () => {
          throw new Error("DSM could not read the item")
        },
      }),
    ).rejects.toThrow("DSM could not read the item")
  })
})
