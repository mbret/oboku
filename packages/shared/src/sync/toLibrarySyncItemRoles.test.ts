import { describe, expect, it } from "vitest"
import { toLibrarySyncItemRoles } from "./toLibrarySyncItemRoles"

type Node = {
  name: string
  type: "file" | "folder"
  children?: Node[]
}

const toRolesByName = (roots: Node[]) =>
  Object.fromEntries(
    Array.from(
      toLibrarySyncItemRoles(roots, function toTreeItem(node) {
        return {
          name: node.name,
          type: node.type,
          children: node.children ?? [],
        }
      }),
      ([node, role]) => [node.name, role],
    ),
  )

const folder = (name: string, children: Node[] = []): Node => ({
  name,
  type: "folder",
  children,
})

const file = (name: string): Node => ({ name, type: "file" })

describe("toLibrarySyncItemRoles", () => {
  it("makes the root folders collections, the folders inside them plain folders and the files books", () => {
    expect(
      toRolesByName([
        folder("Dune", [folder("Volume 1", [file("Dune 1.epub")])]),
        file("Emma.epub"),
      ]),
    ).toEqual({
      Dune: "collection",
      "Volume 1": "folder",
      "Dune 1.epub": "book",
      "Emma.epub": "book",
    })
  })

  it("makes the folders inside a root folder named with no_collection collections", () => {
    expect(
      toRolesByName([
        folder("Books [oboku~no_collection]", [folder("Dune"), folder("Emma")]),
      ]),
    ).toEqual({
      "Books [oboku~no_collection]": "folder",
      Dune: "collection",
      Emma: "collection",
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
      Books: "collection",
      "Drafts [oboku~ignore]": "ignored",
      "Old [oboku~ignore].epub": "ignored",
    })
  })
})
