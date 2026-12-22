import { plural, t } from "@lingui/core/macro"
import { getLatestDatabase } from "../rxdb/RxDbProvider"
import {
  catchError,
  combineLatest,
  delay,
  from,
  map,
  mergeMap,
  of,
  tap,
} from "rxjs"
import { reloadPage } from "../common/browser"
import { lock } from "../common/locks/utils"
import { useWithAuthorization } from "../auth/AuthorizeActionDialog"
import { Logger } from "../debug/logger.shared"
import { showDialog } from "../common/dialogs/createDialog"
import { fromCreateDialog } from "../common/dialogs/fromCreateDialog"
import { CancelError } from "../errors/errors.shared"
import { useMutation$ } from "reactjrx"

export const useRemoveAllContents = () => {
  const withAuthorization = useWithAuthorization()

  return useMutation$({
    mutationFn: () =>
      getLatestDatabase().pipe(
        mergeMap((db) =>
          combineLatest([
            of(db),
            from(db.book.count().exec()),
            from(db.obokucollection.count().exec()),
            from(db.tag.count().exec()),
            from(db.datasource.count().exec()),
          ]),
        ),
        mergeMap(([database, bookCount, shelfCount, tagCount]) => {
          const confirmed$ = fromCreateDialog({
            title: t`Account reset`,
            message: t`This action will remove all of your content (except library syncs). Here is a breakdown of everything that will be removed: ${plural(
              bookCount,
              { one: "# book", other: "# books" },
            )}, ${plural(shelfCount, {
              one: "# shelf",
              other: "# shelves",
            })}, ${plural(tagCount, {
              one: "# tag",
              other: "# tags",
            })}. This operation can take a long time and you NEED to be connected to internet`,
            dismissible: true,
            cancellable: true,
          })

          return confirmed$.pipe(
            withAuthorization,
            map(() => lock()),
            mergeMap((releaseLock) =>
              of(null).pipe(
                mergeMap(() => {
                  Logger.info("Removing books")

                  return from(database.book.find().incrementalRemove())
                }),
                mergeMap(() => {
                  Logger.info("Removing shelves")

                  return from(
                    database.obokucollection.find().incrementalRemove(),
                  )
                }),
                mergeMap(() => {
                  Logger.info("Removing book files")

                  return from(database.link.find().incrementalRemove())
                }),
                mergeMap(() => {
                  Logger.info("Removing tags")

                  return from(database.tag.find().incrementalRemove())
                }),
                mergeMap(function removeAnnotations() {
                  Logger.info("Removing annotations")

                  return from(database.annotation.find().incrementalRemove())
                }),
                delay(3000), // make sure sync get enough time to finish
                catchError((e) => {
                  releaseLock()

                  throw e
                }),
              ),
            ),
          )
        }),
        tap(reloadPage),
        catchError((e) => {
          if (e instanceof CancelError) return of(null)

          Logger.error(e)

          showDialog({
            title: t`Something went wrong!`,
            message: t`Something went wrong during the process. No need to panic since you already wanted to destroy everything anyway. If everything is gone, you should not worry too much, if you still have contents, try to do it again`,
          })

          throw e
        }),
      ),
  })
}
