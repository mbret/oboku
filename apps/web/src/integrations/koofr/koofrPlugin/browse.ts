import {
  isFileSupported,
  joinKoofrPath,
  type KoofrFile,
  type KoofrLibrarySyncLocation,
  type KoofrLocation,
  type KoofrPlace,
  toKoofrChildPathsToward,
  toTopMostKoofrLocations,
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

const toNameOfPath = (path: string) => path.slice(path.lastIndexOf("/") + 1)

/**
 * The tree of the picks of a library sync: each pick under the folders that
 * lead to it from the root of its place, as the sync sends it. A picked
 * folder has no children yet, so it loads them when opened.
 */
export const toPickedTreeNodes = (
  places: ReadonlyArray<KoofrPlace>,
  picks: ReadonlyArray<KoofrLibrarySyncLocation>,
): TreeNode[] => {
  const topMostPicks = toTopMostKoofrLocations(picks)

  const toNode = (location: KoofrLocation, label: string): TreeNode => {
    const id = toKoofrNodeId(location)
    const picksOfPlace = topMostPicks.filter(
      (pick) => pick.mountId === location.mountId,
    )
    const pick = picksOfPlace.find((pick) => pick.path === location.path)

    if (pick) return { id, label, type: pick.type, children: [] }

    return {
      id,
      label,
      type: "folder",
      children: toKoofrChildPathsToward(
        location.path,
        picksOfPlace.map((pick) => pick.path),
      ).map(function toChildNode(path) {
        return toNode({ mountId: location.mountId, path }, toNameOfPath(path))
      }),
    }
  }

  return places
    .filter((place) => topMostPicks.some((pick) => pick.mountId === place.id))
    .map(function toPlaceNode(place) {
      return toNode({ mountId: place.id, path: "/" }, place.name)
    })
}
