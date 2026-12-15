import { z } from "zod"
import {
  buildApiUrls,
  buildSynologyLoginParams,
  listAllSynologyPages,
  parseSynologyResponseData,
  SynologyApiError,
  type SynologyListPage,
  type SynologySession,
  type SynologySessionAuth,
  toSynologyModifiedAt,
  withSynologySessionParams,
} from "./dsm"

/**
 * `SYNO.FileStation.*` follows the Synology File Station API guide. Version 2
 * of its methods takes JSON values: a path is a JSON string, a list of paths
 * or of `additional` fields is a JSON array.
 */
export const SYNOLOGY_FILE_STATION_API_VERSION = "2"
export const SYNOLOGY_FILE_STATION_LIST_PAGE_LIMIT = 1000

const ITEM_ADDITIONAL_FIELDS = JSON.stringify(["size", "time"])

export type SynologyFileStationBrowseItem = {
  hasChildren: boolean
  name: string
  /** The path of the item, from its shared folder, like `/books/Dune.epub`. */
  path: string
  type: "file" | "folder"
}

const synologyFileStationItemSchema = z.object({
  additional: z
    .object({
      size: z.number().optional(),
      time: z.object({ mtime: z.number().optional() }).optional(),
    })
    .partial()
    .optional(),
  isdir: z.boolean(),
  name: z.string(),
  path: z.string(),
})

export type SynologyFileStationItem = z.infer<
  typeof synologyFileStationItemSchema
>

export type SynologyFileStationListPage =
  SynologyListPage<SynologyFileStationItem>

type SynologyFileStationListPageRequest = (
  params: URLSearchParams,
) => Promise<SynologyFileStationListPage>

const synologyFileStationSharesDataSchema = z
  .object({
    shares: z.array(synologyFileStationItemSchema),
    total: z.number().optional(),
  })
  .passthrough()

const synologyFileStationFilesDataSchema = z
  .object({
    files: z.array(synologyFileStationItemSchema),
    total: z.number().optional(),
  })
  .passthrough()

const synologyFileStationInfoEntrySchema = z.union([
  z.object({ code: z.number() }),
  synologyFileStationItemSchema,
])

const synologyFileStationInfoDataSchema = z
  .object({
    files: z.array(synologyFileStationInfoEntrySchema),
  })
  .passthrough()

export const buildSynologyFileStationLoginParams = (
  auth: SynologySessionAuth,
) => buildSynologyLoginParams(auth, "FileStation")

export const buildSynologyFileStationListSharesParams = ({
  limit = SYNOLOGY_FILE_STATION_LIST_PAGE_LIMIT,
  offset = 0,
  session,
}: {
  limit?: number
  offset?: number
  session: SynologySession
}) =>
  withSynologySessionParams(session, {
    additional: ITEM_ADDITIONAL_FIELDS,
    api: "SYNO.FileStation.List",
    limit: `${limit}`,
    method: "list_share",
    offset: `${offset}`,
    version: SYNOLOGY_FILE_STATION_API_VERSION,
  })

export const buildSynologyFileStationListFolderParams = ({
  folderPath,
  limit = SYNOLOGY_FILE_STATION_LIST_PAGE_LIMIT,
  offset = 0,
  session,
}: {
  folderPath: string
  limit?: number
  offset?: number
  session: SynologySession
}) =>
  withSynologySessionParams(session, {
    additional: ITEM_ADDITIONAL_FIELDS,
    api: "SYNO.FileStation.List",
    folder_path: JSON.stringify(folderPath),
    limit: `${limit}`,
    method: "list",
    offset: `${offset}`,
    version: SYNOLOGY_FILE_STATION_API_VERSION,
  })

export const buildSynologyFileStationGetInfoParams = ({
  path,
  session,
}: {
  path: string
  session: SynologySession
}) =>
  withSynologySessionParams(session, {
    additional: ITEM_ADDITIONAL_FIELDS,
    api: "SYNO.FileStation.List",
    method: "getinfo",
    path: JSON.stringify([path]),
    version: SYNOLOGY_FILE_STATION_API_VERSION,
  })

