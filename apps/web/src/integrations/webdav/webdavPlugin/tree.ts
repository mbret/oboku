import { isFileSupported, type WebdavDirectoryItemDto } from "@oboku/shared"
import type { TreeNode } from "../../../common/FileTreeView"

const compareFoldersFirstThenByName = (
  left: WebdavDirectoryItemDto,
  right: WebdavDirectoryItemDto,
) => {
  if (left.type !== right.type) return left.type === "directory" ? -1 : 1

  return left.basename.localeCompare(right.basename)
}

/**
 * A node's id is the path of its item from the WebDAV URL, as a book file and
 * a library sync store it.
 */
export const toWebdavNodes = (
  items: ReadonlyArray<WebdavDirectoryItemDto>,
): TreeNode[] =>
  items
    .filter(function isFolderOrSupportedFile(item) {
      return (
        item.type === "directory" ||
        isFileSupported({ name: item.basename, mimeType: item.mime })
      )
    })
    .toSorted(compareFoldersFirstThenByName)
    .map(function toNode(item) {
      return {
        id: item.filename,
        label: item.basename,
        type: item.type === "directory" ? "folder" : "file",
        fileType: item.mime,
        etag: item.etag,
        children: [],
      }
    })
