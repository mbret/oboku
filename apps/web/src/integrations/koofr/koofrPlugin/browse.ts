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

const toAncestorLocations = ({ mountId, path }: KoofrLocation) => {
  const segments = path.split("/").filter(Boolean)

  return segments.map(function toAncestorLocation(_segment, index) {
    return { mountId, path: `/${segments.slice(0, index).join("/")}` }
  })
}

/** The directives that a Koofr library sync stores, as its tree view reads them. */
export const toTreeViewDirectives = (
  storedDirectives: ReadonlyArray<KoofrLibrarySyncDirectives>,
) => ({
  byId: new Map(
    storedDirectives.map(function toDirectivesEntry({
      directives,
      ...location
    }) {
      return [toKoofrNodeId(location), directives]
    }),
  ),
  idsHoldingRoot: new Set(
    storedDirectives
      .filter(
        ({ directives }) =>
          directiveParser.extractDirectives(directives).isRoot,
      )
      .flatMap((location) => toAncestorLocations(location).map(toKoofrNodeId)),
  ),
})
