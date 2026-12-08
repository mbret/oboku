import {
  isDropboxPathNotFound,
  ObokuErrorCode,
  ObokuSharedError,
} from "@oboku/shared"
import { memo } from "react"
import { Dropbox } from "dropbox"
import {
  catchError,
  defer,
  from,
  map,
  merge,
  mergeMap,
  takeUntil,
  throwIfEmpty,
  type Observable,
} from "rxjs"
import type { DownloadBookComponentProps } from "../../plugins/types"
import { authUser } from "./lib/auth"
import { CancelError } from "../../../errors/errors.shared"
import { fromAbortSignal } from "../../../common/rxjs/fromAbortSignal"
import { useEffectWithUnmount$ } from "../../../common/rxjs/useEffectWithUnmount$"
import { scheduleDelayedEffect } from "../../../common/useDelayEffect"
import { useRequestPopupDialog } from "../../plugins/useRequestPopupDialog"
import { PLUGIN_NAME } from "./constants"
import { useMutation$ } from "reactjrx"
import { useConfig } from "../../../config/useConfig"

export const DownloadBook = memo(function DownloadBook({
  link,
  onError,
  onResolve,
  signal,
}: DownloadBookComponentProps<"dropbox">) {
  const { data: config } = useConfig()
  const requestPopup = useRequestPopupDialog(PLUGIN_NAME)
  const { mutate: download } = useMutation$({
    mutationFn: ({ onUnmount$ }: { onUnmount$: Observable<void> }) =>
      defer(() =>
        from(authUser({ requestPopup, clientId: config?.DROPBOX_CLIENT_ID })),
      ).pipe(
        mergeMap((auth) => {
          const dropbox = new Dropbox({ auth })

          return from(
            dropbox.filesDownload({
              path: link.data.fileId,
            }),
          ).pipe(
            catchError(function rethrowMissingPathAsNotFound(error) {
              if (isDropboxPathNotFound(error)) {
                throw new ObokuSharedError(
                  ObokuErrorCode.ERROR_RESOURCE_NOT_FOUND,
                  error,
                )
              }

              throw error
            }),
          )
        }),
        map(({ result }) => {
          if (!("fileBlob" in result) || !result.fileBlob) {
            throw new Error("missing file blob")
          }

          return {
            // The SDK types browser downloads as its own DropboxFileBlob
            // stand-in, which lags the DOM Blob interface (missing bytes());
            // at runtime it is an actual Blob.
            data: result.fileBlob as Blob,
            fileName: result.name,
          }
        }),
        takeUntil(merge(fromAbortSignal(signal), onUnmount$)),
        throwIfEmpty(() => new CancelError()),
      ),
    onSuccess: onResolve,
    onError,
    meta: { suppressGlobalErrorToast: true },
  })

  useEffectWithUnmount$(
    (onUnmount$) => scheduleDelayedEffect(() => download({ onUnmount$ }), 1),
    [download],
  )

  return null
})
