import { skipToken } from "@tanstack/react-query"
import { plugins } from "../integrations/plugins/configure"
import { useLiveQuery$ } from "reactjrx"
import type { LinkDocType } from "@oboku/shared"
import type { DeepReadonlyObject } from "rxdb"
import {
  createRxdbQueryDefaultOptions,
  createRxdbQueryKey,
  type RxdbQueryOptions,
} from "../queries/queryClient"
import { useDatabase } from "../rxdb/RxDbProvider"
import { map } from "rxjs"
import type { Database } from "../rxdb"
import { isRemovableFromSource } from "./isRemovableFromSource"

export const createLinkQueryOptions = ({
  db,
  id,
}: {
  db: Database | undefined
  id?: string
}): RxdbQueryOptions<DeepReadonlyObject<LinkDocType> | null> & {
  enabled: boolean
} => ({
  ...createRxdbQueryDefaultOptions(),
  queryKey: createRxdbQueryKey(db, "get", "single", "link", id),
  enabled: !!id,
  queryFn: db
    ? function observeLink() {
        return db.collections.link
          .findOne({
            selector: {
              _id: id,
            },
          })
          .$.pipe(map((entry) => entry?.toJSON() ?? null))
      }
    : skipToken,
})

export const useLink = ({ id }: { id?: string }) => {
  const { db } = useDatabase()

  return useLiveQuery$(createLinkQueryOptions({ db, id }))
}

export const getLinkStateAsync = async ({
  db,
  linkId,
}: {
  linkId: string
  db: Database
}) => {
  const link = await db.link
    .findOne({
      selector: {
        _id: linkId,
      },
    })
    .exec()

  const jsonLink = link?.toJSON()

  if (!jsonLink) return undefined

  const linkPlugin = plugins.find((plugin) => plugin.type === jsonLink.type)

  return {
    ...jsonLink,
    isSynchronizable: !!linkPlugin?.canSynchronize,
    isRemovableFromSource: isRemovableFromSource({ link: jsonLink }),
  }
}
