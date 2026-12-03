import type { TagsDocType } from "@oboku/shared"
import { type Database, ensureDatabase, useDatabase } from "../rxdb"
import { map } from "rxjs"
import { type UseLiveQuery$Options, useLiveQuery$ } from "reactjrx"
import {
  createRxdbQueryDefaultOptions,
  createRxdbQueryKey,
  waitForDatabase,
} from "../queries/queryClient"
import type { DeepReadonlyObject, MangoQuery, MangoQuerySelector } from "rxdb"
import { useMutation } from "@tanstack/react-query"

export const useCreateTag = () => {
  const { db } = useDatabase()

  return useMutation({
    mutationFn: async ({ name }: { name: string }) =>
      ensureDatabase(db).tag.insertSafe({
        name,
        books: [],
        isProtected: false,
        createdAt: new Date().toISOString(),
        modifiedAt: null,
      }),
  })
}

export const useUpdateTag = () => {
  const { db } = useDatabase()

  return useMutation({
    mutationFn: async ({
      _id,
      ...rest
    }: Partial<TagsDocType> & Required<Pick<TagsDocType, "_id">>) =>
      ensureDatabase(db).tag.findOne(_id).incrementalPatch(rest),
  })
}

const observeTagIds = (
  db: Database,
  selector: MangoQuerySelector<TagsDocType> = {},
) =>
  db.tag.find({ selector }).$.pipe(
    map(function toTagIds(tags) {
      return tags.map(({ _id }) => _id)
    }),
  )

export const useTag = <TData = DeepReadonlyObject<TagsDocType> | null>(
  id?: string,
  options: Omit<
    UseLiveQuery$Options<
      DeepReadonlyObject<TagsDocType> | null,
      unknown,
      TData
    >,
    "queryKey" | "queryFn"
  > = {},
) => {
  const { db } = useDatabase()

  return useLiveQuery$<DeepReadonlyObject<TagsDocType> | null, unknown, TData>({
    ...createRxdbQueryDefaultOptions(),
    queryKey: createRxdbQueryKey(db, "tag", id),
    enabled: !!id,
    queryFn: db
      ? function observeTag() {
          return db.tag
            .findOne(id)
            .$.pipe(map((result) => result?.toJSON() ?? null))
        }
      : waitForDatabase,
    ...options,
  })
}

export const useTags = ({
  queryObj,
  ...options
}: {
  enabled?: boolean
  queryObj?: MangoQuery<TagsDocType> | undefined
} = {}) => {
  const { db } = useDatabase()

  return useLiveQuery$({
    ...createRxdbQueryDefaultOptions(),
    queryKey: createRxdbQueryKey(db, "tags", queryObj),
    queryFn: db
      ? function observeTags() {
          return db.tag
            .find(queryObj)
            .$.pipe(map((items) => items.map((item) => item.toJSON())))
        }
      : waitForDatabase,
    ...options,
  })
}

export const useTagIds = () => {
  const { db } = useDatabase()

  return useLiveQuery$({
    ...createRxdbQueryDefaultOptions(),
    queryKey: createRxdbQueryKey(db, "tagsIds"),
    queryFn: db
      ? function observeAllTagIds() {
          return observeTagIds(db)
        }
      : waitForDatabase,
  })
}

export const useBlurredTagIds = () => {
  const { db } = useDatabase()

  return useLiveQuery$({
    ...createRxdbQueryDefaultOptions(),
    queryKey: createRxdbQueryKey(db, "blurredTagIds"),
    queryFn: db
      ? function observeBlurredTagIds() {
          return observeTagIds(db, { isBlurEnabled: { $eq: true } })
        }
      : waitForDatabase,
  })
}

export const useProtectedTagIds = (options: { enabled?: boolean } = {}) => {
  const { db } = useDatabase()

  return useLiveQuery$({
    ...createRxdbQueryDefaultOptions(),
    queryKey: createRxdbQueryKey(db, "protectedTagIds"),
    queryFn: db
      ? function observeProtectedTagIds() {
          return observeTagIds(db, { isProtected: { $eq: true } })
        }
      : waitForDatabase,
    ...options,
  })
}
