import { Readable } from "node:stream"
import { isFileSupported, type WebdavLinkData } from "@oboku/shared"
import type { FileStat, WebDAVClient } from "webdav"
import {
  toAnsweredStatus,
  UnusableAnswerError,
} from "../../http/answeredStatus.js"
import { toDecodedContentLength } from "../../http/contentLength.js"
import { isUnansweredRequest } from "../../http/requestFailure.js"

/**
 * `request` to a WebDAV server, rejecting with an `UnusableAnswerError` when
 * the client cannot read the answer, such as a page that is not WebDAV. The
 * client puts the `status` on an error answer, and its request failures keep
 * their code or name, so any other error comes from reading the answer.
 */
export const readWebdavAnswer = <TAnswer>(request: Promise<TAnswer>) =>
  request.catch(function markUnusableAnswer(error: unknown): never {
    const isRequestFailure =
      isUnansweredRequest(error) || toAnsweredStatus(error) !== null

    if (isRequestFailure) throw error

    throw new UnusableAnswerError(
      "The WebDAV server answered with something the WebDAV client cannot read",
      { cause: error },
    )
  })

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
const normalizeLastmod = (lastmod: string): string => {
  const parsed = new Date(lastmod)
  return Number.isNaN(parsed.getTime()) ? lastmod : parsed.toISOString()
}

type FileFacts = Pick<WebdavLinkData, "fileSize" | "fileModifiedAt">

/**
 * The size and last-modified date of a file, both reported as absent unless
 * the server states both, so a library sync drops values it stored before.
 * The webdav client gives a size of 0 for a missing `getcontentlength`, and
 * `null`, against its `string` type, for a missing `getlastmodified`
 * (webdav 5.11 `prepareFileFromProps`).
 */
export const toStatedFileFacts = ({ size, lastmod }: FileStat): FileFacts => {
  const isSizeStated = Number.isSafeInteger(size) && size > 0
  const isDateStated =
    typeof lastmod === "string" && !Number.isNaN(Date.parse(lastmod))

  return isSizeStated && isDateStated
    ? { fileSize: size, fileModifiedAt: normalizeLastmod(lastmod) }
    : { fileSize: undefined, fileModifiedAt: undefined }
}

export const withoutFileFacts = (): FileFacts => ({})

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
  toFileFacts: (file: FileStat) => FileFacts,
): Promise<DirectoryWalkItem[]> {
  const files = await readWebdavAnswer(client.getDirectoryContents(directory))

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
          linkData: {
            connectorId,
            filePath: file.filename,
            ...toFileFacts(file),
          },
        },
      ]
    }

    const childItems = await walkDirectoryContents(
      client,
      file.filename,
      connectorId,
      toFileFacts,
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
) {
  const response = await readWebdavAnswer(
    client.stat(filePath, { details: true }),
  )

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
  const response = await readWebdavAnswer(
    client.stat(filePath, { details: true }),
  )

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
  // Not createReadStream: webdav 5.11 pipes the response into the stream it
  // returns, which then neither fails when the server drops the connection
  // nor closes the request when destroyed.
  const response = await client.customRequest(filePath, { method: "GET" })
  const body = "body" in response ? response.body : undefined

  if (!(body instanceof Readable)) {
    throw new Error("webdav did not return a node readable stream")
  }

  if (!response.ok) {
    body.destroy()

    throw Object.assign(
      new Error(`Invalid response: ${response.status} ${response.statusText}`),
      { status: response.status },
    )
  }

  return {
    stream: body,
    size: toDecodedContentLength(response.headers),
    headers: response.headers,
  }
}
