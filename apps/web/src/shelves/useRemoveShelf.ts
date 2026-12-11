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
  storeNotShelfDirective?: boolean
}

const withNotShelfDirective = (
  librarySync: LibrarySyncDocType,
  shelfItemIdentity: ItemIdentity,
): LibrarySyncDocType => {
  const shelfItemKey = toItemIdentityKey(shelfItemIdentity)
  const storedDirectives = librarySync.directives ?? []
  const shelfItemEntry = storedDirectives.find(
    ({ target }) => toItemIdentityKey(target) === shelfItemKey,
  )
  const shelfItemDirectives = directives.toDirectives({
    ...directives.extractDirectives(shelfItemEntry?.directives ?? []),
    isShelf: false,
    isNotAShelf: true,
  })

  return {
    ...librarySync,
    directives: upsertDirectivesByTarget(storedDirectives, [
      { target: shelfItemIdentity, directives: shelfItemDirectives },
    ]),
  }
}

export const useRemoveShelf = (options?: Pick<UseMutationOptions, "meta">) => {
  const { db } = useDatabase()

  return useMutation({
    ...options,
    mutationFn: async function removeShelf({
      _id,
      storeNotShelfDirective = false,
    }: RemoveShelfVariables) {
      const database = ensureDatabase(db)
      const document = await database.obokucollection.findOne(_id).exec()

      if (!document) throw new Error("no item")

      const { linkType, linkData } = document.toJSON()
      const shelfItemIdentity =
        storeNotShelfDirective && linkType && linkData
          ? toItemIdentity(linkType, linkData)
          : undefined

      if (shelfItemIdentity) {
        const librarySyncsById = await database.datasource
          .findByIds([...(document.librarySyncIds ?? [])])
          .exec()

        await waitForAll(
          Array.from(
            librarySyncsById.values(),
            function storeNotShelfDirectiveIn(librarySync) {
              return librarySync.incrementalModify(
                function addNotShelfDirective(stored) {
                  return withNotShelfDirective(stored, shelfItemIdentity)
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
