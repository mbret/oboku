import {
  directives as directiveParser,
  isKoofrFolderOrSupportedFile,
  joinKoofrPath,
  type ItemIdentity,
  type KoofrFile,
  type KoofrLocation,
  type KoofrPickedTreeNode,
  type KoofrPlace,
  toItemIdentity,
  toKoofrLocationKey,
  toKoofrPickedTree,
} from "@oboku/shared"
import type { TreeNode } from "../../../common/FileTreeView"

export const toKoofrNodeId = toKoofrLocationKey

export const toKoofrLocation = (nodeId: string): KoofrLocation => {
  const separatorIndex = nodeId.indexOf(":")

  return {
    mountId: nodeId.slice(0, separatorIndex),
    path: nodeId.slice(separatorIndex + 1),
  }
}

export const toPlaceNodes = (places: ReadonlyArray<KoofrPlace>): TreeNode[] =>
  places.map(function toPlaceNode(place) {
    return {
      id: toKoofrNodeId({ mountId: place.id, path: "/" }),
      label: place.name,
      type: "folder",
      children: [],
    }
  })

const compareFoldersFirstThenByName = (left: KoofrFile, right: KoofrFile) => {
  if (left.type !== right.type) return left.type === "dir" ? -1 : 1

  return left.name.localeCompare(right.name)
}

export const toFileNodes = (
  folder: KoofrLocation,
  files: ReadonlyArray<KoofrFile>,
): TreeNode[] =>
  files
    .filter(isKoofrFolderOrSupportedFile)
    .toSorted(compareFoldersFirstThenByName)
    .map(function toFileNode(file) {
      return {
        id: toKoofrNodeId({
          mountId: folder.mountId,
          path: joinKoofrPath(folder.path, file.name),
        }),
        label: file.name,
        type: file.type === "dir" ? "folder" : "file",
        fileType: file.contentType,
        children: [],
      }
    })

const toTreeNode = (node: KoofrPickedTreeNode): TreeNode => ({
  id: toKoofrNodeId(node.location),
  label: node.name,
  type: node.type,
  children: node.children.map(toTreeNode),
})

/**
 * What a library sync covers, as the sync sends it. A picked folder has no
 * children yet, so it loads them when opened.
 */
export const toLocationsTreeNodes = (
  ...params: Parameters<typeof toKoofrPickedTree>
): TreeNode[] => toKoofrPickedTree(...params).map(toTreeNode)

const isAtOrUnderIgnoredItem = ({ path }: KoofrLocation) =>
  path
    .split("/")
    .some(
      (segment) => directiveParser.extractDirectivesFromName(segment).isIgnored,
    )

/**
 * Whether the stored directives of an item count: not when the item, or a
 * folder above it, has the ignore directive in its name, since the sync skips
 * everything under an ignored item.
 */
export const isKoofrDirectiveInEffect = (location: KoofrLocation) =>
  !isAtOrUnderIgnoredItem(location)

export const toKoofrLocationOfTarget = (
  target: ItemIdentity,
  connectorId: string,
): KoofrLocation | undefined => {
  const { mountId, filePath } = target
  const isItemOfConnector = target.connectorId === connectorId

  return isItemOfConnector && mountId !== undefined && filePath !== undefined
    ? { mountId, path: filePath }
    : undefined
}

export const toKoofrTarget = (
  { mountId, path }: KoofrLocation,
  connectorId: string,
) => toItemIdentity("koofr", { connectorId, mountId, filePath: path })
