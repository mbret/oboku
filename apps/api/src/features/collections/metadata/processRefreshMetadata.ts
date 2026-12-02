import {
  type CollectionDocType,
  type CollectionMetadata,
  computeCollectionMetadata,
  SourceType,
  directives,
  SourceApiCredentials,
  resolveMetadataFetchEnabled,
} from "@oboku/shared"
import { fetchMetadata } from "./fetchMetadata.js"
import type nano from "nano"
import { saveOrUpdateCover } from "./saveOrUpdateCover.js"
import { from, lastValueFrom, of, switchMap } from "rxjs"
import { markCollectionAsFetching } from "./collections.js"
import { Logger } from "@nestjs/common"
import { findOne } from "../../../couch/findOne.js"
import { atomicUpdate, fetchByIds } from "../../../couch/dbHelpers.js"
import { isCollectionProtected } from "../../../couch/isCollectionProtected.js"
import { CoversService } from "../../../covers/covers.service.js"
import { PluginsService } from "../../../plugins/plugins.service.js"

export const processRefreshMetadata = async (
  collection: CollectionDocType,
  {
    db,
    providerCredentials,
    soft,
    comicVineApiKey,
    userNameHex,
  }: {
    googleApiKey?: string
    db: nano.DocumentScope<unknown>
    providerCredentials: SourceApiCredentials<SourceType>
    soft?: boolean
    comicVineApiKey?: string
    userNameHex: string
  },
  coversService: CoversService,
  pluginsService: PluginsService,
) => {
  const coveringLibrarySyncs = await fetchByIds(
    db,
    "datasource",
    collection.librarySyncIds ?? [],
  )
  const isCoveredByLibrarySync = coveringLibrarySyncs.length > 0

  const { isCollectionAlreadyUpdatedFromLink, linkMetadataInfo } =
    await lastValueFrom(
      markCollectionAsFetching({ db, collectionId: collection._id }).pipe(
        // we always get updated link data
        // we take a chance to update the collection from its resource
        switchMap(() =>
          isCoveredByLibrarySync && collection.linkData && collection.linkType
            ? from(
                pluginsService.getFolderMetadata({
                  link: {
                    type: collection.linkType,
                    data: collection.linkData,
                  },
                  providerCredentials,
                  db,
                }),
              )
            : of(undefined),
        ),
        switchMap((linkMetadataInfo) => {
          const linkModifiedAt = linkMetadataInfo?.modifiedAt
            ? new Date(linkMetadataInfo.modifiedAt)
            : undefined
          const collectionMetadataUpdatedAt = collection?.lastMetadataUpdatedAt
            ? new Date(collection?.lastMetadataUpdatedAt)
            : undefined

          const isCollectionAlreadyUpdatedFromLink =
            linkModifiedAt &&
            collectionMetadataUpdatedAt &&
            linkModifiedAt.getTime() < collectionMetadataUpdatedAt.getTime()

          return of({ linkMetadataInfo, isCollectionAlreadyUpdatedFromLink })
        }),
      ),
    )

  /**
   * @important
   * In case of soft refresh, we only update if the link is updated
   * or if there is no link but the collection has not yet fetched metadata.
   * This soft mode is mostly used during sync.
   */
  if (soft && isCollectionAlreadyUpdatedFromLink) {
    Logger.log(`${collection._id} already has metadata, ignoring it!`)

    return
  }

  if (soft && !linkMetadataInfo && collection.lastMetadataUpdatedAt) {
    Logger.log(
      `${collection._id} does not have link and is already refreshed, ignoring it!`,
    )

    return
  }

  const { title: userTitle, startYear: userStartYear } =
    computeCollectionMetadata(
      collection.metadata?.filter((item) => item.type === "user") ?? [],
    )

  const storedLinkMetadata = collection.metadata?.find(
    (item) => item.type === "link",
  )
  const storedFolderName =
    typeof storedLinkMetadata?.title === "string"
      ? storedLinkMetadata.title
      : undefined
  const sourceName = linkMetadataInfo?.name ?? storedFolderName

  const directivesFromLink = directives.extractDirectivesFromName(
    sourceName ?? "",
  )

  console.log(sourceName, directivesFromLink)

  // for nwo we can only make a series through directives
  const collectionType = directivesFromLink.series ? "series" : "shelve"

  const title = directives.removeDirectiveFromString(
    directivesFromLink.metadataTitle ?? sourceName ?? userTitle ?? "",
  )

  const year = directivesFromLink.year ?? userStartYear

  const metadataProviderOnly = directivesFromLink.metadataProviderOnly as
    | CollectionMetadata["type"]
    | undefined
  const metadataProviders: CollectionMetadata["type"][] = metadataProviderOnly
    ? [metadataProviderOnly]
    : ["biblioreads", "comicvine", "mangaupdates", "mangadex"]

  /**
   * Privacy gate: skip third-party metadata providers when the collection holds
   * protected books (unless the user explicitly opted in via
   * `metadataFetchEnabled`). Metadata from the collection's source (link metadata
   * above) is still read, as it is the user's own data.
   */
  const collectionIsProtected = await isCollectionProtected(db, collection)
  const externalFetchEnabled = resolveMetadataFetchEnabled(
    collection.metadataFetchEnabled,
    collectionIsProtected,
  )

  const externalMetadata =
    collectionType === "series" && externalFetchEnabled
      ? await fetchMetadata(
          { title, year: year ? String(year) : undefined },
          {
            comicVineApiKey,
            providers: metadataProviders,
          },
        )
      : []

  if (collectionType === "series" && !externalFetchEnabled) {
    Logger.log(
      `${collection._id} skipping external metadata fetch (protected=${collectionIsProtected}, override=${collection.metadataFetchEnabled ?? "undefined"})`,
    )
  }

  const linkMetadata: CollectionMetadata = {
    type: "link",
    ...storedLinkMetadata,
    title: sourceName,
  }

  // try to get latest collection to stay as fresh as possible
  const currentCollection = await findOne(
    "obokucollection",
    {
      selector: { _id: collection._id },
    },
    { db },
  )

  if (!currentCollection) throw new Error("Unable to find collection")

  const userMetadata =
    currentCollection.metadata?.filter((entry) => entry.type === "user") ?? []
  const metadata = [...userMetadata, ...externalMetadata, linkMetadata]

  // cannot be done in // since metadata status will trigger cover refresh
  await saveOrUpdateCover(
    currentCollection,
    {
      _id: currentCollection._id,
      metadata,
    },
    coversService,
    userNameHex,
  )

  await atomicUpdate(
    db,
    "obokucollection",
    collection._id,
    (old) =>
      ({
        ...old,
        type: collectionType,
        lastMetadataUpdatedAt: new Date().toISOString(),
        metadataUpdateStatus: "idle",
        lastMetadataUpdateError: null,
        metadata,
      }) satisfies CollectionDocType,
  )
}
