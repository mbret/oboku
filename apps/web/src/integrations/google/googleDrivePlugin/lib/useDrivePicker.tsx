import { useRequestToken } from "./useRequestToken"
import { finalize, from, switchMap } from "rxjs"
import { useGoogleScripts } from "./scripts"
import { READER_ACCEPTED_MIME_TYPES } from "@oboku/shared"
import { useConfig } from "../../../../config/useConfig"
import { GOOGLE_DRIVE_FILE_SCOPES } from "./constants"

export type DrivePickerOptions = {
  select?: "file" | "folder"
  fileIds?: readonly string[]
  multiSelect?: boolean
}

export const useDrivePicker = ({
  requestPopup,
  scope = GOOGLE_DRIVE_FILE_SCOPES,
}: {
  requestPopup: () => Promise<boolean>
  scope?: string[]
}) => {
  const { data: config } = useConfig()
  const { requestToken } = useRequestToken({ requestPopup })
  const { getGoogleScripts } = useGoogleScripts()

  const pick = ({ select, fileIds, multiSelect = true }: DrivePickerOptions) =>
    getGoogleScripts().pipe(
      switchMap(({ gsi }) => {
        return requestToken({
          scope,
        }).pipe(
          switchMap((accessToken) => {
            let picker: google.picker.Picker

            return from(
              new Promise<google.picker.ResponseObject>((resolve) => {
                const docView = new google.picker.DocsView()
                  .setIncludeFolders(true)
                  .setMimeTypes(READER_ACCEPTED_MIME_TYPES.join(","))
                  .setMode(gsi.picker.DocsViewMode.LIST)

                if (select === "folder" || !select) {
                  docView.setSelectFolderEnabled(true)
                }

                if (fileIds?.length) {
                  docView.setFileIds(fileIds.join(","))
                }

                const pickerBuilder = new gsi.picker.PickerBuilder()
                  .addView(docView)
                  .setOAuthToken(accessToken.access_token)
                  .setDeveloperKey(config?.GOOGLE_API_KEY ?? "")
                  .setAppId(config?.GOOGLE_APP_ID ?? "")
                  .setCallback((data) => {
                    // type is broken and does not have loaded https://developers.google.com/picker/docs/reference#action
                    if (
                      data.action === gsi.picker.Action.CANCEL ||
                      data.action === gsi.picker.Action.PICKED
                    ) {
                      resolve(data)
                    }
                  })

                if (multiSelect) {
                  pickerBuilder.enableFeature(
                    gsi.picker.Feature.MULTISELECT_ENABLED,
                  )
                }

                picker = pickerBuilder.build()

                picker.setVisible(true)
              }),
            ).pipe(
              finalize(() => {
                picker.dispose()
              }),
            )
          }),
        )
      }),
    )

  return {
    pick,
  }
}
