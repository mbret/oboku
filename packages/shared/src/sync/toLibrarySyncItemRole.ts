import { extractDirectivesFromName } from "../directives"
import type { SynchronizeAbleItem } from "./types"

/**
 * What an item of a library sync becomes in the library:
 * - `collection`: a folder with no collection above it, unless its name holds
 *   the `no_collection` directive.
 * - `folder`: any other folder. Its books join the collection above it, if
 *   there is one.
 * - `book`: a file.
 * - `ignored`: an item whose name holds the `ignore` directive. Nothing under
 *   it is synced.
 */
export type LibrarySyncItemRole = "collection" | "folder" | "book" | "ignored"

export const toLibrarySyncItemRole = ({
  name,
  type,
  hasCollectionAsParent,
}: {
  name: string
  type: SynchronizeAbleItem["type"]
  hasCollectionAsParent: boolean
}): LibrarySyncItemRole => {
  const { isIgnored, isNotACollection } = extractDirectivesFromName(name)

  if (isIgnored) return "ignored"

  if (type === "file") return "book"

  const isCollection = !hasCollectionAsParent && !isNotACollection

  return isCollection ? "collection" : "folder"
}