export const getSynologyFileStationDownloadUrls = ({
  path,
  session,
}: {
  path: string
  session: SynologySession
}) =>
  buildApiUrls(session.auth.baseUrl, "entry.cgi").map((url) => {
    const downloadUrl = new URL(url)

    downloadUrl.search = withSynologySessionParams(session, {
      api: "SYNO.FileStation.Download",
      method: "download",
      mode: JSON.stringify("download"),
      path: JSON.stringify([path]),
      version: SYNOLOGY_FILE_STATION_API_VERSION,
    }).toString()

    return downloadUrl.toString()
  })

export const parseSynologyFileStationListSharesPayload = (
  payload: unknown,
): SynologyFileStationListPage => {
  const { shares, total } = parseSynologyResponseData(
    payload,
    synologyFileStationSharesDataSchema,
  )

  return { items: shares, ...(total !== undefined ? { total } : {}) }
}

export const parseSynologyFileStationListFolderPayload = (
  payload: unknown,
): SynologyFileStationListPage => {
  const { files, total } = parseSynologyResponseData(
    payload,
    synologyFileStationFilesDataSchema,
  )

  return { items: files, ...(total !== undefined ? { total } : {}) }
}

/**
 * The item of a `getinfo` answer for one path.
 *
 * @throws `SynologyApiError` when DSM answers an error code, for the request
 * or for the path, such as 408 for a path that does not exist.
 */
export const parseSynologyFileStationGetInfoPayload = (
  payload: unknown,
): SynologyFileStationItem => {
  const [entry] = parseSynologyResponseData(
    payload,
    synologyFileStationInfoDataSchema,
  ).files

  if (!entry) throw new SynologyApiError(undefined)

  if ("code" in entry) throw new SynologyApiError(entry.code)

  return entry
}

/**
 * The folders that DSM keeps for itself inside a shared folder: the recycle
 * bin and the `@`-prefixed folders, such as `@eaDir` for thumbnails.
 */
export const isSynologyFileStationSystemItem = (
  item: SynologyFileStationItem,
) => item.isdir && (item.name === "#recycle" || item.name.startsWith("@"))

export const listAllSynologyFileStationShares = async ({
  requestPage,
  session,
}: {
  requestPage: SynologyFileStationListPageRequest
  session: SynologySession
}) =>
  listAllSynologyPages({
    buildParams: (pagination) =>
      buildSynologyFileStationListSharesParams({ ...pagination, session }),
    limit: SYNOLOGY_FILE_STATION_LIST_PAGE_LIMIT,
    requestPage,
  })

/** The items of the folder at `folderPath`, without the system folders. */
export const listAllSynologyFileStationFolderItems = async ({
  folderPath,
  requestPage,
  session,
}: {
  folderPath: string
  requestPage: SynologyFileStationListPageRequest
  session: SynologySession
}) => {
  const items = await listAllSynologyPages({
    buildParams: (pagination) =>
      buildSynologyFileStationListFolderParams({
        ...pagination,
        folderPath,
        session,
      }),
    limit: SYNOLOGY_FILE_STATION_LIST_PAGE_LIMIT,
    requestPage,
  })

  return items.filter((item) => !isSynologyFileStationSystemItem(item))
}

export const getSynologyFileStationItemType = (
  item: SynologyFileStationItem,
): SynologyFileStationBrowseItem["type"] => (item.isdir ? "folder" : "file")

export const mapSynologyFileStationItemToBrowseItem = (
  item: SynologyFileStationItem,
): SynologyFileStationBrowseItem => ({
  hasChildren: item.isdir,
  name: item.name,
  path: item.path,
  type: getSynologyFileStationItemType(item),
})

/** The shared folders without `folderPath`, else the items of that folder. */
export const browseSynologyFileStationItems = async ({
  folderPath,
  requestPage,
  session,
}: {
  folderPath?: string
  requestPage: SynologyFileStationListPageRequest
  session: SynologySession
}) => {
  const items = folderPath
    ? await listAllSynologyFileStationFolderItems({
        folderPath,
        requestPage,
        session,
      })
    : await listAllSynologyFileStationShares({ requestPage, session })

  return items.map(mapSynologyFileStationItemToBrowseItem)
}

export const mapSynologyFileStationItemToMetadata = (
  item: SynologyFileStationItem,
) => ({
  canDownload: !item.isdir,
  modifiedAt: toSynologyModifiedAt(item.additional?.time?.mtime),
  name: item.name,
  path: item.path,
  size: item.additional?.size,
  type: getSynologyFileStationItemType(item),
})
