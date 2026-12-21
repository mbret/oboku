import { t } from "@lingui/core/macro"
import { catchError, defer, of } from "rxjs"
import type { UseMutation$Options } from "reactjrx"
import { getGsiOrThrow, gsiSignal } from "../../gsi"
import { gapiSignal, getGapiOrThrow, useLoadGapi } from "./gapi"
import { showDialog } from "../../../../common/dialogs/createDialog"
import { useCallback } from "react"

/** Whether `getGoogleScripts` gives the scripts, rather than a dialog that asks to load them again. */
export const areGoogleScriptsLoaded = () =>
  !!gsiSignal.getValue().gsi && !!gapiSignal.getValue().gapi

export const useGoogleScripts = (
  options?: Pick<UseMutation$Options<unknown>, "meta">,
) => {
  const { mutate: loadGapi } = useLoadGapi(options)

  const getGoogleScripts = useCallback(
    () =>
      defer(function readLoadedScripts() {
        return of({ gsi: getGsiOrThrow(), gapi: getGapiOrThrow() })
      }).pipe(
        catchError(function reportScriptsNotLoaded(error) {
          showDialog({
            title: t`Script error`,
            message: t`One or several required Google scripts has not been loaded yet. If the problem persist visit the Google Drive integration page to try reloading them.`,
          })

          loadGapi()

          throw error
        }),
      ),
    [loadGapi],
  )

  return { getGoogleScripts }
}
