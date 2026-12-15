import { z } from "zod"
import {
  buildSynologyEntryUrls,
  buildSynologyLoginParams,
  findSynologyApiError,
  isSynologyNoSuchApiError,
  isSynologySessionApiError,
  listAllSynologyPages,
  parseSynologyResponseData,
  type SynologyListPage,
  type SynologySession,
  type SynologySessionAuth,
  toSynologyModifiedAt,
  withSynologySessionParams,
} from "./dsm"

const SYNOLOGY_DRIVE_ROOT_NODE_IDS = [
  "root:my-drive",
  "root:team-folders",
] as const

export type SynologyDriveRootNodeId =
  (typeof SYNOLOGY_DRIVE_ROOT_NODE_IDS)[number]

export type SynologyDriveBrowseNodeId =
  | SynologyDriveRootNodeId
  | `folder:${string}`
  | `file:${string}`

/** My Drive and Team Folders, which have no file id. */
export const isSynologyDriveRootNodeId = (
  nodeId: string,
): nodeId is SynologyDriveRootNodeId =>
  SYNOLOGY_DRIVE_ROOT_NODE_IDS.some((rootNodeId) => rootNodeId === nodeId)

export const isSynologyDriveBrowseNodeId = (
  nodeId: string,
): nodeId is SynologyDriveBrowseNodeId =>
  isSynologyDriveRootNodeId(nodeId) ||
  nodeId.startsWith("folder:") ||
  nodeId.startsWith("file:")

/** Matches the browse node id of a folder: a root, or `folder:` and a file id. */
export const SYNOLOGY_DRIVE_FOLDER_NODE_ID_PATTERN = new RegExp(
  `^(${SYNOLOGY_DRIVE_ROOT_NODE_IDS.join("|")}|folder:\\S+)$`,
)

export type SynologyDriveBrowseItem = {
  fileId?: string
  hasChildren: boolean
  id: SynologyDriveBrowseNodeId
  name: string
  path?: string
  type: "file" | "folder"
}

export type SynologyDriveListPage = SynologyListPage<SynologyDriveItem>

type SynologyDriveListPageRequest = (
  params: URLSearchParams,
) => Promise<SynologyDriveListPage>

export const SYNOLOGY_DRIVE_FILES_LIST_VERSION = "2"
export const SYNOLOGY_DRIVE_FILES_GET_VERSION = "3"
export const SYNOLOGY_DRIVE_FILES_DOWNLOAD_VERSION = "2"
export const SYNOLOGY_DRIVE_TEAM_FOLDERS_VERSION = "1"
export const SYNOLOGY_DRIVE_LIST_PAGE_LIMIT = 1000

const synologyDriveNumberLikeSchema = z.union([z.number(), z.string()])

export const synologyDriveItemSchema = z
  .object({
    display_path: z.string().optional(),
    file_id: synologyDriveNumberLikeSchema.optional(),
    id: synologyDriveNumberLikeSchema.optional(),
    is_dir: z.boolean().optional(),
    mime_type: z.string().optional(),
    modified_at: synologyDriveNumberLikeSchema.optional(),
    mtime: synologyDriveNumberLikeSchema.optional(),
    name: z.string().optional(),
    node_type: z.string().optional(),
    path: z.string().optional(),
    permanent_id: synologyDriveNumberLikeSchema.optional(),
    size: z.number().optional(),
    type: z.string().optional(),
  })
  .passthrough()

export type SynologyDriveItem = z.infer<typeof synologyDriveItemSchema>

const synologyDriveListDataSchema = z
  .object({
    items: z.array(synologyDriveItemSchema).optional(),
    list: z.array(synologyDriveItemSchema).optional(),
    total: z.number().optional(),
  })
  .passthrough()

const synologyDriveGetDataSchema = synologyDriveItemSchema.extend({
  items: z.array(synologyDriveItemSchema).optional(),
})

export const buildSynologyDriveLoginParams = (auth: SynologySessionAuth) =>
  buildSynologyLoginParams(auth, "SynologyDrive")

export const buildSynologyDriveListFolderParams = ({
  limit = SYNOLOGY_DRIVE_LIST_PAGE_LIMIT,
  offset = 0,
  path,
  session,
}: {
  limit?: number
  offset?: number
  path: string
  session: SynologySession
}) =>
  withSynologySessionParams(session, {
    api: "SYNO.SynologyDrive.Files",
    limit: `${limit}`,
    method: "list",
    offset: `${offset}`,
    path,
    sort_by: "name",
    sort_direction: "ASC",
    version: SYNOLOGY_DRIVE_FILES_LIST_VERSION,
  })

