import { describe, expect, it, vi } from "vitest"
import {
  listEverythingOrPickedItems,
  type SyncEntry,
} from "./listSynchronizeAbleTree.js"

type SourceItem = { path: string; isFolder: boolean }

const MODIFIED_AT = "2026-01-01T00:00:00.000Z"

const file = (path: string): SourceItem => ({ path, isFolder: false })
const folder = (path: string): SourceItem => ({ path, isFolder: true })

/** The items of each folder of the source, by the path of the folder. */
const SOURCE_FOLDERS: Record<string, ReadonlyArray<SourceItem>> = {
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

const listFromSource = ({
  picks,
  listFolder = async (path: string) => SOURCE_FOLDERS[path] ?? [],
}: {
  picks: string[]
  listFolder?: (path: string) => Promise<ReadonlyArray<SourceItem>>
}) =>
  listEverythingOrPickedItems({
    everything: false,
    picks,
    concurrency: 2,
    listRoots: async () => ({ items: [] }),
    readPick: async (path) =>
      path in SOURCE_FOLDERS ? folder(path) : file(path),
    toPickPath: (item) => item.path,
    toSyncEntry: function toEntry(
      item,
    ): SyncEntry<"synology-drive", SourceItem> {
      const fields = {
        linkData: { connectorId: "source", fileId: item.path },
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

describe("listEverythingOrPickedItems", () => {
  it("keeps the kept items of each folder, and leaves out a folder that keeps none", async () => {
    const { items } = await listFromSource({ picks: ["/books"] })

    expect(items).toEqual([
      {
        type: "folder",
        name: "books",
        modifiedAt: MODIFIED_AT,
        linkData: { connectorId: "source", fileId: "/books" },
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
    const { items } = await listFromSource({
      picks: ["/books/Sci-Fi", "/books", "/books"],
    })

    expect(items).toEqual([expect.objectContaining({ name: "books" })])
  })

  it("lists at most `concurrency` folders at the same time, at any depth", async () => {
    const runningCounts = vi.fn<(count: number) => void>()
    let running = 0

    await listFromSource({
      picks: ["/series"],
      listFolder: async function countRunningListings(path) {
        running += 1
        runningCounts(running)
        await wait(5)
        running -= 1

        return SOURCE_FOLDERS[path] ?? []
      },
    })

    expect(runningCounts).toHaveBeenCalledTimes(7)
    expect(Math.max(...runningCounts.mock.calls.map(([count]) => count))).toBe(
      2,
    )
  })

  it("fails with the error of a folder that the source cannot list", async () => {
    await expect(
      listFromSource({
        picks: ["/books"],
        listFolder: async () => {
          throw new Error("The source could not list the folder")
        },
      }),
    ).rejects.toThrow("The source could not list the folder")
  })
})
