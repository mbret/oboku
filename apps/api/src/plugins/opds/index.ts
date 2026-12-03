import {
  getDataFromLibrarySync,
  isOpdsBookLinkData,
  isOpdsFolderLinkData,
  type OpdsBookLinkData,
  type OpdsFolderLinkData,
  type OpdsLinkData,
  PLUGIN_OPDS_TYPE,
} from "@oboku/shared"
import type createNano from "nano"
import { findConnector } from "../connectorHelpers.js"
import { findConnectorCandidates, findNoMovedLinks } from "../helpers.js"
import { type SourcePlugin, MODIFIED_AT_UNSUPPORTED } from "../types.js"
import { getFromCatalog, type OpdsConnector } from "./client.js"
import { crawlOpdsFeed } from "./feed.js"

const toBookLinkData = (linkData: OpdsLinkData): OpdsBookLinkData => {
  if (!isOpdsBookLinkData(linkData)) {
    throw new Error("Not the link data of an OPDS book")
  }

  return linkData
}

const toFolderLinkData = (linkData: OpdsLinkData): OpdsFolderLinkData => {
  if (!isOpdsFolderLinkData(linkData)) {
    throw new Error("Not the link data of an OPDS folder")
  }

  return linkData
}

/** @throws the errors of `findConnector`, and an `Error` without `password` or `db`. */
export async function resolveOpdsConnector({
  connectorId,
  password,
  db,
}: {
  connectorId: string | undefined
  password: string | undefined
  db: createNano.DocumentScope<unknown> | undefined
}): Promise<OpdsConnector> {
  if (!password || !db) {
    throw new Error("OPDS credentials (password) are required")
  }

  const connector = await findConnector({
    db,
    connectorId,
    type: PLUGIN_OPDS_TYPE,
  })
  const { passwordAsSecretId: _, ...connectorFields } = connector

  return { ...connectorFields, password }
}

export const sourcePlugin: SourcePlugin<"opds"> = {
  type: PLUGIN_OPDS_TYPE,
  getLinkCandidatesForItem: async ({ linkData }, ctx) => {
    const { connectorId, entryId } = toBookLinkData(linkData)

    return {
      links: await findConnectorCandidates(ctx, "link", {
        type: PLUGIN_OPDS_TYPE,
        data: { connectorId, entryId },
      }),
    }
  },
  getCollectionCandidatesForItem: async ({ linkData }, ctx) => {
    const { connectorId, feedUrl } = toFolderLinkData(linkData)

    return {
      collections: await findConnectorCandidates(ctx, "obokucollection", {
        type: PLUGIN_OPDS_TYPE,
        data: { connectorId, feedUrl },
      }),
    }
  },
  getFileMetadata: async ({ link }) => {
    const { title, acquisition } = toBookLinkData(link.data)

    return {
      name: title,
      canDownload: true,
      contentType: acquisition.type,
      // `<updated>` describes the catalog's record rather than the file's
      // bytes, so it cannot tell the metadata cache whether the file changed.
      modifiedAt: MODIFIED_AT_UNSUPPORTED,
      bookMetadata:
        acquisition.length === undefined
          ? undefined
          : { size: acquisition.length.toString() },
    }
  },
  getFolderMetadata: async ({ link }) => ({ name: link.data.title }),
  download: async (link, providerCredentials, db) => {
    const { connectorId, acquisition } = toBookLinkData(link.data)
    const connector = await resolveOpdsConnector({
      connectorId,
      password: providerCredentials?.password,
      db,
    })
    const { stream } = await getFromCatalog(
      connector,
      new URL(acquisition.href),
    )

    return { stream }
  },
  findMovedLinks: findNoMovedLinks,
  sync: async ({ librarySync, db, providerCredentials }) => {
    const { connectorId, feedUrl } =
      getDataFromLibrarySync<"opds">(librarySync) ?? {}

    if (!feedUrl || !URL.canParse(feedUrl)) {
      throw new Error("library sync not found or invalid")
    }

    const connector = await resolveOpdsConnector({
      connectorId,
      password: providerCredentials?.password,
      db,
    })

    return { items: await crawlOpdsFeed(connector, new URL(feedUrl)) }
  },
}
