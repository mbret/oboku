import { describe, expect, it } from "vitest"
import type { ShelfFolders } from "../db/docTypes"
import {
  getShelfFolders,
  toLibrarySyncItemRoles,
} from "./toLibrarySyncItemRoles"

type Node = {
  name: string
  type: "file" | "folder"
  directives?: string[]
  children?: Node[]
}

const toRolesByName = (
  topLevelItems: Node[],
  shelfFolders: ShelfFolders = "top-folders",
) =>
  Object.fromEntries(
    Array.from(
      toLibrarySyncItemRoles(
        topLevelItems,
        function toTreeItem(node) {
          return {
            name: node.name,
            type: node.type,
            directives: node.directives,
            children: node.children ?? [],
          }
        },
        { shelfFolders },
      ),
      ([node, role]) => [node.name, role],
    ),
  )

const folder = (
  name: string,
  children: Node[] = [],
  rest: Partial<Node> = {},
): Node => ({ name, type: "folder", children, ...rest })

const file = (name: string): Node => ({ name, type: "file" })

describe("toLibrarySyncItemRoles", () => {
  it("makes the top-level folders shelves, the folders inside them plain folders and the files books", () => {
    expect(
      toRolesByName([
        folder("Dune", [folder("Volume 1", [file("Dune 1.epub")])]),
        file("Emma.epub"),
      ]),
    ).toEqual({
      Dune: "shelf",
      "Volume 1": "folder",
      "Dune 1.epub": "book",
      "Emma.epub": "book",
    })
  })

  it("makes shelves of the folders inside a top-level folder with the not-shelf directive", () => {
    expect(
      toRolesByName([
        folder("Books [oboku~not-shelf]", [folder("Dune"), folder("Emma")]),
      ]),
    ).toEqual({
      "Books [oboku~not-shelf]": "folder",
      Dune: "shelf",
      Emma: "shelf",
    })
  })

  it("reads the legacy no_collection directive as not-shelf", () => {
    expect(
      toRolesByName([
        folder("Books [oboku~no_collection]", [folder("Dune")]),
        folder("Koofr", [folder("Emma")], { directives: ["no_collection"] }),
      ]),
    ).toEqual({
      "Books [oboku~no_collection]": "folder",
      Dune: "shelf",
      Koofr: "folder",
      Emma: "shelf",
    })
  })

  it("skips an item named with ignore and everything under it", () => {
    expect(
      toRolesByName([
        folder("Books", [
          folder("Drafts [oboku~ignore]", [file("Draft.epub")]),
          file("Old [oboku~ignore].epub"),
        ]),
      ]),
    ).toEqual({
      Books: "shelf",
      "Drafts [oboku~ignore]": "ignored",
      "Old [oboku~ignore].epub": "ignored",
    })
  })

  it("reads the directives that the library sync stores for an item", () => {
    expect(
      toRolesByName([
        folder(
          "Koofr",
          [
            folder("My Books", [folder("Dune"), folder("Emma")], {
              directives: ["not-shelf"],
            }),
          ],
          { directives: ["not-shelf"] },
        ),
      ]),
    ).toEqual({
      Koofr: "folder",
      "My Books": "folder",
      Dune: "shelf",
      Emma: "shelf",
    })
  })

  it("makes a shelf of a folder with the shelf directive under another shelf", () => {
    expect(
      toRolesByName([
        folder("Dune", [
          folder("Volume 1 [oboku~shelf]", [folder("Extras")]),
          folder("Volume 2", [], { directives: ["shelf"] }),
          folder("Volume 3"),
        ]),
      ]),
    ).toEqual({
      Dune: "shelf",
      "Volume 1 [oboku~shelf]": "shelf",
      Extras: "folder",
      "Volume 2": "shelf",
      "Volume 3": "folder",
    })
  })

  it("keeps a folder with both the shelf and the not-shelf directives from being a shelf", () => {
    expect(
      toRolesByName([
        folder("Dune [oboku~shelf]", [], { directives: ["not-shelf"] }),
      ]),
    ).toEqual({ "Dune [oboku~shelf]": "folder" })
  })

  it("makes a shelf of every folder that has no not-shelf directive, with every folder", () => {
    expect(
      toRolesByName(
        [
          folder("Dune", [
            folder("Volume 1", [folder("Extras")]),
            folder("Old", [folder("Drafts")], { directives: ["not-shelf"] }),
          ]),
        ],
        "every-folder",
      ),
    ).toEqual({
      Dune: "shelf",
      "Volume 1": "shelf",
      Extras: "shelf",
      Old: "folder",
      Drafts: "shelf",
    })
  })
})

describe("getShelfFolders", () => {
  it("makes shelves of the top folders only for a library sync that stores no choice", () => {
    expect(getShelfFolders({})).toBe("top-folders")
    expect(getShelfFolders({ shelfFolders: null })).toBe("top-folders")
    expect(getShelfFolders({ shelfFolders: "every-folder" })).toBe(
      "every-folder",
    )
  })
})
