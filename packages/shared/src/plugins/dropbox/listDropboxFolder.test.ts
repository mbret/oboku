import { describe, expect, it, vi } from "vitest"
import { listDropboxFolder } from "./listDropboxFolder"

type Entry =
  | { ".tag": "file"; id: string }
  | { ".tag": "folder"; id: string }
  | { ".tag": "deleted"; name: string }

const BOOKS: Entry = { ".tag": "folder", id: "id:books" }
const DUNE: Entry = { ".tag": "file", id: "id:dune" }
const OLD: Entry = { ".tag": "deleted", name: "Old" }

type Page = { entries: Entry[]; cursor: string; has_more: boolean }

const FIRST_PAGE: Page = { entries: [BOOKS], cursor: "page-2", has_more: true }
const LAST_PAGE: Page = { entries: [OLD, DUNE], cursor: "end", has_more: false }

describe("listDropboxFolder", () => {
  it("lists every page of the folder, without the deleted entries", async () => {
    const filesListFolder = vi.fn(async () => ({ result: FIRST_PAGE }))
    const filesListFolderContinue = vi.fn(async () => ({ result: LAST_PAGE }))

    await expect(
      listDropboxFolder({ filesListFolder, filesListFolderContinue }, ""),
    ).resolves.toEqual([BOOKS, DUNE])
    expect(filesListFolder).toHaveBeenCalledWith({
      path: "",
      include_non_downloadable_files: false,
    })
    expect(filesListFolderContinue).toHaveBeenCalledWith({ cursor: "page-2" })
  })
})
