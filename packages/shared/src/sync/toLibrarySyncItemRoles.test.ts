import { describe, expect, it } from "vitest"
import { toLibrarySyncItemRoles } from "./toLibrarySyncItemRoles"

type Node = {
  name: string
  type: "file" | "folder"
  directives?: string[]
  isAboveRoot?: boolean
  children?: Node[]
}

const toRolesByName = (roots: Node[]) =>
  Object.fromEntries(
    Array.from(
      toLibrarySyncItemRoles(roots, function toTreeItem(node) {
        return {
          name: node.name,
          type: node.type,
          directives: node.directives,
          isAboveRoot: node.isAboveRoot,
          children: node.children ?? [],
        }
      }),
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

  it("makes the folders directly inside a root collections, and neither the root nor the folders above it", () => {
    expect(
      toRolesByName([
        folder("Koofr", [
          folder("Books [oboku~root]", [
            folder("Dune", [folder("Volume 1")]),
            file("Emma.epub"),
          ]),
          folder("Comics"),
        ]),
      ]),
    ).toEqual({
      Koofr: "aboveRoot",
      "Books [oboku~root]": "root",
      Dune: "collection",
      "Volume 1": "folder",
      "Emma.epub": "book",
      Comics: "collection",
    })
  })

  it("reads the directives that the library sync stores for an item", () => {
    expect(
      toRolesByName([
        folder("Koofr", [
          folder("Books", [folder("Dune")], { directives: ["root"] }),
        ]),
      ]),
    ).toEqual({
      Koofr: "aboveRoot",
      Books: "root",
      Dune: "collection",
    })
  })

  it("trusts a folder that is above a root it does not show, and skips a root in an ignored folder", () => {
    expect(
      toRolesByName([
        folder("Koofr", [], { isAboveRoot: true }),
        folder("Drafts [oboku~ignore]", [folder("Old [oboku~root]")]),
      ]),
    ).toEqual({
      Koofr: "aboveRoot",
      "Drafts [oboku~ignore]": "ignored",
    })
  })

  it("makes a root inside a root and the folders between them no collection", () => {
    expect(
      toRolesByName([
        folder(
          "R1",
          [
            folder("C", [
              folder("R2", [folder("D")], { directives: ["root"] }),
            ]),
          ],
          {
            directives: ["root"],
          },
        ),
      ]),
    ).toEqual({
      R1: "root",
      C: "aboveRoot",
      R2: "root",
      D: "collection",
    })
  })
})
