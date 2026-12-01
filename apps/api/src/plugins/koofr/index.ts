import { Readable } from "node:stream"
import type { ReadableStream as NodeReadableStream } from "node:stream/web"
import {
  fetchKoofrFile,
  getDataFromLibrarySync,
  getKoofrFileInfo,
  type KoofrApiCredentials,
  type KoofrCredentials,
  type KoofrLinkData,
  type KoofrLocation,
  listKoofrPlaces,
  PLUGIN_KOOFR_TYPE,
  toKoofrModifiedAt,
  toKoofrPickedTree,
} from "@oboku/shared"
import type createNano from "nano"
import { toDecodedContentLength } from "../../http/contentLength.js"
import { findConnector } from "../connectorHelpers.js"
import { findConnectorCandidates } from "../helpers.js"
import type { SourcePlugin } from "../types.js"
import { listKoofrPickedTree } from "./listKoofrPickedTree.js"
import { withKoofrDirectives } from "./withKoofrDirectives.js"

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

  return { connector, credentials }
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

const toLocation = ({ mountId, filePath }: KoofrLinkData) => ({
  mountId,
  path: filePath,
})

export const sourcePlugin: SourcePlugin<"koofr"> = {
  type: PLUGIN_KOOFR_TYPE,
  getLinkCandidatesForItem: async (item, ctx) => ({
    links: await findConnectorCandidates(ctx, "link", {
      type: PLUGIN_KOOFR_TYPE,
      data: {
        connectorId: item.linkData.connectorId,
        mountId: item.linkData.mountId,
        filePath: item.linkData.filePath,
      },
    }),
  }),
  getCollectionCandidatesForItem: async (item, ctx) => ({
    collections: await findConnectorCandidates(ctx, "obokucollection", {
      type: PLUGIN_KOOFR_TYPE,
      data: {
        connectorId: item.linkData.connectorId,
        mountId: item.linkData.mountId,
        filePath: item.linkData.filePath,
      },
    }),
  }),
  getFileMetadata: async ({ link, providerCredentials, db }) => {
    const { credentials } = await resolveConnection({
      connectorId: link.data.connectorId,
      providerCredentials,
      db,
    })
    const file = await getKoofrFileInfo(credentials, toLocation(link.data))

    return {
      name: file.name,
      canDownload: file.type === "file",
      contentType: file.contentType,
      modifiedAt: toKoofrModifiedAt(file),
      bookMetadata: {
        size: file.size.toString(),
        contentType: file.contentType,
      },
    }
  },
  getFolderMetadata: async ({ link, providerCredentials, db }) => {
    const { credentials } = await resolveConnection({
      connectorId: link.data.connectorId,
      providerCredentials,
      db,
    })
    const folder = await getKoofrFileInfoOrPlaceRoot(
      credentials,
      toLocation(link.data),
    )

    return { name: folder.name, modifiedAt: toKoofrModifiedAt(folder) }
  },
  download: async (link, providerCredentials, db) => {
    const { credentials } = await resolveConnection({
      connectorId: link.data.connectorId,
      providerCredentials,
      db,
    })
    const response = await fetchKoofrFile(credentials, toLocation(link.data))

    if (!response.body) throw new Error("Koofr sent no file content")

    return {
      // Node's Readable.fromWeb expects the `node:stream/web` stream type, while
      // fetch() exposes the DOM ReadableStream type. They are compatible here.
      stream: Readable.fromWeb(response.body as NodeReadableStream),
      size: toDecodedContentLength(response.headers),
    }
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
    const places = await listKoofrPlaces(credentials)

    const syncItems = await listKoofrPickedTree({
      credentials,
      connectorId: connector.id,
      tree: toKoofrPickedTree(places, { everything, items }),
    })

    return { items: withKoofrDirectives(syncItems, directives) }
  },
}
