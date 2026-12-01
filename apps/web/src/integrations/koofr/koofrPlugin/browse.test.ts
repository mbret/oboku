import type { KoofrFile } from "@oboku/shared"
import { describe, expect, it } from "vitest"
import {
  toFileNodes,
  toKoofrLocation,
  toKoofrNodeId,
  toPickedTreeNodes,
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

  it("shows each pick under the folders that lead to it from its place, once, and skips a pick inside another", () => {
    const DRIVE_MOUNT_ID = "4c1b5a3e-0000-4000-8000-000000000002"
    const toId = (path: string) => toKoofrNodeId({ mountId: MOUNT_ID, path })

    expect(
      toPickedTreeNodes(
        [
          { id: MOUNT_ID, name: "Koofr", isPrimary: true },
          { id: DRIVE_MOUNT_ID, name: "Google Drive", isPrimary: false },
        ],
        [
          { mountId: MOUNT_ID, path: "/Books/Sci-Fi", type: "folder" },
          { mountId: MOUNT_ID, path: "/Books/Sci-Fi/Dune.epub", type: "file" },
          { mountId: MOUNT_ID, path: "/Books/Emma.pdf", type: "file" },
        ],
      ),
    ).toEqual([
      {
        id: toId("/"),
        label: "Koofr",
        type: "folder",
        children: [
          {
            id: toId("/Books"),
            label: "Books",
            type: "folder",
            children: [
              {
                id: toId("/Books/Sci-Fi"),
                label: "Sci-Fi",
                type: "folder",
                children: [],
              },
              {
                id: toId("/Books/Emma.pdf"),
                label: "Emma.pdf",
                type: "file",
                children: [],
              },
            ],
          },
        ],
      },
    ])
  })
})
