import { t } from "@lingui/core/macro"
import { memo } from "react"
import {
  catchError,
  from,
  merge,
  of,
  switchMap,
  takeUntil,
  throwIfEmpty,
  type Observable,
} from "rxjs"
import { useMutation$ } from "reactjrx"
import type { UpsertFileComponent } from "../../plugins/types"
import { CancelError } from "../../../errors/errors.shared"
import { Logger } from "../../../debug/logger.shared"
import { notify } from "../../../notifications/toasts"
import { fromAbortSignal } from "../../../common/rxjs/fromAbortSignal"
import { useEffectWithUnmount$ } from "../../../common/rxjs/useEffectWithUnmount$"
import { useRequestPopupDialog } from "../../plugins/useRequestPopupDialog"
import { useGoogleScripts } from "./lib/scripts"
import { useRequestToken } from "./lib/useRequestToken"
import { useRequestFilesAccess } from "./lib/useRequestFilesAccess"
import { pruneDriveFileRevisions } from "./lib/pruneDriveFileRevisions"
import { GOOGLE_DRIVE_FILE_SCOPES, PLUGIN_NAME } from "./lib/constants"
import { updateDriveFileMedia } from "./lib/updateDriveFileMedia"
import { scheduleDelayedEffect } from "../../../common/useDelayEffect"

// `requestFilesAccess` is required: without the picker-token scope
// for this fileId Drive returns 401/403 even with a valid OAuth token.
export const UpsertFile: UpsertFileComponent<"DRIVE"> = memo(
  function GoogleUpsertFile({
    link,
    file,
    contentType,
    onError,
    onProgress,
    onSuccess,
    signal,
  }) {
    const requestPopup = useRequestPopupDialog(PLUGIN_NAME)
    const { getGoogleScripts } = useGoogleScripts()
    const { requestToken } = useRequestToken({ requestPopup })
    const requestFilesAccess = useRequestFilesAccess({ requestPopup })

    const { mutate: upsert } = useMutation$({
      mutationFn: ({
        onUnmount$,
        signal,
      }: {
        onUnmount$: Observable<void>
        signal: AbortSignal
      }) => {
        const fileId = link.data.fileId

        return getGoogleScripts().pipe(
          switchMap(({ gapi: gapiInstance }) =>
            requestFilesAccess(gapiInstance, [fileId]).pipe(
              switchMap(() =>
                requestToken({ scope: GOOGLE_DRIVE_FILE_SCOPES }),
              ),
              switchMap((accessToken) =>
                updateDriveFileMedia({
                  fileId,
                  file,
                  accessToken: accessToken.access_token,
                  contentType,
                  onProgress,
                }),
              ),
              switchMap(({ headRevisionId }) =>
                from(
                  pruneDriveFileRevisions(gapiInstance, {
                    fileId,
                    headRevisionId,
                  }),
                ).pipe(
                  /**
                   * The file is already replaced at this point, and retrying
                   * the upload would only add another revision to prune.
                   */
                  catchError(function warnAboutUnprunedHistory(error) {
                    Logger.error("Failed to prune drive file revisions", error)

                    notify({
                      title: t`Version history kept`,
                      description: t`The file was replaced but ${PLUGIN_NAME} could not delete every previous version. They keep using storage until ${PLUGIN_NAME} purges them.`,
                      severity: "warning",
                    })

                    return of(null)
                  }),
                ),
              ),
            ),
          ),
          takeUntil(merge(fromAbortSignal(signal), onUnmount$)),
          throwIfEmpty(() => new CancelError()),
        )
      },
      onSuccess: () => onSuccess(),
      onError: (error) => onError(error),
    })

    useEffectWithUnmount$(
      (onUnmount$) =>
        scheduleDelayedEffect(() => upsert({ onUnmount$, signal }), 1),
      [upsert, signal],
    )

    return null
  },
)
