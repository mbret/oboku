import {
  isFileSupported,
  joinKoofrPath,
  type KoofrFile,
  type KoofrLocation,
  type KoofrPlace,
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