export const buildSynologyDriveListTeamFoldersParams = ({
  limit = SYNOLOGY_DRIVE_LIST_PAGE_LIMIT,
  offset = 0,
  session,
}: {
  limit?: number
  offset?: number
  session: SynologySession
}) =>
  withSynologySessionParams(session, {
    api: "SYNO.SynologyDrive.TeamFolders",
    limit: `${limit}`,
    method: "list",
    offset: `${offset}`,
    sort_by: "name",
    sort_direction: "ASC",
    version: SYNOLOGY_DRIVE_TEAM_FOLDERS_VERSION,
  })

export const normalizeSynologyDriveFileId = (fileId: string) => {
  const value = fileId.replace(/^id:/, "")

  if (!value.includes(":")) {
    return value
  }

  return value.split(":").at(-1) ?? value
}

export const buildSynologyDriveGetItemParams = ({
  fileId,
  session,
}: {
  fileId: string
  session: SynologySession
}) =>
  withSynologySessionParams(session, {
    api: "SYNO.SynologyDrive.Files",
    method: "get",
    path: `id:${normalizeSynologyDriveFileId(fileId)}`,
    version: SYNOLOGY_DRIVE_FILES_GET_VERSION,
  })

export const getSynologyDriveDownloadUrls = ({
  fileId,
  session,
}: {
  fileId: string
  session: SynologySession
}) => {
  const normalizedFileId = normalizeSynologyDriveFileId(fileId)

  return buildSynologyEntryUrls(session, {
    api: "SYNO.SynologyDrive.Files",
    files: JSON.stringify([`id:${normalizedFileId}`]),
    force_download: "true",
    method: "download",
    version: SYNOLOGY_DRIVE_FILES_DOWNLOAD_VERSION,
  })
}

export const parseSynologyDriveListPagePayload = (
  payload: unknown,
): SynologyDriveListPage => {
  const data = parseSynologyResponseData(payload, synologyDriveListDataSchema)

  return {
    items: data.items ?? data.list ?? [],
    ...(data.total !== undefined ? { total: data.total } : {}),
  }
}

export const parseSynologyDriveListItemsPayload = (payload: unknown) =>
  parseSynologyDriveListPagePayload(payload).items

export const listAllSynologyDriveItems = async ({
  buildParams,
  requestPage,
  session,
}: {
  buildParams: (pagination: {
    limit: number
    offset: number
    session: SynologySession
  }) => URLSearchParams
  requestPage: SynologyDriveListPageRequest
  session: SynologySession
}) =>
  listAllSynologyPages({
    buildParams: (pagination) => buildParams({ ...pagination, session }),
    limit: SYNOLOGY_DRIVE_LIST_PAGE_LIMIT,
    requestPage,
  })

export const listAllSynologyDriveFolderItems = async ({
  path,
  requestPage,
  session,
}: {
  path: string
  requestPage: SynologyDriveListPageRequest
  session: SynologySession
}) =>
  listAllSynologyDriveItems({
    buildParams: ({ limit, offset, session }) =>
      buildSynologyDriveListFolderParams({
        limit,
        offset,
        path,
        session,
      }),
    requestPage,
    session,
  })

export const listAllSynologyDriveTeamFolderItems = async ({
  requestPage,
  session,
}: {
  requestPage: SynologyDriveListPageRequest
  session: SynologySession
}) =>
  listAllSynologyDriveItems({
    buildParams: ({ limit, offset, session }) =>
      buildSynologyDriveListTeamFoldersParams({
        limit,
        offset,
        session,
      }),
    requestPage,
    session,
  })

const listSynologyDriveTeamFolders = (params: {
  requestPage: SynologyDriveListPageRequest
  session: SynologySession
}) =>
  listAllSynologyDriveTeamFolderItems(params).then(
    function toListedTeamFolders(items) {
      return { items, error: undefined }
    },
    function toUnlistedTeamFolders(error: unknown) {
      const apiError = findSynologyApiError(error)
      const isRefusedByDsm =
        apiError !== undefined && !isSynologySessionApiError(apiError)

      if (!isRefusedByDsm) throw error

      const hasNoTeamFoldersApi = isSynologyNoSuchApiError(apiError)

      return { items: [], error: hasNoTeamFoldersApi ? undefined : error }
    },
  )

const listSynologyDriveMyDriveItems = (params: {
  requestPage: SynologyDriveListPageRequest
  session: SynologySession
}) => listAllSynologyDriveFolderItems({ ...params, path: "/mydrive/" })

