import { Readable } from "node:stream"
import type { ReadableStream as NodeReadableStream } from "node:stream/web"
import {
  getDataFromLibrarySync,
  isEverythingOrPicked,
  type KoofrApiCredentials,
  type KoofrConnectorDocType,
  type KoofrCredentials,
  type KoofrLinkData,
  type KoofrLocation,
  ObokuErrorCode,
  PLUGIN_KOOFR_TYPE,
  toKoofrLinkLocation,
  toKoofrModifiedAt,
  toKoofrPickedTree,
  itemIdentityFields,
} from "@oboku/shared"
import { fetchKoofrFile, getKoofrFileInfo, listKoofrPlaces } from "./client.js"
import type createNano from "nano"
import { toDecodedContentLength } from "../../http/contentLength.js"
import { isRecord } from "../../http/isRecord.js"
import { RemoteRequestError } from "../../http/remoteRequestError.js"
import { findConnector } from "../plugins/connectorHelpers.js"
import { toConnectorIdentity } from "../plugins/helpers.js"
import type {
  ConnectableConnectorPlugin,
  SourcePlugin,
} from "../plugins/types.js"
import { type ErrorCodesByKind } from "../plugins/sourceErrorCodes.js"
import { findMovedKoofrLinks } from "./findMovedKoofrLinks.js"
import { listKoofrPickedTree } from "./listKoofrPickedTree.js"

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

export const isKoofrConnector = (
  value: unknown,
): value is KoofrConnectorDocType =>
  isRecord(value) &&
  value.type === PLUGIN_KOOFR_TYPE &&
  typeof value.id === "string" &&
  typeof value.username === "string" &&
  typeof value.passwordAsSecretId === "string"

/** Lists the account's places, as the app's connection test does. */
const signInToKoofr = async ({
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
 * @throws the `RemoteRequestError` of the request.
 */
const downloadFromKoofr = async (
  credentials: KoofrCredentials,
  linkData: Pick<KoofrLinkData, "mountId" | "filePath">,
) => {
  const response = await fetchKoofrFile(
    credentials,
    toKoofrLinkLocation(linkData),
  )

  if (!response.body) {
    throw new RemoteRequestError(
      "unreadable-answer",
      "Koofr sent no file content",
    )
  }

  return {
    // Node's Readable.fromWeb expects the `node:stream/web` stream type, while
    // fetch() exposes the DOM ReadableStream type. They are compatible here.
    stream: Readable.fromWeb(response.body as NodeReadableStream),
    size: toDecodedContentLength(response.headers),
  }
}

/** Koofr has one address, so a failure that Koofr does not explain is a failure of Koofr, not of an address the user entered. */
const KOOFR_ERROR_CODES: ErrorCodesByKind = {
  "no-answer": ObokuErrorCode.ERROR_DATASOURCE_UNKNOWN,
  "timed-out": ObokuErrorCode.ERROR_DATASOURCE_TIMEOUT,
  refused: ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SIGN_IN_REFUSED,
  "not-found": ObokuErrorCode.ERROR_RESOURCE_NOT_FOUND,
  "rate-limited": ObokuErrorCode.ERROR_DATASOURCE_UNKNOWN,
  "error-status": ObokuErrorCode.ERROR_DATASOURCE_UNKNOWN,
  "unreadable-answer": ObokuErrorCode.ERROR_DATASOURCE_UNKNOWN,
}

export const sourcePlugin: SourcePlugin<"koofr"> &
  ConnectableConnectorPlugin<"koofr"> = {
  type: PLUGIN_KOOFR_TYPE,
  errorCodes: KOOFR_ERROR_CODES,
  toLinkIdentity: (item, ctx) =>
    toConnectorIdentity(ctx, {
      type: PLUGIN_KOOFR_TYPE,
      data: itemIdentityFields.koofr(item.linkData),
    }),
  toShelfIdentity: (item, ctx) =>
    toConnectorIdentity(ctx, {
      type: PLUGIN_KOOFR_TYPE,
      data: itemIdentityFields.koofr(item.linkData),
    }),
  getFileMetadata: async ({ link, providerCredentials, db }) => {
    const { credentials } = await resolveConnection({
      connectorId: link.data.connectorId,
      providerCredentials,
      db,
    })
    const file = await getKoofrFileInfo(
      credentials,
      toKoofrLinkLocation(link.data),
    )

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
      toKoofrLinkLocation(link.data),
    )

    return { name: folder.name, modifiedAt: toKoofrModifiedAt(folder) }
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
    } = getDataFromLibrarySync<"koofr">(librarySync) ?? {}

    if (!isEverythingOrPicked({ everything, items })) {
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

    return { items: syncItems }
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
  signInToConnector: signInToKoofr,
  streamConnectorFile: async ({ connector, password, link }) => {
    const { stream, size } = await downloadFromKoofr(
      { username: connector.username, password },
      link.data,
    )

    return { stream, size, expectedSize: size }
  },
}
