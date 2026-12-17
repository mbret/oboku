/**
 * @see https://github.com/dropbox/dropbox-sdk-js/tree/main/examples/javascript/download
 */
import { Dropbox, type files } from "dropbox"
import { Readable } from "node:stream"
import {
  type DropboxApiCredentials,
  getDataFromLibrarySync,
  isEverythingOrPicked,
  itemIdentityFields,
} from "@oboku/shared"
import { type SourcePlugin, MODIFIED_AT_UNSUPPORTED } from "../plugins/types.js"
import { ACCOUNT_SOURCE_ERROR_CODES } from "../plugins/sourceErrorCodes.js"
import { findNoMovedLinks, toSourceIdentity } from "../plugins/helpers.js"
import { throwDropboxFailure } from "./dropboxFailure.js"
import { listDropboxSyncItems } from "./sync.js"

const DROPBOX_TYPE = "dropbox"

const createDropbox = ({ accessToken }: DropboxApiCredentials) =>
  new Dropbox({ accessToken })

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
    const { fileId } = link.data

    const response = await createDropbox(providerCredentials)
      .filesGetMetadata({
        path: `${fileId}`,
      })
      .catch(throwDropboxFailure)

    return {
      name: response.result.name,
    }
  },
  getFileMetadata: async ({ link, providerCredentials }) => {
    const { fileId } = link.data

    const response = await createDropbox(providerCredentials)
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
    const { fileId } = link.data

    const response = await createDropbox(providerCredentials)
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
    const { everything = false, items = [] } =
      getDataFromLibrarySync<"dropbox">(librarySync) ?? {}

    if (!isEverythingOrPicked({ everything, items })) {
      throw new Error("The Dropbox library sync has no item to sync")
    }

    return listDropboxSyncItems({
      dropbox: createDropbox(providerCredentials),
      everything,
      items,
    })
  },
}
