import type { Annotation } from "@prose-reader/enhancer-annotations"
import { skipToken } from "@tanstack/react-query"
import { useLiveQuery$ } from "reactjrx"
import { map } from "rxjs"
import {
  createRxdbQueryDefaultOptions,
  createRxdbQueryKey,
} from "../queries/queryClient"
import type { RxdbAnnotationDocType } from "../rxdb/collections/annotation"
import { useDatabase } from "../rxdb/RxDbProvider"

const toAnnotation = (
  document: Pick<
    RxdbAnnotationDocType,
    "_id" | "cfi" | "highlightedText" | "highlightColor" | "notes"
  >,
): Annotation => ({
  id: document._id,
  cfi: document.cfi,
  highlightedText: document.highlightedText ?? undefined,
  highlightColor: document.highlightColor ?? undefined,
  notes: document.notes ?? undefined,
})

/**
 * The list keeps its identity while no annotation of the book changes:
 * react-reader draws the highlights again for each new one.
 */
export const useAnnotations = ({
  bookId,
  enabled,
}: {
  bookId: string
  enabled: boolean
}) => {
  const { db } = useDatabase()

  return useLiveQuery$({
    ...createRxdbQueryDefaultOptions(),
    queryKey: createRxdbQueryKey(db, "annotations", { bookId }),
    enabled,
    queryFn: db
      ? function observeAnnotationsOfBook() {
          return db.annotation
            .find({
              selector: { bookId },
              sort: [{ createdAt: "asc" }],
            })
            .$.pipe(
              map(function toAnnotationsOfBook(documents) {
                return documents.map(toAnnotation)
              }),
            )
        }
      : skipToken,
  })
}
