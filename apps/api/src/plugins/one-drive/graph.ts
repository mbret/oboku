import {
  fetchMicrosoftGraphJson,
  getMicrosoftGraphDriveItem,
  MicrosoftGraphError,
} from "@oboku/shared"
import { toFetchFailure } from "../../http/fetchFailure.js"
import {
  createStatusFailure,
  SourceRequestError,
} from "../../http/sourceRequestError.js"
import { Readable } from "node:stream"
import type { ReadableStream as NodeReadableStream } from "node:stream/web"

/**
 * Throws the failure of a request to OneDrive, for `.catch`. The Microsoft
 * Graph client throws a `MicrosoftGraphError` for a failed status. It gives a
 * 404 its error code itself, and passes on the errors of `fetch`.
 */
function throwOneDriveFailure(error: unknown): never {
  if (error instanceof MicrosoftGraphError) {
    throw createStatusFailure(
      `OneDrive request failed: ${error.message}`,
      error.status,
      error,
    )
  }

  throw toFetchFailure(error)
}

export const fetchOneDriveJson = <TAnswer>(accessToken: string, url: string) =>
  fetchMicrosoftGraphJson<TAnswer>(accessToken, url).catch(throwOneDriveFailure)

export async function getOneDriveDriveItem({
  accessToken,
  driveId,
  fileId,
}: {
  accessToken: string
  driveId: string
  fileId: string
}) {
  return await getMicrosoftGraphDriveItem({
    accessToken,
    driveId,
    itemId: fileId,
  }).catch(throwOneDriveFailure)
}

export async function downloadOneDriveDriveItem({
  accessToken,
  driveId,
  fileId,
}: {
  accessToken: string
  driveId: string
  fileId: string
}) {
  const item = await getOneDriveDriveItem({
    accessToken,
    driveId,
    fileId,
  })

  const downloadUrl = item["@microsoft.graph.downloadUrl"]

  if (!downloadUrl) {
    throw new SourceRequestError(
      "unreadable-answer",
      "OneDrive did not return a download URL.",
    )
  }

  const response = await fetch(downloadUrl).catch(throwOneDriveFailure)

  if (!response.ok) {
    throw createStatusFailure(
      `OneDrive download failed with status ${response.status}`,
      response.status,
    )
  }

  if (!response.body) {
    throw new SourceRequestError(
      "unreadable-answer",
      "OneDrive did not return a download stream.",
    )
  }

  return {
    item,
    // Node's Readable.fromWeb expects the `node:stream/web` stream type, while
    // fetch() exposes the DOM ReadableStream type. They are compatible here.
    stream: Readable.fromWeb(response.body as NodeReadableStream),
  }
}
