import { describe, expect, it } from "vitest"
import { toLibrarySyncItemRole } from "./toLibrarySyncItemRole"

describe("toLibrarySyncItemRole", () => {
  it("makes a folder with no collection above it a collection", () => {
    expect(
      toLibrarySyncItemRole({
        name: "Dune",
        type: "folder",
        hasCollectionAsParent: false,
      }),
    ).toBe("collection")
  })

  it("keeps a folder under a collection a plain folder", () => {
    expect(
      toLibrarySyncItemRole({
        name: "Volume 1",
        type: "folder",
        hasCollectionAsParent: true,
      }),
    ).toBe("folder")
  })

  it("keeps a folder named with the no_collection directive a plain folder", () => {
    expect(
      toLibrarySyncItemRole({
        name: "Books [oboku~no_collection]",
        type: "folder",
        hasCollectionAsParent: false,
      }),
    ).toBe("folder")
  })

  it("makes a file a book", () => {
    expect(
      toLibrarySyncItemRole({
        name: "Dune.epub",
        type: "file",
        hasCollectionAsParent: false,
      }),
    ).toBe("book")
  })

  it("ignores a folder or a file named with the ignore directive", () => {
    expect(
      toLibrarySyncItemRole({
        name: "Drafts [oboku~ignore]",
        type: "folder",
        hasCollectionAsParent: false,
      }),
    ).toBe("ignored")
    expect(
      toLibrarySyncItemRole({
        name: "Draft [oboku~ignore].epub",
        type: "file",
        hasCollectionAsParent: true,
      }),
    ).toBe("ignored")
  })
})
