const withoutTrailingSlashes = (path: string) => path.replace(/\/+$/, "")

const isInsideFolder = (path: string, folderPath: string) =>
  path.startsWith(`${folderPath}/`)

/**
 * The items that no other item of the list holds, each path once. An item
 * holds another when the path of the other is inside its own path. An item
 * without a path, or with an empty one, stays.
 */
export const toTopMostItems = <T>(
  items: ReadonlyArray<T>,
  toPath: (item: T) => string | undefined,
): T[] => {
  const paths = items.map(function toComparablePath(item) {
    const path = toPath(item)

    return path ? withoutTrailingSlashes(path) : undefined
  })

  return items.filter(function isHeldByNoOtherItem(_item, index) {
    const path = paths[index]

    if (path === undefined) return true

    const isListedEarlier = paths.slice(0, index).includes(path)
    const isInsideOtherItem = paths.some(function holdsPath(folderPath) {
      return folderPath !== undefined && isInsideFolder(path, folderPath)
    })

    return !isListedEarlier && !isInsideOtherItem
  })
}
