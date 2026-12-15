import { describe, expect, it } from "vitest"
import {
  type KoofrPickedTreeNode,
  toKoofrPickedTree,
  toTopMostKoofrLocations,
} from "./pickedTree"

const MOUNT_ID = "4c1b5a3e-0000-4000-8000-000000000001"
const DRIVE_MOUNT_ID = "4c1b5a3e-0000-4000-8000-000000000002"

const places = [
  { id: MOUNT_ID, name: "Koofr", isPrimary: true },
  { id: DRIVE_MOUNT_ID, name: "Google Drive", isPrimary: false },
]

const node = (
  path: string,
  name: string,
  rest: Partial<KoofrPickedTreeNode> = {},
): KoofrPickedTreeNode => ({
  location: { mountId: MOUNT_ID, path },
  name,
  type: "folder",
  isPicked: false,
  children: [],
  ...rest,
})

describe("toKoofrPickedTree", () => {
  it("puts each pick under the folders that lead to it, once, and leaves out a pick inside another", () => {
    expect(
      toKoofrPickedTree(places, {
        everything: false,
        items: [
          { mountId: MOUNT_ID, path: "/Books/Sci-Fi", type: "folder" },
          { mountId: MOUNT_ID, path: "/Books/Sci-Fi/Dune.epub", type: "file" },
          { mountId: MOUNT_ID, path: "/Books/Emma.pdf", type: "file" },
          { mountId: "gone", path: "/Old", type: "folder" },
        ],
      }),
    ).toEqual([
      node("/", "Koofr", {
        children: [
          node("/Books", "Books", {
            children: [
              node("/Books/Sci-Fi", "Sci-Fi", { isPicked: true }),
              node("/Books/Emma.pdf", "Emma.pdf", {
                type: "file",
                isPicked: true,
              }),
            ],
          }),
        ],
      }),
    ])
  })

  it("picks the root of every place for Everything, whatever the picks", () => {
    expect(
      toKoofrPickedTree(places, {
        everything: true,
        items: [{ mountId: MOUNT_ID, path: "/Books", type: "folder" }],
      }),
    ).toEqual([
      node("/", "Koofr", { isPicked: true }),
      {
        ...node("/", "Google Drive", { isPicked: true }),
        location: { mountId: DRIVE_MOUNT_ID, path: "/" },
      },
    ])
  })
})

describe("toTopMostKoofrLocations", () => {
  it("keeps a location under the same path of another place", () => {
    const books = { mountId: MOUNT_ID, path: "/Books" }
    const driveSciFi = { mountId: DRIVE_MOUNT_ID, path: "/Books/Sci-Fi" }

    expect(toTopMostKoofrLocations([books, driveSciFi])).toEqual([
      books,
      driveSciFi,
    ])
  })
})
