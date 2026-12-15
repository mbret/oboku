import { describe, expect, it } from "vitest"
import {
  buildSynologyDriveListFolderParams,
  browseSynologyDriveItems,
  buildSynologyDriveLoginParams,
  isSynologyDriveBrowseNodeId,
  isSynologyDriveRootNodeId,
  listAllSynologyDriveFolderItems,
  parseSynologyDriveListPagePayload,
  SYNOLOGY_DRIVE_FOLDER_NODE_ID_PATTERN,
} from "./drive"

describe("Synology Drive helpers", () => {
  it("signs in to the SynologyDrive session", () => {
    const params = buildSynologyDriveLoginParams({
      baseUrl: "https://nas.example.com",
      password: "secret",
      username: "max",
    })

    expect(params.get("session")).toBe("SynologyDrive")
  })

  it("parses paged list payloads with items and total", () => {
    expect(
      parseSynologyDriveListPagePayload({
        data: {
          items: [{ file_id: "1", is_dir: false, name: "Book.cbz" }],
          total: 1200,
        },
        success: true,
      }),
    ).toEqual({
      items: [{ file_id: "1", is_dir: false, name: "Book.cbz" }],
      total: 1200,
    })
  })

  it("builds list params with custom offset and limit", () => {
    expect(
      buildSynologyDriveListFolderParams({
        limit: 250,
        offset: 500,
        path: "/mydrive/",
        session: {
          auth: { baseUrl: "https://nas.example.com" },
          sid: "sid",
        },
      }).toString(),
    ).toContain("limit=250")

    expect(
      buildSynologyDriveListFolderParams({
        limit: 250,
        offset: 500,
        path: "/mydrive/",
        session: {
          auth: { baseUrl: "https://nas.example.com" },
          sid: "sid",
        },
      }).toString(),
    ).toContain("offset=500")
  })

  it("loads every page when a folder has more than one page", async () => {
    const requestedOffsets: string[] = []
    const session = {
      auth: {
        baseUrl: "https://nas.example.com",
        password: "secret",
        username: "max",
      },
      sid: "sid",
    }

    const items = await listAllSynologyDriveFolderItems({
      path: "/mydrive/",
      requestPage: async (params) => {
        requestedOffsets.push(params.get("offset") ?? "")

        if (params.get("offset") === "0") {
          return {
            items: Array.from({ length: 1000 }, (_, index) => ({
              file_id: `${index}`,
              is_dir: false,
              name: `Book-${index}.cbz`,
            })),
            total: 1001,
          }
        }

        return {
          items: [{ file_id: "1000", is_dir: false, name: "Book-1000.cbz" }],
          total: 1001,
        }
      },
      session,
    })

    expect(requestedOffsets).toEqual(["0", "1000"])
    expect(items).toHaveLength(1001)
  })

  it("builds root browse items from team folder availability", async () => {
    const session = {
      auth: {
        baseUrl: "https://nas.example.com",
        password: "secret",
        username: "max",
      },
      sid: "sid",
    }

    await expect(
      browseSynologyDriveItems({
        requestPage: async () => ({
          items: [{ file_id: "1", is_dir: true, name: "Shared" }],
          total: 1,
        }),
        session,
      }),
    ).resolves.toEqual([
      {
        hasChildren: true,
        id: "root:my-drive",
        name: "My Drive",
        type: "folder",
      },
      {
        hasChildren: true,
        id: "root:team-folders",
        name: "Team Folders",
        type: "folder",
      },
    ])
  })

  it.each([
    {
      nodeId: "root:my-drive",
      isRoot: true,
      isBrowseNode: true,
      isFolder: true,
    },
    {
      nodeId: "root:team-folders",
      isRoot: true,
      isBrowseNode: true,
      isFolder: true,
    },
    {
      nodeId: "root:other",
      isRoot: false,
      isBrowseNode: false,
      isFolder: false,
    },
    { nodeId: "folder:42", isRoot: false, isBrowseNode: true, isFolder: true },
    { nodeId: "file:42", isRoot: false, isBrowseNode: true, isFolder: false },
    { nodeId: "42", isRoot: false, isBrowseNode: false, isFolder: false },
  ])(
    "reads the browse node id $nodeId",
    ({ nodeId, isRoot, isBrowseNode, isFolder }) => {
      expect(isSynologyDriveRootNodeId(nodeId)).toBe(isRoot)
      expect(isSynologyDriveBrowseNodeId(nodeId)).toBe(isBrowseNode)
      expect(SYNOLOGY_DRIVE_FOLDER_NODE_ID_PATTERN.test(nodeId)).toBe(isFolder)
    },
  )
})