/**
 * The items of My Drive, then the team folders. `teamFoldersError` is the
 * error code that DSM answered to the list of the team folders, if any. A NAS
 * without the team folders API (102) has no team folders, and no such error.
 *
 * @throws the error of the list of My Drive, and an error of the list of the
 * team folders that is not an error code of DSM, or is a session error code.
 */
export const listSynologyDriveTopItems = async (params: {
  requestPage: SynologyDriveListPageRequest
  session: SynologySession
}) => {
  const [myDriveItems, teamFolders] = await Promise.all([
    listSynologyDriveMyDriveItems(params),
    listSynologyDriveTeamFolders(params),
  ])

  return {
    items: [...myDriveItems, ...teamFolders.items],
    teamFoldersError: teamFolders.error,
  }
}

export const browseSynologyDriveItems = async ({
  nodeId,
  requestPage,
  session,
}: {
  nodeId?: SynologyDriveBrowseNodeId
  requestPage: SynologyDriveListPageRequest
  session: SynologySession
}): Promise<SynologyDriveBrowseItem[]> => {
  if (!nodeId) {
    const teamFolders = await listSynologyDriveTeamFolders({
      requestPage,
      session,
    })

    return buildSynologyDriveRootBrowseItems({
      hasTeamFolders: teamFolders.items.length > 0,
    })
  }

  if (nodeId === "root:my-drive") {
    return (await listSynologyDriveMyDriveItems({ requestPage, session })).map(
      mapSynologyDriveItemToBrowseItem,
    )
  }

  if (nodeId === "root:team-folders") {
    return (
      await listAllSynologyDriveTeamFolderItems({
        requestPage,
        session,
      })
    ).map(mapSynologyDriveItemToBrowseItem)
  }

  if (nodeId.startsWith("folder:")) {
    return (
      await listAllSynologyDriveFolderItems({
        path: `id:${nodeId.replace("folder:", "")}`,
        requestPage,
        session,
      })
    ).map(mapSynologyDriveItemToBrowseItem)
  }

  return []
}

export const parseSynologyDriveGetItemPayload = (payload: unknown) => {
  const data = parseSynologyResponseData(payload, synologyDriveGetDataSchema)

  return data.items?.[0] ?? data
}

export const buildSynologyDriveRootBrowseItems = ({
  hasTeamFolders,
}: {
  hasTeamFolders: boolean
}): SynologyDriveBrowseItem[] => [
  {
    hasChildren: true,
    id: "root:my-drive",
    name: "My Drive",
    type: "folder",
  },
  ...(hasTeamFolders
    ? [
        {
          hasChildren: true,
          id: "root:team-folders",
          name: "Team Folders",
          type: "folder",
        } satisfies SynologyDriveBrowseItem,
      ]
    : []),
]

export const getSynologyDriveItemType = (
  item: SynologyDriveItem,
): SynologyDriveBrowseItem["type"] =>
  item.is_dir || item.type === "dir" || item.node_type === "dir"
    ? "folder"
    : "file"

export const getSynologyDriveItemFileId = (item: SynologyDriveItem) =>
  normalizeSynologyDriveFileId(
    `${item.file_id ?? item.permanent_id ?? item.id ?? ""}`,
  )

export const getSynologyDriveItemPath = (item: SynologyDriveItem) =>
  item.display_path ?? item.path

export const getSynologyDriveItemName = (item: SynologyDriveItem) => {
  if (item.name) return item.name

  const path = getSynologyDriveItemPath(item)

  if (!path) return "unknown"

  return path.split("/").filter(Boolean).at(-1) ?? "unknown"
}

export const mapSynologyDriveItemToBrowseItem = (
  item: SynologyDriveItem,
): SynologyDriveBrowseItem => {
  const type = getSynologyDriveItemType(item)
  const fileId = getSynologyDriveItemFileId(item)
  const path = getSynologyDriveItemPath(item)

  return {
    fileId,
    hasChildren: type === "folder",
    id: `${type === "folder" ? "folder" : "file"}:${fileId}`,
    name: getSynologyDriveItemName(item),
    type,
    ...(path !== undefined ? { path } : {}),
  }
}

export const mapSynologyDriveItemToMetadata = (item: SynologyDriveItem) => ({
  canDownload: getSynologyDriveItemType(item) === "file",
  contentType: item.mime_type,
  modifiedAt: toSynologyModifiedAt(item.modified_at ?? item.mtime),
  name: getSynologyDriveItemName(item),
  size: item.size,
  type: getSynologyDriveItemType(item),
})
