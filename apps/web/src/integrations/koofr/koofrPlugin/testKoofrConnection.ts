import {
  findKoofrPrimaryPlace,
  getKoofrFileInfo,
  toKoofrFolderPath,
} from "@oboku/shared"
import type {
  ConnectionParams,
  TestConnectionFn,
} from "../../../connectors/TestConnection"

type KoofrConnectionParams = ConnectionParams & { directory?: string }

/** Signs in, and finds the directory of a library sync in the account's primary place. */
export const testKoofrConnection: TestConnectionFn<
  KoofrConnectionParams
> = async ({ username, password, directory }) => {
  const credentials = { username, password }

  try {
    const place = await findKoofrPrimaryPlace(credentials)

    if (!place) return false

    const folder = await getKoofrFileInfo(credentials, {
      mountId: place.id,
      path: toKoofrFolderPath(directory),
    })

    return folder.type === "dir"
  } catch {
    return false
  }
}
