import { skipToken } from "@tanstack/react-query"
import { useLiveQuery$ } from "reactjrx"
import {
  createRxdbQueryDefaultOptions,
  createRxdbQueryKey,
} from "../queries/queryClient"
import { map, of } from "rxjs"
import { useDatabase } from "../rxdb/RxDbProvider"
import { createEmptyShelf } from "./dbHelpers"
import { useConfig } from "../config/useConfig"

export const useShelf = ({
  id,
  enabled = true,
}: {
  id?: string
  enabled?: boolean
}) => {
  const { db } = useDatabase()
  const { data: config } = useConfig()
  const isEmptyShelf = !!id && id === config?.SHELF_EMPTY_ID

  return useLiveQuery$({
    ...createRxdbQueryDefaultOptions(),
    queryKey: createRxdbQueryKey(db, "shelf", id, { isEmptyShelf }),
    enabled: !!id && !!enabled,
    queryFn: db
      ? function observeShelf() {
          if (isEmptyShelf) return of(createEmptyShelf(id))

          return db.obokucollection
            .findOne({
              selector: {
                _id: id,
              },
            })
            .$.pipe(map((shelf) => shelf?.toJSON() ?? null))
        }
      : skipToken,
  })
}
