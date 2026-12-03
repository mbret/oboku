import { Readable } from "node:stream"
import { isFileSupported, type WebdavLinkData } from "@oboku/shared"
import type { WebDAVClient } from "webdav"
import { toDecodedContentLength } from "../../http/contentLength.js"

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
  const files = await client.getDirectoryContents(directory)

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

      const modifiedAt = normalizeLastmod(file.lastmod)

      return [
        ...(await acc),
        {
          type: file.type,
          modifiedAt,
          name: file.basename,
          linkData: {
            connectorId,
            filePath: file.filename,
            fileSize: file.size,
            fileModifiedAt: modifiedAt,
          },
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
) {
  const response = await client.stat(filePath, { details: true })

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
  const response = await client.stat(filePath, { details: true })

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
