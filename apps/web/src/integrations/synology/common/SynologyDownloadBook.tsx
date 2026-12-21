import { t } from "@lingui/core/macro"
import {
  from,
  merge,
  takeUntil,
  tap,
  throwIfEmpty,
  type Observable,
} from "rxjs"
import { ObokuErrorCode } from "@oboku/shared"
import { CancelError } from "../../../errors/errors.shared"
import { fromAbortSignal } from "../../../common/rxjs/fromAbortSignal"
import { useEffectWithUnmount$ } from "../../../common/rxjs/useEffectWithUnmount$"
import { scheduleDelayedEffect } from "../../../common/useDelayEffect"
import type {
  DownloadBookComponentProps,
  DownloadBookResult,
} from "../../plugins/types"
import { useLiveRef, useMutation$ } from "reactjrx"
import {
  type SynologySessionSource,
  useWithSynologySession,
} from "./useWithSynologySession"
import type { SynologyConnectorSession } from "./client"
import { isSynologySessionError } from "./errors"
import { type HttpApiClientWeb, useHttpClientApi } from "../../../http"
import { type Download, useDownload } from "../../../http/useDownload"

type SynologyLinkData = { connectorId?: string }

type SynologyDownloadBookProps<TLinkData extends SynologyLinkData> = Omit<
  DownloadBookComponentProps,
  "link"
> & {
  link: { data: TLinkData }
  /** The name of the source, as the error messages show it. */
  name: string
  sessionSource: SynologySessionSource
  downloadBlob: (params: {
    download: Download
    httpClientApi: HttpApiClientWeb
    linkData: TLinkData
    onDownloadProgress: (progress: number) => void
    session: SynologyConnectorSession
    signal: AbortSignal
  }) => Promise<DownloadBookResult>
}

/**
 * Downloads the file of a book from a Synology source: it reads the file with
 * `downloadBlob`, in the session of the connector of the book.
 */
export function SynologyDownloadBook<TLinkData extends SynologyLinkData>({
  link,
  name,
  sessionSource,
  downloadBlob,
  onDownloadProgress,
  onError,
  onResolve,
  signal,
}: SynologyDownloadBookProps<TLinkData>) {
  const withSynologySession = useWithSynologySession(sessionSource, {
    meta: { suppressGlobalErrorToast: true },
  })
  const httpClientApi = useHttpClientApi()
  const { mutateAsync: download } = useDownload({
    meta: { suppressGlobalErrorToast: true },
  })
  const onErrorRef = useLiveRef(onError)
  const connectorId = link.data.connectorId

  const { mutate: downloadBook } = useMutation$({
    mutationFn: function downloadBookBlob({
      connectorId: connectorIdParam,
      onUnmount$,
    }: {
      connectorId: string
      onUnmount$: Observable<void>
    }) {
      const abortController = new AbortController()

      const cancel$ = merge(fromAbortSignal(signal), onUnmount$).pipe(
        tap(function abortDownload() {
          abortController.abort()
        }),
      )

      return from(
        withSynologySession(
          connectorIdParam,
          function downloadWithSession(session: SynologyConnectorSession) {
            abortController.signal.throwIfAborted()

            return downloadBlob({
              download,
              httpClientApi,
              linkData: link.data,
              onDownloadProgress,
              session,
              signal: abortController.signal,
            })
          },
        ),
      ).pipe(
        takeUntil(cancel$),
        throwIfEmpty(function toCancelError() {
          return new CancelError()
        }),
      )
    },
    onSuccess: onResolve,
    onError: function reportDownloadError(error) {
      if (error instanceof CancelError) {
        onError(error)

        return
      }

      if (isSynologySessionError(error)) {
        onError(
          new Error(
            t`${name} denied the download. The selected connector may need to be updated.`,
          ),
        )

        return
      }

      onError(error)
    },
    meta: { suppressGlobalErrorToast: true },
  })

  useEffectWithUnmount$(
    function downloadOnceMounted(onUnmount$) {
      return scheduleDelayedEffect(function downloadWithConnector() {
        if (!connectorId) {
          onErrorRef.current(ObokuErrorCode.ERROR_LINK_INVALID)

          return
        }

        downloadBook({ connectorId, onUnmount$ })
      }, 1)
    },
    [connectorId, downloadBook, onErrorRef],
  )

  return null
}
