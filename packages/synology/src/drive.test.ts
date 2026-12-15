import { describe, expect, it } from "vitest"
import { SynologyApiError } from "./dsm"
import {
  buildSynologyDriveListFolderParams,
  browseSynologyDriveItems,
  buildSynologyDriveLoginParams,
  isSynologyDriveBrowseNodeId,
  isSynologyDriveRootNodeId,
  listAllSynologyDriveFolderItems,
  listSynologyDriveTopItems,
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

  describe("listSynologyDriveTopItems", () => {
    const session = {
      auth: {
        baseUrl: "https://nas.example.com",
        password: "secret",
        username: "max",
      },
      sid: "sid",
    }
    const myDriveFolder = { file_id: "1", is_dir: true, name: "Books" }
    const teamFolder = { file_id: "2", is_dir: true, name: "Shared" }

    it("lists the items of My Drive, then the team folders", async () => {
      const listing = await listSynologyDriveTopItems({
        requestPage: async function answerAsNas(params) {
          if (params.get("api") === "SYNO.SynologyDrive.TeamFolders") {
            return { items: [teamFolder], total: 1 }
          }

          expect(params.get("path")).toBe("/mydrive/")

          return { items: [myDriveFolder], total: 1 }
        },
        session,
      })

      expect(listing).toEqual({
        items: [myDriveFolder, teamFolder],
        teamFoldersError: undefined,
      })
    })

    const listWithTeamFoldersFailure = (teamFoldersError: Error) =>
      listSynologyDriveTopItems({
        requestPage: async function answerAsNasWithoutTeamFolders(params) {
          if (params.get("api") === "SYNO.SynologyDrive.TeamFolders") {
            throw teamFoldersError
          }

          return { items: [myDriveFolder], total: 1 }
        },
        session,
      })

    it.each([
      { code: 100, meaning: "unknown error" },
      { code: 103, meaning: "no such method" },
      { code: 104, meaning: "no such version" },
    ])(
      "lists My Drive alone, with the error, when DSM answers $code ($meaning) to the team folders",
      async ({ code }) => {
        const teamFoldersError = new Error("DSM could not read the item", {
          cause: new SynologyApiError(code),
        })

        await expect(
          listWithTeamFoldersFailure(teamFoldersError),
        ).resolves.toEqual({ items: [myDriveFolder], teamFoldersError })
      },
    )

    it.each([
      {
        failure: "the NAS is unreachable",
        error: new TypeError("fetch failed"),
      },
      {
        failure: "DSM ended the session (106)",
        error: new Error("DSM ended the session", {
          cause: new SynologyApiError(106),
        }),
      },
    ])(
      "fails when $failure while it lists the team folders",
      async ({ error }) => {
        await expect(listWithTeamFoldersFailure(error)).rejects.toBe(error)
      },
    )

    it("lists My Drive alone, without an error, when the NAS has no team folders API", async () => {
      const NO_SUCH_API = 102
      const listing = await listSynologyDriveTopItems({
        requestPage: async function answerAsNasWithoutTeamFoldersApi(params) {
          if (params.get("api") === "SYNO.SynologyDrive.TeamFolders") {
            throw new Error("Synology Drive could not read the item", {
              cause: new SynologyApiError(NO_SUCH_API),
            })
          }

          return { items: [myDriveFolder], total: 1 }
        },
        session,
      })

      expect(listing).toEqual({
        items: [myDriveFolder],
        teamFoldersError: undefined,
      })
    })
  })
})
