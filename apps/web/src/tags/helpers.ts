import type { TagsDocType } from "@oboku/shared"
import { type Database, ensureDatabase, useDatabase } from "../rxdb"
import { map } from "rxjs"
import { type UseLiveQuery$Options, useLiveQuery$ } from "reactjrx"
import {
  createRxdbQueryDefaultOptions,
  createRxdbQueryKey,
} from "../queries/queryClient"
import type { DeepReadonlyObject, MangoQuery } from "rxdb"
import { skipToken, useMutation } from "@tanstack/react-query"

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
  isIncluded: (tag: DeepReadonlyObject<TagsDocType>) => boolean,
) =>
  db.tag.find({}).$.pipe(
    map(function toIncludedTagIds(tags) {
      return tags
        .map((tag) => tag.toJSON())
        .filter(isIncluded)
        .map(({ _id }) => _id)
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
      : skipToken,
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
      : skipToken,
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
          return observeTagIds(db, () => true)
        }
      : skipToken,
  })
}

export const useBlurredTagIds = () => {
  const { db } = useDatabase()

  return useLiveQuery$({
    ...createRxdbQueryDefaultOptions(),
    queryKey: createRxdbQueryKey(db, "blurredTagIds"),
    queryFn: db
      ? function observeBlurredTagIds() {
          return observeTagIds(db, ({ isBlurEnabled }) => !!isBlurEnabled)
        }
      : skipToken,
  })
}

export const useProtectedTagIds = (options: { enabled?: boolean } = {}) => {
  const { db } = useDatabase()

  return useLiveQuery$({
    ...createRxdbQueryDefaultOptions(),
    queryKey: createRxdbQueryKey(db, "protectedTagIds"),
    queryFn: db
      ? function observeProtectedTagIds() {
          return observeTagIds(db, ({ isProtected }) => isProtected)
        }
      : skipToken,
    ...options,
  })
}
