import { Readable } from "node:stream"
import type { ReadableStream as NodeReadableStream } from "node:stream/web"
import {
  fetchKoofrFile,
  getDataFromLibrarySync,
  getKoofrFileInfo,
  type KoofrApiCredentials,
  type KoofrConnectorDocType,
  type KoofrCredentials,
  type KoofrLinkData,
  type KoofrLocation,
  listKoofrPlaces,
  PLUGIN_KOOFR_TYPE,
  toKoofrLinkLocation,
  toKoofrModifiedAt,
  toKoofrPickedTree,
} from "@oboku/shared"
import type createNano from "nano"
import { toDecodedContentLength } from "../../http/contentLength.js"
import { isRecord } from "../../http/isRecord.js"
import { findConnector } from "../connectorHelpers.js"
import { toConnectorIdentity } from "../helpers.js"
import type { SourcePlugin } from "../types.js"
import { findKoofrStoredDirectives } from "./findKoofrStoredDirectives.js"
import { findMovedKoofrLinks } from "./findMovedKoofrLinks.js"
import { listKoofrPickedTree } from "./listKoofrPickedTree.js"
import { toLatestDate } from "./toLatestDate.js"
import { withKoofrDirectives } from "./withKoofrDirectives.js"

const KOOFR_LISTING_DEADLINE_MS = 10 * 60_000

const resolveConnection = async ({
  connectorId,
  providerCredentials,
  db,
}: {
  connectorId: string | undefined
  providerCredentials: KoofrApiCredentials
  db: createNano.DocumentScope<unknown> | undefined
}) => {
  if (!db) throw new Error("Koofr needs the user's database for its connector")

  const connector = await findConnector({
    db,
    connectorId,
    type: PLUGIN_KOOFR_TYPE,
  })
  const credentials: KoofrCredentials = {
    username: connector.username,
    password: providerCredentials.password,
  }

  return { connector, credentials, db }
}

/** Koofr gives the root of a place no name: it takes the name of the place. */
const getKoofrFileInfoOrPlaceRoot = async (
  credentials: KoofrCredentials,
  location: KoofrLocation,
) => {
  const file = await getKoofrFileInfo(credentials, location)
  const isPlaceRoot = location.path === "/"

  if (!isPlaceRoot) return file

  const places = await listKoofrPlaces(credentials)
  const place = places.find(({ id }) => id === location.mountId)

  return { ...file, name: place?.name ?? file.name }
}

export const isKoofrConnector = (
  value: unknown,
): value is KoofrConnectorDocType =>
  isRecord(value) &&
  value.type === PLUGIN_KOOFR_TYPE &&
  typeof value.id === "string" &&
  typeof value.username === "string" &&
  typeof value.passwordAsSecretId === "string"

/** Lists the account's places, as the app's connection test does. */
export const signInToKoofr = async ({
  connector,
  password,
  signal,
}: {
  connector: KoofrConnectorDocType
  password: string
  signal: AbortSignal
}) => {
  await listKoofrPlaces({ username: connector.username, password }, { signal })
}

/**
 * Streams the file `linkData` names, as Koofr sends it. `size` is the length
 * Koofr states, none when it compresses the file.
 *
 * @throws `KoofrApiError` when Koofr refuses the request, and fetch's errors
 * as they come.
 */
export const downloadFromKoofr = async (
  credentials: KoofrCredentials,
  linkData: Pick<KoofrLinkData, "mountId" | "filePath">,
) => {
  const response = await fetchKoofrFile(
    credentials,
    toKoofrLinkLocation(linkData),
  )

  if (!response.body) throw new Error("Koofr sent no file content")

  return {
    // Node's Readable.fromWeb expects the `node:stream/web` stream type, while
    // fetch() exposes the DOM ReadableStream type. They are compatible here.
    stream: Readable.fromWeb(response.body as NodeReadableStream),
    size: toDecodedContentLength(response.headers),
  }
}

export const sourcePlugin: SourcePlugin<"koofr"> = {
  type: PLUGIN_KOOFR_TYPE,
  toLinkIdentity: (item, ctx) =>
    toConnectorIdentity(ctx, {
      type: PLUGIN_KOOFR_TYPE,
      data: {
        connectorId: item.linkData.connectorId,
        mountId: item.linkData.mountId,
        filePath: item.linkData.filePath,
      },
    }),
  toShelfIdentity: (item, ctx) =>
    toConnectorIdentity(ctx, {
      type: PLUGIN_KOOFR_TYPE,
      data: {
        connectorId: item.linkData.connectorId,
        mountId: item.linkData.mountId,
        filePath: item.linkData.filePath,
      },
    }),
  getFileMetadata: async ({ link, providerCredentials, db: maybeDb }) => {
    const { credentials, db } = await resolveConnection({
      connectorId: link.data.connectorId,
      providerCredentials,
      db: maybeDb,
    })
    const [file, { directives }] = await Promise.all([
      getKoofrFileInfo(credentials, toKoofrLinkLocation(link.data)),
      findKoofrStoredDirectives({ db, credentials, linkData: link.data }),
    ])

    return {
      name: file.name,
      directives,
      canDownload: file.type === "file",
      contentType: file.contentType,
      modifiedAt: toKoofrModifiedAt(file),
      bookMetadata: {
        size: file.size.toString(),
        contentType: file.contentType,
      },
    }
  },
  getFolderMetadata: async ({ link, providerCredentials, db: maybeDb }) => {
    const { credentials, db } = await resolveConnection({
      connectorId: link.data.connectorId,
      providerCredentials,
      db: maybeDb,
    })
    const [folder, storedDirectives] = await Promise.all([
      getKoofrFileInfoOrPlaceRoot(credentials, toKoofrLinkLocation(link.data)),
      findKoofrStoredDirectives({ db, credentials, linkData: link.data }),
    ])
    const folderModifiedAt = toKoofrModifiedAt(folder)

    return {
      name: folder.name,
      directives: storedDirectives.directives,
      modifiedAt:
        toLatestDate([
          folderModifiedAt,
          ...(storedDirectives.modifiedAt ? [storedDirectives.modifiedAt] : []),
        ]) ?? folderModifiedAt,
    }
  },
  download: async (link, providerCredentials, db) => {
    const { credentials } = await resolveConnection({
      connectorId: link.data.connectorId,
      providerCredentials,
      db,
    })

    return downloadFromKoofr(credentials, link.data)
  },
  sync: async ({ providerCredentials, librarySync, db }) => {
    const {
      connectorId,
      everything = false,
      items = [],
      directives = [],
    } = getDataFromLibrarySync<"koofr">(librarySync) ?? {}

    if (!everything && items.length === 0) {
      throw new Error("The Koofr library sync has no item to sync")
    }

    const { connector, credentials } = await resolveConnection({
      connectorId,
      providerCredentials,
      db,
    })
    const signal = AbortSignal.timeout(KOOFR_LISTING_DEADLINE_MS)
    const places = await listKoofrPlaces(credentials, { signal })
    const syncItems = await listKoofrPickedTree({
      credentials,
      connectorId: connector.id,
      tree: toKoofrPickedTree(places, { everything, items }),
      signal,
    })

    return { items: withKoofrDirectives(syncItems, directives) }
  },
  findMovedLinks: async (listing, { librarySync, providerCredentials, db }) => {
    const { connector, credentials } = await resolveConnection({
      connectorId: getDataFromLibrarySync<"koofr">(librarySync)?.connectorId,
      providerCredentials,
      db,
    })

    return findMovedKoofrLinks({
      ...listing,
      connectorId: connector.id,
      credentials,
      db,
    })
  },
}
