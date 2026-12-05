import { type BookDocType, createBookDefaults } from "@oboku/shared"
import { describe, expect, it, vi } from "vitest"
import type { SynchronizeAbleItem } from "../../../plugins/types.js"
import type { StoredCollection } from "../candidates.js"
import { collectionNamed } from "../collections/collectionsDb.fixture.js"
import { SyncReport } from "../SyncReport.js"
import type { Context } from "../types.js"
import { synchronizeBookWithParentCollections } from "./synchronizeBookWithParentCollections.js"

const dune: BookDocType = {
  ...createBookDefaults(),
  _id: "book-dune",
  _rev: "1-a",
  rxdbMeta: { lwt: 0 },
  rx_model: "book",
}

const folder = (name: string): SynchronizeAbleItem => ({
  type: "folder",
  name,
  modifiedAt: "2026-11-01T10:00:00.000Z",
  linkData: { fileId: name },
  items: [],
})

const syncDuneInto = async (
  collectionByFolderName: Record<string, StoredCollection | undefined>,
) => {
  const bookLists = { add: vi.fn() }
  const writeBook = vi.fn(async function writeDune() {
    return { ok: true, id: dune._id, rev: "2-a" }
  })
  // synchronizeBookWithParentCollections reads the plugin, the database and
  // the sync report only.
  const context = {
    plugin: {
      toCollectionIdentity: function toFolderIdentity(
        parent: SynchronizeAbleItem,
      ) {
        return {
          type: "DRIVE",
          data: { fileId: parent.name },
          isUsingSameSourceCredentials: true,
        }
      },
    },
    db: {
      get: async function readDune() {
        return structuredClone(dune)
      },
      insert: writeBook,
    },
    syncReport: new SyncReport("library-sync", "reader@example.com"),
  } as unknown as Context

  await synchronizeBookWithParentCollections(
    dune,
    Object.keys(collectionByFolderName).map(folder),
    context,
    {
      bookLists,
      candidates: {
        findCollections: async function findCollectionOfEachFolder(identities) {
          return identities.flatMap(function toCollectionMatch(identity) {
            const folderName =
              identity?.type === "DRIVE" ? identity.data.fileId : undefined
            const collection =
              folderName === undefined
                ? undefined
                : collectionByFolderName[folderName]

            return collection
              ? [{ collection, isUsingSameSourceCredentials: true }]
              : []
          })
        },
      },
    },
  )

  return { bookLists, writeBook }
}

describe("synchronizeBookWithParentCollections", () => {
  it("joins the book to the parent collections that do not list it", async () => {
    const { bookLists } = await syncDuneInto({
      Dune: collectionNamed("Dune"),
      "Sci-Fi": collectionNamed("Sci-Fi", { books: ["book-dune"] }),
    })

    expect(bookLists.add).toHaveBeenCalledExactlyOnceWith({
      rx_model: "obokucollection",
      listId: "Dune",
      bookId: "book-dune",
    })
  })

  it("joins no collection for a parent that the lookup finds none for", async () => {
    const { bookLists, writeBook } = await syncDuneInto({
      Dune: collectionNamed("Dune"),
      "Sci-Fi": undefined,
    })

    expect(bookLists.add).toHaveBeenCalledExactlyOnceWith({
      rx_model: "obokucollection",
      listId: "Dune",
      bookId: "book-dune",
    })
    expect(writeBook).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ collections: ["Dune"] }),
    )
  })
})
