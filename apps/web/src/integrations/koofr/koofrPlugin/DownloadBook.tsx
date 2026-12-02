import { memo } from "react"
import {
  from,
  merge,
  mergeMap,
  takeUntil,
  throwIfEmpty,
  type Observable,
} from "rxjs"
import { useLiveRef, useMutation$ } from "reactjrx"
import { ObokuErrorCode, toKoofrLinkLocation } from "@oboku/shared"
import type { DownloadBookComponentProps } from "../../plugins/types"
import { useExtractConnectorData } from "../../../connectors/useExtractConnectorData"
import { CancelError } from "../../../errors/errors.shared"
import { useDownload } from "../../../http/useDownload"
import { fromAbortable } from "../../../common/rxjs/fromAbortable"
import { fromAbortSignal } from "../../../common/rxjs/fromAbortSignal"
import { useEffectWithUnmount$ } from "../../../common/rxjs/useEffectWithUnmount$"
import { scheduleDelayedEffect } from "../../../common/useDelayEffect"
import { downloadKoofrFile } from "./download"
import { toKoofrUserError } from "./errors"

export const DownloadBook = memo(function DownloadBook({
  link,
  onDownloadProgress,
  onError,
  onResolve,
  signal,
}: DownloadBookComponentProps<"koofr">) {
  const { mutateAsync: extractConnectorData } = useExtractConnectorData(
    { type: "koofr" },
    { meta: { suppressGlobalErrorToast: true } },
  )
  const { mutateAsync: downloadBlob } = useDownload({
    meta: { suppressGlobalErrorToast: true },
  })
  const onErrorRef = useLiveRef(onError)
  const { connectorId } = link.data
  const location = toKoofrLinkLocation(link.data)

  const { mutate: download } = useMutation$({
    mutationFn: function downloadWithConnector({
      connectorId: connectorIdParam,
      onUnmount$,
    }: {
      connectorId: string
      onUnmount$: Observable<void>
    }) {
      return from(extractConnectorData({ connectorId: connectorIdParam })).pipe(
        mergeMap(function downloadFromKoofr({ data: connector }) {
          return fromAbortable(function downloadUntilCancelled(downloadSignal) {
            return downloadKoofrFile({
              credentials: connector,
              location,
              download: downloadBlob,
              onDownloadProgress,
              signal: downloadSignal,
            })
          })
        }),
        takeUntil(merge(fromAbortSignal(signal), onUnmount$)),
        throwIfEmpty(function toCancelError() {
          return new CancelError()
        }),
      )
    },
    onSuccess: onResolve,
    onError: function reportDownloadError(error) {
      onError(toKoofrUserError(error))
    },
    meta: { suppressGlobalErrorToast: true },
  })

  useEffectWithUnmount$(
    function downloadOnceMounted(onUnmount$) {
      return scheduleDelayedEffect(function startDownload() {
        if (!connectorId) {
          onErrorRef.current(ObokuErrorCode.ERROR_LINK_INVALID)

          return
        }

        download({ connectorId, onUnmount$ })
      }, 1)
    },
    [connectorId, download, onErrorRef],
  )

  return null
})
