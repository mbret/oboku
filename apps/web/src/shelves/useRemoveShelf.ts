import {
  directives,
  type ItemIdentity,
  type LibrarySyncDocType,
  toItemIdentity,
  toItemIdentityKey,
  upsertDirectivesByTarget,
  waitForAll,
} from "@oboku/shared"
import { type UseMutationOptions, useMutation } from "@tanstack/react-query"
import { ensureDatabase, useDatabase } from "../rxdb"

export type RemoveShelfVariables = {
  _id: string
  markFolderAsNotAShelf?: boolean
}

const withFolderAsNotAShelf = (
  librarySync: LibrarySyncDocType,
  folder: ItemIdentity,
): LibrarySyncDocType => {
  const folderKey = toItemIdentityKey(folder)
  const storedDirectives = librarySync.directives ?? []
  const folderEntry = storedDirectives.find(
    ({ target }) => toItemIdentityKey(target) === folderKey,
  )
  const folderDirectives = directives.toDirectives({
    ...directives.extractDirectives(folderEntry?.directives ?? []),
    isShelf: false,
    isNotAShelf: true,
  })

  return {
    ...librarySync,
    directives: upsertDirectivesByTarget(storedDirectives, [
      { target: folder, directives: folderDirectives },
    ]),
  }
}

export const useRemoveShelf = (options?: Pick<UseMutationOptions, "meta">) => {
  const { db } = useDatabase()

  return useMutation({
    ...options,
    mutationFn: async function removeShelf({
      _id,
      markFolderAsNotAShelf = false,
    }: RemoveShelfVariables) {
      const database = ensureDatabase(db)
      const document = await database.obokucollection.findOne(_id).exec()

      if (!document) throw new Error("no item")

      const { linkType, linkData } = document.toJSON()
      const folder =
        markFolderAsNotAShelf && linkType && linkData
          ? toItemIdentity(linkType, linkData)
          : undefined

      if (folder) {
        const librarySyncsById = await database.datasource
          .findByIds([...(document.librarySyncIds ?? [])])
          .exec()

        await waitForAll(
          Array.from(
            librarySyncsById.values(),
            function markFolderAsNotAShelfIn(librarySync) {
              return librarySync.incrementalModify(
                function withShelfFolderAsNotAShelf(stored) {
                  return withFolderAsNotAShelf(stored, folder)
                },
              )
            },
          ),
        )
      }

      return document.remove()
    },
  })
}
