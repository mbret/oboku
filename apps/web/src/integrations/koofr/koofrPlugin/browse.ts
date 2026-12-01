import {
  directives as directiveParser,
  isFileSupported,
  joinKoofrPath,
  type KoofrLibrarySyncDirectives,
  type KoofrFile,
  type KoofrLocation,
  type KoofrPickedTreeNode,
  type KoofrPlace,
  toKoofrPickedTree,
} from "@oboku/shared"
import type { TreeNode } from "../../../common/FileTreeView"

/** Place ids are UUIDs, so the first `:` of a node id ends the place id. */
export const toKoofrNodeId = ({ mountId, path }: KoofrLocation) =>
  `${mountId}:${path}`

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
    .filter(function isFolderOrSupportedFile(file) {
      return (
        file.type === "dir" ||
        isFileSupported({ name: file.name, mimeType: file.contentType })
      )
    })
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

/** The ids of the folders above a node, from the root of its place. */
export const toKoofrAncestorIds = (nodeId: string) => {
  const { mountId, path } = toKoofrLocation(nodeId)
  const segments = path.split("/").filter(Boolean)

  return segments.map(function toAncestorId(_segment, index) {
    return toKoofrNodeId({
      mountId,
      path: `/${segments.slice(0, index).join("/")}`,
    })
  })
}

const isInsideOrSameKoofrLocation = (
  location: KoofrLocation,
  folder: KoofrLocation,
) =>
  location.mountId === folder.mountId &&
  (folder.path === "/" ||
    location.path === folder.path ||
    location.path.startsWith(`${folder.path}/`))

const isUnderIgnoredFolder = ({ path }: KoofrLocation) =>
  path
    .split("/")
    .some(
      (segment) => directiveParser.extractDirectivesFromName(segment).isIgnored,
    )

/**
 * The stored directives of the items that a library sync covers: those in,
 * at or above a pick, or anywhere with Everything, and not under an ignored
 * folder. The others stay stored, but count for nothing.
 */
export const toCoveredKoofrDirectives = (
  storedDirectives: ReadonlyArray<KoofrLibrarySyncDirectives>,
  {
    everything,
    picks,
  }: { everything: boolean; picks: ReadonlyArray<KoofrLocation> },
) =>
  storedDirectives.filter(function isCovered(stored) {
    const isPickedOrNearPick =
      everything ||
      picks.some(
        (pick) =>
          isInsideOrSameKoofrLocation(stored, pick) ||
          isInsideOrSameKoofrLocation(pick, stored),
      )

    return isPickedOrNearPick && !isUnderIgnoredFolder(stored)
  })
