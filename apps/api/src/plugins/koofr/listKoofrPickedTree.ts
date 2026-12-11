import {
  type KoofrCredentials,
  type KoofrFile,
  joinKoofrPath,
  type KoofrLocation,
  type KoofrPickedTreeNode,
  toKoofrModifiedAt,
} from "@oboku/shared"
import { SourceRequestError } from "../../http/sourceRequestError.js"
import { getKoofrFileInfo, listKoofrFiles } from "./client.js"
import type { SynchronizeAbleItem } from "../types.js"
import { listKoofrTree } from "./listKoofrTree.js"

const isNotFound = (error: unknown) =>
  error instanceof SourceRequestError && error.kind === "not-found"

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
  signal: AbortSignal
  node: KoofrPickedTreeNode
  file: KoofrFile
  /** Where Koofr has the node now, spelled as Koofr spells it. */
  location: KoofrLocation
  name: string
}

const toChildSyncItems = async ({
  node,
  location,
  ...params
}: Omit<ToSyncItemsParams, "file" | "name">) => {
  const files = await listKoofrFiles(params.credentials, location, {
    signal: params.signal,
  }).catch(undefinedWhenNotFound)
  const childItems = await Promise.all(
    node.children.map(function toPickedChildItems(child) {
      const file = files && findKoofrFileByName(files, child.name)

      if (!file) return []

      return toSyncItems({
        ...params,
        node: child,
        file,
        location: {
          mountId: location.mountId,
          path: joinKoofrPath(location.path, file.name),
        },
        name: file.name,
      })
    }),
  )

  return childItems.flat()
}

/**
 * A node of the picked tree as sync items, with `file`, its Koofr info. A
 * folder that is not a pick lists its content once for all its children, and
 * is left out once none of the picks under it exist. The items take Koofr's
 * spelling, which differs from the pick's after a rename by case only.
 */
const toSyncItems = async ({
  credentials,
  connectorId,
  signal,
  node,
  file,
  location,
  name,
}: ToSyncItemsParams): Promise<SynchronizeAbleItem<"koofr">[]> => {
  const item = {
    name,
    modifiedAt: toKoofrModifiedAt(file),
    linkData: {
      connectorId,
      mountId: location.mountId,
      filePath: location.path,
    },
  }

  if (file.type === "file") {
    return node.isPicked
      ? [
          {
            ...item,
            type: "file",
            linkData: { ...item.linkData, hash: file.hash },
          },
        ]
      : []
  }

  if (node.isPicked) {
    return [
      {
        ...item,
        type: "folder",
        items: await listKoofrTree({
          credentials,
          connectorId,
          directory: location,
          signal,
        }),
      },
    ]
  }

  const items = await toChildSyncItems({
    credentials,
    connectorId,
    signal,
    node,
    location,
  })

  return items.length > 0 ? [{ ...item, type: "folder", items }] : []
}

/**
 * The sync items of a picked tree. A picked folder holds everything under
 * it. A pick that Koofr no longer finds is left out. The first listing that
 * fails aborts the others.
 */
export const listKoofrPickedTree = async ({
  credentials,
  connectorId,
  tree,
  signal,
}: {
  credentials: KoofrCredentials
  connectorId: string
  tree: ReadonlyArray<KoofrPickedTreeNode>
  signal: AbortSignal
}) => {
  const listingFailure = new AbortController()
  const listingSignal = AbortSignal.any([signal, listingFailure.signal])

  try {
    const placeItems = await Promise.all(
      tree.map(async function toPlaceSyncItems(node) {
        const file = await getKoofrFileInfo(credentials, node.location, {
          signal: listingSignal,
        }).catch(undefinedWhenNotFound)

        if (!file) return []

        return toSyncItems({
          credentials,
          connectorId,
          signal: listingSignal,
          node,
          file,
          location: node.location,
          name: node.name,
        })
      }),
    )

    return placeItems.flat()
  } catch (error) {
    listingFailure.abort(error)

    throw error
  }
}
