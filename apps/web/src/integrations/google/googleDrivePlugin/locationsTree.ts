import { t } from "@lingui/core/macro"
import { toItemIdentity } from "@oboku/shared"
import { firstValueFrom, takeUntil } from "rxjs"
import { buildTree, type TreeItem } from "../../../common/FileTreeView"
import { useUnmountSubject } from "../../../common/rxjs/useUnmountSubject"
import { useConfig } from "../../../config/useConfig"
import { CancelError } from "../../../errors/errors.shared"
import type {
  LocationsTreePlugin,
  LocationWithItem,
} from "../../plugins/common/locationsTreePlugin"
import type { LibrarySyncConnection } from "../../plugins/common/useLibrarySyncSession"
import { useRequestPopupDialog } from "../../plugins/useRequestPopupDialog"
import { googleAccessTokenSignal } from "../auth"
import { GOOGLE_DRIVE_FILE_SCOPES, PLUGIN_NAME } from "./lib/constants"
import {
  isTemporaryGoogleDriveError,
  toGoogleDriveUserError,
} from "./lib/errors"
import { areGoogleScriptsLoaded, useGoogleScripts } from "./lib/scripts"
import { type DrivePickerOptions, useDrivePicker } from "./lib/useDrivePicker"
import { isDriveResponseError } from "./lib/useDriveFilesGet"
import {
  isGoogleAccessTokenReusable,
  useRequestToken,
} from "./lib/useRequestToken"
import { isFolder } from "./lib/utils"

type DriveFile = gapi.client.drive.File

type GoogleDriveSession = {
  gapi: typeof gapi
  /**
   * Rejects with a `CancelError` when the user cancels the Google Picker, or
   * when the form closes.
   */
  pick: (options: DrivePickerOptions) => Promise<google.picker.ResponseObject>
}

/**
 * The connection to Google Drive: Google's scripts and a Drive token.
 * Connecting can open Google's sign-in window.
 */
export const useConnectGoogleDrive = (
  options?: Parameters<typeof useGoogleScripts>[0],
): LibrarySyncConnection<GoogleDriveSession> => {
  const { data: config } = useConfig()
  const requestPopup = useRequestPopupDialog(PLUGIN_NAME)
  const { requestToken } = useRequestToken({ requestPopup })
  const { getGoogleScripts } = useGoogleScripts(options)
  const { pick } = useDrivePicker({ requestPopup })
  const unmountSubject = useUnmountSubject()

  return {
    connect: async function connectGoogleDrive() {
      const { gapi } = await firstValueFrom(getGoogleScripts())

      await firstValueFrom(requestToken({ scope: GOOGLE_DRIVE_FILE_SCOPES }))

      return {
        gapi,
        pick: async function pickInGooglePicker(pickerOptions) {
          const answer = await firstValueFrom(
            pick(pickerOptions).pipe(takeUntil(unmountSubject)),
            { defaultValue: undefined },
          )

          if (answer?.action !== google.picker.Action.PICKED) {
            throw new CancelError()
          }

          return answer
        },
      }
    },
    canConnectWithoutUser: function isDriveTokenReusable() {
      const accessToken = googleAccessTokenSignal.getValue()

      return (
        areGoogleScriptsLoaded() &&
        !!accessToken &&
        isGoogleAccessTokenReusable(accessToken, {
          scope: GOOGLE_DRIVE_FILE_SCOPES,
          minimumValidityMs: config?.MINIMUM_TOKEN_VALIDITY_MS,
        })
      )
    },
  }
}

/** https://developers.google.com/workspace/drive/api/guides/handle-errors */
const isFileNotGivenToOboku = (error: unknown) =>
  isDriveResponseError(error) &&
  (error.status === 404 ||
    !!error.result?.error?.errors?.some(
      ({ reason }) => reason === "appNotAuthorizedToFile",
    ))

const toTreeItem = ({
  location: fileId,
  item,
}: LocationWithItem<string, DriveFile>): TreeItem =>
  item
    ? {
        id: fileId,
        parentId: item.parents?.[0],
        label: item.name ?? fileId,
        type: isFolder(item) ? "folder" : "file",
        fileType: item.mimeType,
      }
    : {
        id: fileId,
        label: t`Not found: ${fileId}`,
        type: "file",
        isNotFound: true,
      }

/**
 * oboku reaches only the files that the user picks in the Google Picker, and
 * a library sync stores their file ids. The tree reads each one from Drive,
 * and puts a location inside the picked folder that holds it, as the API's
 * sync does.
 */
export const googleDriveLocationsTree: LocationsTreePlugin<
  GoogleDriveSession,
  string,
  DriveFile
> = {
  browsing: {
    type: "source-picker",
    pick: async (session) => {
      const { docs = [] } = await session.pick({
        select: "folder",
        multiSelect: true,
      })

      return docs.map((doc) => doc.id)
    },
    grantAccess: async (session, fileIds) => {
      await session.pick({ fileIds })
    },
  },
  readLocation: async ({ gapi }, fileId) => {
    try {
      const { result } = await gapi.client.drive.files.get({
        fileId,
        supportsAllDrives: true,
        fields: "id, name, mimeType, parents",
      })

      return result
    } catch (error) {
      if (isFileNotGivenToOboku(error)) return undefined

      throw error
    }
  },
  toTreeRoots: (_session, locations) => buildTree(locations.map(toTreeItem)),
  toNodeId: (fileId) => fileId,
  directives: {
    toTarget: (_session, fileId) => toItemIdentity("DRIVE", { fileId }),
    toNodeIdOfTarget: (_session, { fileId }) => fileId,
  },
  isTemporaryError: isTemporaryGoogleDriveError,
  toUserError: toGoogleDriveUserError,
}
