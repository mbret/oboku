import type { KoofrFile } from "@oboku/shared"
import { describe, expect, it } from "vitest"
import {
  isKoofrDirectiveInEffect,
  toFileNodes,
  toKoofrAncestorIds,
  toKoofrLocation,
  toKoofrNodeId,
  toPlaceNodes,
} from "./browse"

const MOUNT_ID = "4c1b5a3e-0000-4000-8000-000000000001"

const toFile = (
  name: string,
  type: KoofrFile["type"],
  contentType = "",
): KoofrFile => ({ name, type, modified: 0, size: 0, contentType })

describe("Koofr browsing", () => {
  it("finds the place and the path back from a node id, whatever the path holds", () => {
    const location = { mountId: MOUNT_ID, path: "/Books/Vol: 1/Dune.epub" }

    expect(toKoofrLocation(toKoofrNodeId(location))).toEqual(location)
  })

  it("shows each place as a folder at its root", () => {
    expect(
      toPlaceNodes([{ id: MOUNT_ID, name: "Koofr", isPrimary: true }]),
    ).toEqual([
      {
        id: toKoofrNodeId({ mountId: MOUNT_ID, path: "/" }),
        label: "Koofr",
        type: "folder",
        children: [],
      },
    ])
  })

  it("lists the subfolders first, then the supported books, under the folder's path", () => {
    const nodes = toFileNodes({ mountId: MOUNT_ID, path: "/Books" }, [
      toFile("Emma.pdf", "file", "application/pdf"),
      toFile("cover.jpg", "file", "image/jpeg"),
      toFile("Series", "dir"),
      toFile("Dune.epub", "file", "application/epub+zip"),
    ])

    expect(
      nodes.map(({ id, label, type }) => ({
        location: toKoofrLocation(id),
        label,
        type,
      })),
    ).toEqual([
      {
        location: { mountId: MOUNT_ID, path: "/Books/Series" },
        label: "Series",
        type: "folder",
      },
      {
        location: { mountId: MOUNT_ID, path: "/Books/Dune.epub" },
        label: "Dune.epub",
        type: "file",
      },
      {
        location: { mountId: MOUNT_ID, path: "/Books/Emma.pdf" },
        label: "Emma.pdf",
        type: "file",
      },
    ])
  })

  it("puts the files of a place's root right under its root", () => {
    const [node] = toFileNodes({ mountId: MOUNT_ID, path: "/" }, [
      toFile("Dune.epub", "file", "application/epub+zip"),
    ])

    expect(toKoofrLocation(node?.id ?? "").path).toBe("/Dune.epub")
  })

  it("lists the folders above a node, from the root of its place", () => {
    expect(
      toKoofrAncestorIds(
        toKoofrNodeId({ mountId: MOUNT_ID, path: "/Books/Sci-Fi" }),
      ),
    ).toEqual([
      toKoofrNodeId({ mountId: MOUNT_ID, path: "/" }),
      toKoofrNodeId({ mountId: MOUNT_ID, path: "/Books" }),
    ])
    expect(
      toKoofrAncestorIds(toKoofrNodeId({ mountId: MOUNT_ID, path: "/" })),
    ).toEqual([])
  })

  it("puts out of effect the directives of an item at or under an ignored item", () => {
    const stored = (path: string) => ({
      mountId: MOUNT_ID,
      path,
      directives: ["root"],
    })

    expect(isKoofrDirectiveInEffect(stored("/Books/Sci-Fi"))).toBe(true)
    expect(
      isKoofrDirectiveInEffect(stored("/Drafts [oboku~ignore]/Sci-Fi")),
    ).toBe(false)
    expect(isKoofrDirectiveInEffect(stored("/Old [oboku~ignore]"))).toBe(false)
  })
})
