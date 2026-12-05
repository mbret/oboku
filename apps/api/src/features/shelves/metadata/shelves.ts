import { atomicUpdate } from "../../../couch/dbHelpers.js"
import type { ShelfDocType } from "@oboku/shared"
import type nano from "nano"
import { from } from "rxjs"

export const markShelfAsFetching = ({
  db,
  shelfId,
}: {
  db: nano.DocumentScope<unknown>
  shelfId: string
}) =>
  from(
    atomicUpdate(db, "obokucollection", shelfId, (old) => {
      const wasAlreadyInitialized =
        old.metadataUpdateStatus === "fetching" && old.lastMetadataStartedAt

      if (wasAlreadyInitialized) return old

      return {
        ...old,
        metadataUpdateStatus: "fetching" as const,
        lastMetadataStartedAt: new Date().toISOString(),
      }
    }),
  )

export const markShelfAsIdle = ({
  db,
  shelfId,
}: {
  db: nano.DocumentScope<unknown>
  shelfId: string
}) =>
  from(
    atomicUpdate(db, "obokucollection", shelfId, (old) => {
      return {
        ...old,
        metadataUpdateStatus: "idle" as const,
      }
    }),
  )

export const markShelfAsError = ({
  db,
  shelfId,
}: {
  db: nano.DocumentScope<unknown>
  shelfId: string
}) =>
  from(
    atomicUpdate(
      db,
      "obokucollection",
      shelfId,
      (old) =>
        ({
          ...old,
          metadataUpdateStatus: "idle",
          lastMetadataUpdateError: "unknown",
        }) satisfies ShelfDocType,
    ),
  )
