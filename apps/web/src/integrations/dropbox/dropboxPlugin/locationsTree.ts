import {
  isDropboxPathNotFound,
  isFileSupported,
  toItemIdentity,
  toTopMostItems,
} from "@oboku/shared"
import { Dropbox, type files } from "dropbox"
import type { TreeNode } from "../../../common/FileTreeView"
import { useConfig } from "../../../config/useConfig"
import {
  itemIdTreeBrowsingMembers,
  toItemIdLocationNode,
} from "../../plugins/common/itemIdLocationsTree"
import type { LocationsTreePlugin } from "../../plugins/common/locationsTreePlugin"
import type { LibrarySyncConnection } from "../../plugins/common/useLibrarySyncSession"
import { useRequestPopupDialog } from "../../plugins/useRequestPopupDialog"
import { PLUGIN_NAME } from "./constants"
import {
  authUser,
  forgetDropboxAuth,
  isAccessTokenStillSufficient,
} from "./lib/auth"
import {
  isDropboxSessionError,
  isTemporaryDropboxError,
  toDropboxUserError,
} from "./lib/errors"

/** The top of the user's Dropbox, as `files/list_folder` names it. */
const DROPBOX_ROOT_PATH = ""

type DropboxItem = {
  id: string
  name: string
  type: "file" | "folder"
  pathLower: string | undefined
}

type DropboxEntry =
  | files.FileMetadataReference
  | files.FolderMetadataReference
  | files.DeletedMetadataReference

type DropboxSession = {
  dropbox: Dropbox
  /** The items at the top of the user's Dropbox, which Everything covers. */
  rootItems: DropboxItem[]
}

const toDropboxItem = (entry: DropboxEntry): DropboxItem | undefined =>
  entry[".tag"] === "deleted"
    ? undefined
    : {
        id: entry.id,
        name: entry.name,
        type: entry[".tag"],
        pathLower: entry.path_lower,
      }

/** The files and folders in the folder at `path`, every page of them. */
const listDropboxFolder = async (dropbox: Dropbox, path: string) => {
  const listPagesFrom = async (
    page: files.ListFolderResult,
  ): Promise<DropboxEntry[]> => {
    if (!page.has_more) return page.entries

    const { result: nextPage } = await dropbox.filesListFolderContinue({
      cursor: page.cursor,
    })

    return [...page.entries, ...(await listPagesFrom(nextPage))]
  }

  const { result: firstPage } = await dropbox.filesListFolder({
    path,
    include_non_downloadable_files: false,
  })

  return (await listPagesFrom(firstPage)).flatMap(function toItems(entry) {
    const item = toDropboxItem(entry)

    return item ? [item] : []
  })
}

/** A node's id is the file id of its item, as a library sync stores it. */
const toDropboxNodes = (items: ReadonlyArray<DropboxItem>): TreeNode[] =>
  items
    .filter(function isFolderOrSupportedFile(item) {
      return item.type === "folder" || isFileSupported({ name: item.name })
    })
    .map(function toNode(item) {
      return { id: item.id, label: item.name, type: item.type, children: [] }
    })

/**
 * The connection to the user's Dropbox, with the items at its top.
 * Connecting can open Dropbox's sign-in window. When Dropbox refuses the
 * token in use before it expires, such as after the user revoked oboku's
 * access, connecting forgets it and signs in again.
 */
export const useConnectDropbox = (): LibrarySyncConnection<DropboxSession> => {
  const { data: config } = useConfig()
  const requestPopup = useRequestPopupDialog(PLUGIN_NAME)

  const connectWithAuth = async (): Promise<DropboxSession> => {
    const auth = await authUser({
      requestPopup,
      clientId: config?.DROPBOX_CLIENT_ID,
    })
    const dropbox = new Dropbox({ auth })

    return {
      dropbox,
      rootItems: await listDropboxFolder(dropbox, DROPBOX_ROOT_PATH),
    }
  }

  return {
    connect: async function connectDropbox() {
      try {
        return await connectWithAuth()
      } catch (error) {
        if (!isDropboxSessionError(error)) throw error

        forgetDropboxAuth()

        return connectWithAuth()
      }
    },
    canConnectWithoutUser: isAccessTokenStillSufficient,
  }
}

/**
 * A library sync stores the file id of each location, so the tree reads each
 * one from Dropbox. The tree shows the locations themselves at the top. For
 * Everything, it shows the items at the top of the user's Dropbox, as the
 * library holds them.
 */
export const dropboxLocationsTree: LocationsTreePlugin<
  DropboxSession,
  string,
  DropboxItem
> = {
  browsing: {
    ...itemIdTreeBrowsingMembers,
    toPickerRoots: ({ rootItems }) => toDropboxNodes(rootItems),
    loadFolder: async function loadDropboxFolder({ dropbox }, nodeId) {
      return toDropboxNodes(await listDropboxFolder(dropbox, nodeId))
    },
  },
  readLocation: async function readDropboxLocation({ dropbox }, fileId) {
    try {
      const { result } = await dropbox.filesGetMetadata({ path: fileId })

      return toDropboxItem(result)
    } catch (error) {
      if (isDropboxPathNotFound(error)) return undefined

      throw error
    }
  },
  toTreeRoots: function toDropboxTreeRoots(
    { rootItems },
    locations,
    { everything },
  ) {
    return everything
      ? toDropboxNodes(rootItems)
      : toTopMostItems(locations, ({ item }) => item?.pathLower).map(
          toItemIdLocationNode,
        )
  },
  toNodeId: (fileId) => fileId,
  directives: {
    toTarget: (_session, fileId) => toItemIdentity("dropbox", { fileId }),
    toNodeIdOfTarget: (_session, { fileId }) => fileId,
  },
  isTemporaryError: isTemporaryDropboxError,
  isSessionError: isDropboxSessionError,
  toUserError: toDropboxUserError,
}
