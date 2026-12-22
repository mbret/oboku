import { Readable } from "node:stream"
import { isFileSupported, type WebdavLinkData } from "@oboku/shared"
import type { FileStat, WebDAVClient } from "webdav"
import { toDecodedContentLength } from "../../http/contentLength.js"
import { isRecord } from "../../http/isRecord.js"
import { findNonPublicAddressError } from "../../http/publicAddress.js"
import {
  createStatusFailure,
  isDeadlineReason,
  RemoteRequestError,
} from "../../http/remoteRequestError.js"
import {
  RESPONSE_TIMEOUT_MS,
  withRequestFailures,
} from "../../http/userAddressRequest.js"

const UNANSWERED_REQUEST_ERROR_NAMES = ["FetchError", "AbortError"]

/**
 * Throws the failure of a request of the webdav client made with `signal`,
 * for `.catch`.
 *
 * - webdav puts the `status` of an error answer on its error (webdav 5.12
 *   `createErrorFromResponse` and `parseStat`).
 * - node-fetch, under webdav, names a request that got no answer
 *   `FetchError`, and one whose signal aborted `AbortError`. That error drops
 *   the reason of `signal`, so the deadline is read from `signal`.
 * - webdav throws a plain `Error` for an answer it cannot read, such as a
 *   page that is not WebDAV, so any other error of the request is such an
 *   answer.
 */
export function throwWebdavFailure(
  error: unknown,
  signal?: AbortSignal,
): never {
  const refusal = findNonPublicAddressError(error)

  if (refusal) throw refusal

  const message = error instanceof Error ? error.message : String(error)

  if (isRecord(error) && typeof error.status === "number") {
    throw createStatusFailure(message, error.status, error)
  }

  const gotNoAnswer =
    error instanceof Error &&
    UNANSWERED_REQUEST_ERROR_NAMES.includes(error.name)
  const isAbortedBySignal =
    error instanceof Error && error.name === "AbortError"
  const isPastDeadline = isAbortedBySignal && isDeadlineReason(signal?.reason)

  if (isPastDeadline) {
    throw new RemoteRequestError("timed-out", message, { cause: error })
  }

  throw new RemoteRequestError(
    gotNoAnswer ? "no-answer" : "unreadable-answer",
    message,
    { cause: error },
  )
}

/**
 * Webdav's `lastmod` is an HTTP-date (RFC 1123, e.g.
 * "Wed, 21 Oct 2015 07:28:00 GMT") while the rest of the codebase — and
 * `LinkMetadata.modifiedAt` in particular — expects ISO 8601. Normalize
 * here so downstream consumers (cache fingerprinting, UI formatting)
 * see a single, comparable shape across sources. Falls back to the
 * raw value if the string can't be parsed, to preserve the
 * "stable source-supplied timestamp" cache property rather than
 * synthesizing a `Date.now()`.
 */
export const normalizeLastmod = (lastmod: string): string => {
  const parsed = new Date(lastmod)
  return Number.isNaN(parsed.getTime()) ? lastmod : parsed.toISOString()
}

type FileFacts = Pick<WebdavLinkData, "fileSize" | "fileModifiedAt">

/**
 * The size and last-modified date of a file, both reported as absent unless
 * the server states both, so a library sync drops values it stored before.
 * The webdav client gives a size of 0 for a missing `getcontentlength`, and
 * `null`, against its `string` type, for a missing `getlastmodified`
 * (webdav 5.12 `prepareFileFromProps`).
 */
export const toStatedFileFacts = ({ size, lastmod }: FileStat): FileFacts => {
  const isSizeStated = Number.isSafeInteger(size) && size > 0
  const isDateStated =
    typeof lastmod === "string" && !Number.isNaN(Date.parse(lastmod))

  return isSizeStated && isDateStated
    ? { fileSize: size, fileModifiedAt: normalizeLastmod(lastmod) }
    : { fileSize: undefined, fileModifiedAt: undefined }
}

export type DirectoryWalkItem = {
  type: "file" | "folder"
  name: string
  modifiedAt: string
  linkData: WebdavLinkData & { connectorId: string }
  items?: DirectoryWalkItem[]
}

export async function walkDirectoryContents(
  client: WebDAVClient,
  directory: string,
  connectorId: string,
): Promise<DirectoryWalkItem[]> {
  const files = await client
    .getDirectoryContents(directory)
    .catch(throwWebdavFailure)

  if (!Array.isArray(files)) {
    return []
  }

  return await files.reduce(async (acc: Promise<DirectoryWalkItem[]>, file) => {
    if (file.type === "file") {
      if (
        !isFileSupported({
          mimeType: file.mime,
          name: file.basename,
        })
      ) {
        return await acc
      }

      return [
        ...(await acc),
        {
          type: file.type,
          modifiedAt: normalizeLastmod(file.lastmod),
          name: file.basename,
          linkData: { connectorId, filePath: file.filename },
        },
      ]
    }

    const childItems = await walkDirectoryContents(
      client,
      file.filename,
      connectorId,
    )

    return [
      ...(await acc),
      {
        type: "folder" as const,
        modifiedAt: normalizeLastmod(file.lastmod),
        name: file.basename,
        linkData: { connectorId, filePath: file.filename },
        items: childItems,
      },
    ]
  }, Promise.resolve([]))
}

export async function getFileMetadataFromWebdav(
  client: WebDAVClient,
  filePath: string,
  signal?: AbortSignal,
) {
  const response = await client
    .stat(filePath, { details: true, signal })
    .catch(function throwStatFailure(error: unknown) {
      return throwWebdavFailure(error, signal)
    })

  if ("data" in response) {
    return {
      canDownload: true,
      contentType: response.data.mime,
      name: response.data.basename,
      modifiedAt: normalizeLastmod(response.data.lastmod),
      bookMetadata: {
        size: response.data.size.toString(),
        contentType: response.data.mime,
      },
    }
  }

  throw new Error("File not found")
}

export async function getFolderMetadataFromWebdav(
  client: WebDAVClient,
  filePath: string,
) {
  const response = await client
    .stat(filePath, { details: true })
    .catch(throwWebdavFailure)

  if ("data" in response) {
    return {
      name: response.data.basename,
      modifiedAt: normalizeLastmod(response.data.lastmod),
    }
  }

  throw new Error("Folder not found")
}

export async function downloadFromWebdav(
  client: WebDAVClient,
  filePath: string,
) {
  const answerWait = new AbortController()
  const answerTimer = setTimeout(function giveUpOnAnswer() {
    answerWait.abort()
  }, RESPONSE_TIMEOUT_MS)
  // Not createReadStream: webdav 5.12 pipes the response into the stream it
  // returns, which then neither fails when the server drops the connection
  // nor closes the request when destroyed.
  const response = await client
    .customRequest(filePath, { method: "GET", signal: answerWait.signal })
    .catch(function endFailedRequest(error: unknown): never {
      answerWait.abort()

      return throwWebdavFailure(error)
    })
    .finally(function stopAnswerTimer() {
      clearTimeout(answerTimer)
    })
  const body = "body" in response ? response.body : undefined

  if (!(body instanceof Readable)) {
    throw new Error("webdav did not return a node readable stream")
  }

  if (!response.ok) {
    body.destroy()

    throw createStatusFailure(
      `Invalid response: ${response.status} ${response.statusText}`,
      response.status,
    )
  }

  return {
    stream: withRequestFailures("WebDAV download failed", body, undefined),
    size: toDecodedContentLength(response.headers),
    headers: response.headers,
  }
}
