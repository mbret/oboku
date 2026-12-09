import {
  type ShelfDocType,
  type ShelfMetadata,
  computeShelfMetadata,
  SourceType,
  directives,
  SourceApiCredentials,
  resolveMetadataFetchEnabled,
} from "@oboku/shared"
import { fetchMetadata } from "./fetchMetadata.js"
import type nano from "nano"
import { saveOrUpdateCover } from "./saveOrUpdateCover.js"
import { from, lastValueFrom, of, switchMap } from "rxjs"
import { markShelfAsFetching } from "./shelves.js"
import { Logger } from "@nestjs/common"
import { findOne } from "../../../couch/findOne.js"
import { atomicUpdate, fetchByIds } from "../../../couch/dbHelpers.js"
import { isShelfProtected } from "../../../couch/isShelfProtected.js"
import { CoversService } from "../../../covers/covers.service.js"
import { PluginsService } from "../../../plugins/plugins.service.js"

export const processRefreshMetadata = async (
  shelf: ShelfDocType,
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
    shelf.librarySyncIds ?? [],
  )
  const isCoveredByLibrarySync = coveringLibrarySyncs.length > 0
  const sourceLink =
    isCoveredByLibrarySync && shelf.linkType && shelf.linkData
      ? { type: shelf.linkType, data: shelf.linkData }
      : undefined

  const { isShelfAlreadyUpdatedFromLink, linkMetadataInfo } =
    await lastValueFrom(
      markShelfAsFetching({ db, shelfId: shelf._id }).pipe(
        switchMap(function readSourceFolder() {
          return sourceLink
            ? from(
                pluginsService.getFolderMetadata({
                  link: sourceLink,
                  providerCredentials,
                  db,
                }),
              )
            : of(undefined)
        }),
        switchMap((linkMetadataInfo) => {
          const linkModifiedAt = linkMetadataInfo?.modifiedAt
            ? new Date(linkMetadataInfo.modifiedAt)
            : undefined
          const shelfMetadataUpdatedAt = shelf?.lastMetadataUpdatedAt
            ? new Date(shelf?.lastMetadataUpdatedAt)
            : undefined

          const isShelfAlreadyUpdatedFromLink =
            linkModifiedAt &&
            shelfMetadataUpdatedAt &&
            linkModifiedAt.getTime() < shelfMetadataUpdatedAt.getTime()

          return of({ linkMetadataInfo, isShelfAlreadyUpdatedFromLink })
        }),
      ),
    )

  /**
   * @important
   * In case of soft refresh, we only update if the link is updated
   * or if there is no link but the shelf has not yet fetched metadata.
   * This soft mode is mostly used during sync.
   */
  if (soft && isShelfAlreadyUpdatedFromLink) {
    Logger.log(`${shelf._id} already has metadata, ignoring it!`)

    return
  }

  if (soft && !linkMetadataInfo && shelf.lastMetadataUpdatedAt) {
    Logger.log(
      `${shelf._id} does not have link and is already refreshed, ignoring it!`,
    )

    return
  }

  const { title: userTitle, startYear: userStartYear } = computeShelfMetadata(
    shelf.metadata?.filter((item) => item.type === "user") ?? [],
  )

  const storedLinkMetadata = shelf.metadata?.find(
    (item) => item.type === "link",
  )
  const storedFolderName =
    typeof storedLinkMetadata?.title === "string"
      ? storedLinkMetadata.title
      : undefined
  const sourceName = linkMetadataInfo?.name ?? storedFolderName

  const directivesFromLink = directives.extractDirectivesOfItem({
    name: sourceName ?? "",
    directives: linkMetadataInfo?.directives,
  })

  // for nwo we can only make a series through directives
  const shelfType = directivesFromLink.series ? "series" : "shelve"

  const title = directives.removeDirectiveFromString(
    directivesFromLink.metadataTitle ?? sourceName ?? userTitle ?? "",
  )

  const year = directivesFromLink.year ?? userStartYear

  const metadataProviderOnly = directivesFromLink.metadataProviderOnly as
    | ShelfMetadata["type"]
    | undefined
  const metadataProviders: ShelfMetadata["type"][] = metadataProviderOnly
    ? [metadataProviderOnly]
    : ["biblioreads", "comicvine", "mangaupdates", "mangadex"]

  /**
   * Privacy gate: skip third-party metadata providers when the shelf holds
   * protected books (unless the user explicitly opted in via
   * `metadataFetchEnabled`). Metadata from the shelf's source (link metadata
   * above) is still read, as it is the user's own data.
   */
  const shelfIsProtected = await isShelfProtected(db, shelf)
  const externalFetchEnabled = resolveMetadataFetchEnabled(
    shelf.metadataFetchEnabled,
    shelfIsProtected,
  )

  const externalMetadata =
    shelfType === "series" && externalFetchEnabled
      ? await fetchMetadata(
          { title, year: year ? String(year) : undefined },
          {
            comicVineApiKey,
            providers: metadataProviders,
          },
        )
      : []

  if (shelfType === "series" && !externalFetchEnabled) {
    Logger.log(
      `${shelf._id} skipping external metadata fetch (protected=${shelfIsProtected}, override=${shelf.metadataFetchEnabled ?? "undefined"})`,
    )
  }

  const linkMetadata: ShelfMetadata = {
    type: "link",
    ...storedLinkMetadata,
    title: sourceName,
  }

  // try to get latest shelf to stay as fresh as possible
  const currentShelf = await findOne(
    "obokucollection",
    {
      selector: { _id: shelf._id },
    },
    { db },
  )

  if (!currentShelf) throw new Error("Unable to find shelf")

  const userMetadata =
    currentShelf.metadata?.filter((entry) => entry.type === "user") ?? []
  const metadata = [...userMetadata, ...externalMetadata, linkMetadata]

  // cannot be done in // since metadata status will trigger cover refresh
  await saveOrUpdateCover(
    currentShelf,
    {
      _id: currentShelf._id,
      metadata,
    },
    coversService,
    userNameHex,
  )

  await atomicUpdate(
    db,
    "obokucollection",
    shelf._id,
    (old) =>
      ({
        ...old,
        type: shelfType,
        lastMetadataUpdatedAt: new Date().toISOString(),
        metadataUpdateStatus: "idle",
        lastMetadataUpdateError: null,
        metadata,
      }) satisfies ShelfDocType,
  )
}
