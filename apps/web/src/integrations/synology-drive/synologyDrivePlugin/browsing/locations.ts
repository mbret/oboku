import {
  type ItemIdentity,
  ObokuErrorCode,
  toItemIdentity,
} from "@oboku/shared"
import {
  isSynologyDriveSessionApiError,
  SynologyDriveApiError,
  type SynologyDriveBrowseItem,
  type SynologyDriveBrowseNodeId,
  toTopMostSynologyDriveItems,
} from "@oboku/synology"
import { queryOptions, skipToken } from "@tanstack/react-query"
import type {
  LazyTreeViewProps,
  TreeNode,
} from "../../../../common/FileTreeView"
import { hasApiErrorCode } from "../../../../errors/errors.shared"
import type { HttpApiClientWeb } from "../../../../http"
import { notify } from "../../../../notifications/toasts"
import {
  browseSynologyDrive,
  getSynologyDriveBrowseItem,
  type SynologyDriveSession,
} from "../client"
import {
  isSynologyDriveSessionError,
  toSynologyDriveErrorMessage,
} from "../errors"
import { isSynologyDriveFolderOrSupportedFile } from "./tree"

type SynologyDriveRootNodeId = Extract<
  SynologyDriveBrowseNodeId,
  `root:${string}`
>

const isSynologyDriveRootNodeId = (
  nodeId: string,
): nodeId is SynologyDriveRootNodeId =>
  nodeId === "root:my-drive" || nodeId === "root:team-folders"

/**
 * A node's id is the file id of its item, because a library sync stores its
 * locations and the targets of its directives by file id. My Drive and Team
 * Folders have no file id, so they keep their browse id.
 */
export const toSynologyDriveNodes = (
  items: ReadonlyArray<SynologyDriveBrowseItem>,
): TreeNode[] =>
  items
    .filter(isSynologyDriveFolderOrSupportedFile)
    .flatMap(function toNode(item): TreeNode[] {
      const node = { label: item.name, type: item.type, children: [] }

      if (item.fileId) return [{ ...node, id: item.fileId }]

      return isSynologyDriveRootNodeId(item.id)
        ? [{ ...node, id: item.id, canSelect: false }]
        : []
    })

const toBrowseNodeId = (nodeId: string): SynologyDriveBrowseNodeId =>
  isSynologyDriveRootNodeId(nodeId) ? nodeId : `folder:${nodeId}`

const isItemNotReadableError = (error: unknown) =>
  (error instanceof SynologyDriveApiError &&
    !isSynologyDriveSessionApiError(error)) ||
  hasApiErrorCode(error, ObokuErrorCode.ERROR_RESOURCE_NOT_FOUND)

/** Calls `onSessionError` when a folder fails to load because of the session. */
export const createSynologyDriveFolderLoader = ({
  httpClientApi,
  session,
  onSessionError,
}: {
  httpClientApi: HttpApiClientWeb
  session: SynologyDriveSession
  onSessionError: () => void
}): LazyTreeViewProps["onLoadChildren"] =>
  async function loadSynologyDriveFolder(nodeId) {
    try {
      const { items } = await browseSynologyDrive({
        httpClientApi,
        nodeId: toBrowseNodeId(nodeId),
        session,
      })

      return toSynologyDriveNodes(items)
    } catch (error) {
      notify({
        title: "Error",
        description: toSynologyDriveErrorMessage(error),
        severity: "error",
      })
      if (isSynologyDriveSessionError(error)) onSessionError()
      return []
    }
  }

type SynologyDrivePick = {
  fileId: string
  item: SynologyDriveBrowseItem | undefined
}

/**
 * Reads the item of each location, once. A location whose item Synology Drive
 * refuses to read, such as a deleted one, comes without its item. A session
 * error fails the query.
 */
export const createSynologyDrivePicksQueryOptions = ({
  httpClientApi,
  session,
  fileIds,
}: {
  httpClientApi: HttpApiClientWeb
  session: SynologyDriveSession | undefined
  fileIds: ReadonlyArray<string>
}) =>
  queryOptions({
    queryKey: ["synology-drive", "library-sync-picks", session?.sid, fileIds],
    queryFn: session
      ? function fetchSynologyDrivePicks() {
          return Promise.all(
            Array.from(new Set(fileIds), function fetchPick(fileId) {
              return getSynologyDriveBrowseItem({
                fileId,
                httpClientApi,
                session,
              }).then(
                function toPick(item): SynologyDrivePick {
                  return { fileId, item }
                },
                function toPickWithoutItem(error: unknown): SynologyDrivePick {
                  if (!isItemNotReadableError(error)) throw error

                  return { fileId, item: undefined }
                },
              )
            }),
          )
        }
      : skipToken,
    staleTime: Number.POSITIVE_INFINITY,
    retry: false,
  })

const toPickNode = ({ fileId, item }: SynologyDrivePick): TreeNode =>
  item
    ? { id: fileId, label: item.name, type: item.type, children: [] }
    : {
        id: fileId,
        label: `Not found: ${fileId}`,
        type: "file",
        isNotFound: true,
        children: [],
      }

/**
 * The roots of the tree: the locations, less each one inside another, which
 * the sync leaves out. While the query reads new locations, `picks` holds the
 * earlier read. A removed location gets no node, and a new one gets none until
 * the read ends.
 */
export const toPickNodes = (
  picks: ReadonlyArray<SynologyDrivePick>,
  fileIds: ReadonlyArray<string>,
): TreeNode[] =>
  toTopMostSynologyDriveItems(
    picks.filter((pick) => fileIds.includes(pick.fileId)),
    (pick) => pick.item?.path,
  ).map(toPickNode)

/**
 * Leaves the roots out of the folders that `loadFolder` loads, so that each
 * node shows once. A location without its item has no path, so `toPickNodes`
 * keeps it as a root even when another location holds it.
 */
export const toFolderLoaderWithoutRoots = (
  loadFolder: LazyTreeViewProps["onLoadChildren"],
  roots: ReadonlyArray<TreeNode>,
): LazyTreeViewProps["onLoadChildren"] =>
  async function loadFolderWithoutRoots(nodeId) {
    const children = await loadFolder(nodeId)

    return children.filter(function isNotARoot(child) {
      return !roots.some((root) => root.id === child.id)
    })
  }

export const toSynologyDriveFileIdOfTarget = (
  target: ItemIdentity,
  connectorId: string,
) => (target.connectorId === connectorId ? target.fileId : undefined)

export const toSynologyDriveTarget = (fileId: string, connectorId: string) =>
  toItemIdentity("synology-drive", { connectorId, fileId })
