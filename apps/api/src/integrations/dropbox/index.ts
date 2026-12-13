/**
 * @see https://github.com/dropbox/dropbox-sdk-js/tree/main/examples/javascript/download
 */
import { Dropbox, DropboxResponseError, type files } from "dropbox"
import { Readable } from "node:stream"
import {
  getDataFromLibrarySync,
  isDropboxPathNotFound,
  READER_ACCEPTED_EXTENSIONS,
  itemIdentityFields,
} from "@oboku/shared"
import { toFetchFailure } from "../../http/fetchFailure.js"
import {
  createStatusFailure,
  RemoteRequestError,
} from "../../http/remoteRequestError.js"
import {
  type SourcePlugin,
  type SynchronizeAbleItem,
  MODIFIED_AT_UNSUPPORTED,
} from "../plugins/types.js"
import { ACCOUNT_SOURCE_ERROR_CODES } from "../plugins/sourceErrorCodes.js"
import { createThrottler } from "../plugins/createThrottler.js"
import { findNoMovedLinks, toSourceIdentity } from "../plugins/helpers.js"

const DROPBOX_TYPE = "dropbox"

/**
 * Throws the failure of a request to Dropbox, for `.catch`. The SDK throws a
 * `DropboxResponseError` for an answer with a failed status, and passes on
 * the errors of `fetch`.
 */
function throwDropboxFailure(error: unknown): never {
  if (!(error instanceof DropboxResponseError)) throw toFetchFailure(error)

  const message = `Dropbox request failed with status ${error.status}`

  if (isDropboxPathNotFound(error)) {
    throw new RemoteRequestError("not-found", message, {
      status: error.status,
      cause: error,
    })
  }

  throw createStatusFailure(message, error.status, error)
}

export const sourcePlugin: SourcePlugin<"dropbox"> = {
  type: DROPBOX_TYPE,
  errorCodes: ACCOUNT_SOURCE_ERROR_CODES,
  toLinkIdentity: (item) =>
    toSourceIdentity({
      type: DROPBOX_TYPE,
      data: itemIdentityFields.dropbox(item.linkData),
    }),
  toShelfIdentity: (item) =>
    toSourceIdentity({
      type: DROPBOX_TYPE,
      data: itemIdentityFields.dropbox(item.linkData),
    }),
  getFolderMetadata: async ({ link, providerCredentials }) => {
    const token = providerCredentials.accessToken
    const dbx = new Dropbox({
      accessToken: `${token ?? ""}`,
    })
    const { fileId } = link.data

    const response = await dbx
      .filesGetMetadata({
        path: `${fileId}`,
      })
      .catch(throwDropboxFailure)

    return {
      name: response.result.name,
    }
  },
  getFileMetadata: async ({ link, providerCredentials }) => {
    const token = providerCredentials.accessToken
    const dbx = new Dropbox({
      accessToken: `${token ?? ""}`,
    })
    const { fileId } = link.data

    const response = await dbx
      .filesGetMetadata({
        path: `${fileId}`,
      })
      .catch(throwDropboxFailure)

    /**
     * `filesGetMetadata` returns `FileMetadata | FolderMetadata |
     * DeletedMetadata`; only the file variant carries `server_modified`.
     * We only ever query a file path here, but type narrow defensively
     * and fall back to the unsupported sentinel rather than poisoning
     * the fingerprint with a synthetic timestamp.
     */
    const fileResult =
      response.result[".tag"] === "file" ? response.result : undefined

    return {
      name: response.result.name,
      canDownload: true,
      modifiedAt: fileResult?.server_modified ?? MODIFIED_AT_UNSUPPORTED,
      /**
       * Dropbox's `filesDownload` buffers the whole file in memory, so
       * reporting `size` here is what lets the caller skip oversized
       * files before the download even starts.
       */
      bookMetadata: {
        size: fileResult?.size.toString(),
      },
    }
  },
  /**
   * @see https://www.dropbox.com/developers/documentation/http/documentation#files-download
   */
  download: async (link, providerCredentials) => {
    const token = providerCredentials.accessToken
    const dbx = new Dropbox({
      accessToken: `${token ?? ""}`,
    })
    const { fileId } = link.data

    const response = await dbx
      .filesDownload({
        path: `${fileId}`,
      })
      .catch(throwDropboxFailure)

    // The Dropbox SDK types the result as `files.FileMetadata`, but on Node
    // the runtime response also includes a `fileBinary` Buffer with the file
    // contents. The typings don't expose it, so we narrow it locally.
    const results = response.result as files.FileMetadata & {
      fileBinary?: Buffer
    }
    const fileBinary: Buffer = results.fileBinary || Buffer.from("", "binary")

    const stream = new Readable({
      read() {
        this.push(fileBinary)
        this.push(null)
      },
    })

    return {
      stream,
    }
  },
  findMovedLinks: findNoMovedLinks,
  sync: async ({ providerCredentials, librarySync }) => {
    const throttle = createThrottler(50)

    const token = providerCredentials.accessToken
    const dbx = new Dropbox({
      accessToken: token ?? undefined,
    })

    const { folderId } = getDataFromLibrarySync<"dropbox">(librarySync) ?? {}

    if (!folderId) {
      throw new Error("library sync not found or invalid")
    }

    const getContentsFromFolder = throttle(
      async (id: string): Promise<SynchronizeAbleItem<"dropbox">[]> => {
        type Res = Awaited<
          ReturnType<typeof dbx.filesListFolder>
        >["result"]["entries"]

        const getNextRes = throttle(
          async (
            cursor?:
              | Awaited<
                  ReturnType<typeof dbx.filesListFolder>
                >["result"]["cursor"]
              | undefined,
          ): Promise<Res> => {
            let response: Awaited<
              ReturnType<typeof dbx.filesListFolderContinue>
            >
            if (cursor) {
              response = await dbx
                .filesListFolderContinue({ cursor })
                .catch(throwDropboxFailure)
            } else {
              response = await dbx
                .filesListFolder({
                  path: id,
                  include_deleted: false,
                  include_non_downloadable_files: false,
                  include_media_info: true,
                })
                .catch(throwDropboxFailure)
            }
            const data = response.result.entries.filter(
              (entry) =>
                entry[".tag"] === "folder" ||
                READER_ACCEPTED_EXTENSIONS.some((extension) =>
                  entry.name.toLowerCase().endsWith(extension),
                ),
            )

            if (response.result.has_more) {
              return [...data, ...(await getNextRes(response.result.cursor))]
            }
            return data
          },
        )

        const results = await getNextRes()

        return Promise.all(
          results.map(async (item): Promise<SynchronizeAbleItem<"dropbox">> => {
            if (item[".tag"] === "file") {
              return {
                type: "file",
                linkData: {
                  fileId: (item as files.FileMetadataReference).id,
                },
                name: item.name,
                modifiedAt: item.server_modified,
              }
            }

            return {
              type: "folder",
              linkData: {
                fileId: (item as files.FolderMetadataReference).id,
              },
              items: await getContentsFromFolder(
                (item as files.FolderMetadataReference).id,
              ),
              name: item.name,
              modifiedAt: new Date().toISOString(),
            }
          }),
        )
      },
    )

    const [items, rootFolderResponse] = await Promise.all([
      await getContentsFromFolder(folderId),
      await dbx
        .filesGetMetadata({
          path: folderId,
        })
        .catch(throwDropboxFailure),
    ])

    return {
      items,
      name: rootFolderResponse.result.name,
    }
  },
}
