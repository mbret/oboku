import {
  toItemIdentity,
  toTopMostItems,
  type WebdavDirectoryItemDto,
} from "@oboku/shared"
import type { TreeNode } from "../../../common/FileTreeView"
import {
  itemIdTreeBrowsingMembers,
  toItemIdLocationNode,
} from "../../plugins/common/itemIdLocationsTree"
import type { LocationsTreePlugin } from "../../plugins/common/locationsTreePlugin"
import type { WebdavSession } from "./auth/useConnectWebdav"
import { isWebdavNotFoundError, toWebdavUserError } from "./errors"
import { toWebdavNodes } from "./tree"

type WebdavLocationItem = { name: string; type: TreeNode["type"] }

const toLocationItem = (item: WebdavDirectoryItemDto): WebdavLocationItem => ({
  name: item.basename,
  type: item.type === "directory" ? "folder" : "file",
})

/**
 * A library sync stores the path of each location, so the tree finds each one
 * in the listing of its folder, to show its type, or that the server no longer
 * finds it.
 */
export const webdavLocationsTree: LocationsTreePlugin<
  WebdavSession,
  string,
  WebdavLocationItem
> = {
  browsing: {
    ...itemIdTreeBrowsingMembers,
    toPickerRoots: ({ items }) => toWebdavNodes(items),
    loadFolder: async ({ listDirectory }, path) =>
      toWebdavNodes(await listDirectory(path)),
  },
  readLocation: async function readWebdavLocation({ findItem }, path) {
    try {
      const item = await findItem(path)

      return item && toLocationItem(item)
    } catch (error) {
      if (isWebdavNotFoundError(error)) return undefined

      throw error
    }
  },
  toTreeRoots: ({ items }, locations, { everything }) =>
    everything
      ? toWebdavNodes(items)
      : toTopMostItems(locations, ({ location }) => location).map(
          toItemIdLocationNode,
        ),
  toNodeId: (path) => path,
  directives: {
    toTarget: ({ connectorId }, filePath) =>
      toItemIdentity("webdav", { connectorId, filePath }),
    toNodeIdOfTarget: ({ connectorId }, target) =>
      target.connectorId === connectorId ? target.filePath : undefined,
  },
  toUserError: toWebdavUserError,
}
