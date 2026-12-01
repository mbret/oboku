import {
  getKoofrFileInfo,
  KoofrApiError,
  type KoofrCredentials,
  type KoofrFile,
  type KoofrPickedTreeNode,
  listKoofrFiles,
  toKoofrModifiedAt,
} from "@oboku/shared"
import type { SynchronizeAbleItem } from "../types.js"
import { listKoofrTree } from "./listKoofrTree.js"

const isNotFound = (error: unknown) =>
  error instanceof KoofrApiError && error.status === 404

function undefinedWhenNotFound(error: unknown): undefined {
  if (isNotFound(error)) return undefined

  throw error
}

/**
 * The file of a folder listing with this name. Koofr ignores the case of
 * paths, so a folder renamed by case only still matches, but a device that
 * Koofr connects can hold two names that differ by case only: an exact match
 * comes first.
 */
const findKoofrFileByName = (files: ReadonlyArray<KoofrFile>, name: string) =>
  files.find((file) => file.name === name) ??
  files.find(function isSameNameIgnoringCase(file) {
    return file.name.toLowerCase() === name.toLowerCase()
  })

type ToSyncItemsParams = {
  credentials: KoofrCredentials
  connectorId: string
  node: KoofrPickedTreeNode
  file: KoofrFile
}

const toChildSyncItems = async ({
  node,
  ...params
}: Omit<ToSyncItemsParams, "file">) => {
  const files = await listKoofrFiles(params.credentials, node.location).catch(
    undefinedWhenNotFound,
  )
  const childItems = await Promise.all(
    node.children.map(function toPickedChildItems(child) {
      const file = files && findKoofrFileByName(files, child.name)

      return file ? toSyncItems({ ...params, node: child, file }) : []
    }),
  )

  return childItems.flat()
}

/**
 * A node of the picked tree as sync items, with `file`, its Koofr info. A
 * folder that is not a pick lists its content once for all its children, and
 * is left out once none of the picks under it exist.
 */
const toSyncItems = async ({
  credentials,
  connectorId,
  node,
  file,
}: ToSyncItemsParams): Promise<SynchronizeAbleItem<"koofr">[]> => {
  const item = {
    name: node.name,
    modifiedAt: toKoofrModifiedAt(file),
    linkData: {
      connectorId,
      mountId: node.location.mountId,
      filePath: node.location.path,
    },
  }

  if (file.type === "file") {
    return node.isPicked ? [{ ...item, type: "file" }] : []
  }

  if (node.isPicked) {
    return [
      {
        ...item,
        type: "folder",
        items: await listKoofrTree({
          credentials,
          connectorId,
          directory: node.location,
        }),
      },
    ]
  }

  const items = await toChildSyncItems({ credentials, connectorId, node })

  return items.length > 0 ? [{ ...item, type: "folder", items }] : []
}

/**
 * The sync items of a picked tree. A picked folder holds everything under
 * it. A pick that Koofr no longer finds is left out.
 */
export const listKoofrPickedTree = async ({
  credentials,
  connectorId,
  tree,
}: {
  credentials: KoofrCredentials
  connectorId: string
  tree: ReadonlyArray<KoofrPickedTreeNode>
}) => {
  const placeItems = await Promise.all(
    tree.map(async function toPlaceSyncItems(node) {
      const file = await getKoofrFileInfo(credentials, node.location).catch(
        undefinedWhenNotFound,
      )

      return file ? toSyncItems({ credentials, connectorId, node, file }) : []
    }),
  )

  return placeItems.flat()
}
