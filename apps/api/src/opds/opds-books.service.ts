import type createNano from "nano"
import { lastValueFrom } from "rxjs"
import {
  type BookDocType,
  getBookCoverKey,
  isBookProtected,
  type LinkDocTypeForSource,
  OPDS_SERVED_CONNECTOR_TYPES,
  type OpdsServedConnectorType,
} from "@oboku/shared"
import {
  BadGatewayException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common"
import { CouchService, emailToNameHex } from "../couch/couch.service.js"
import { CoversService } from "../covers/covers.service.js"
import { fetchByIds, find } from "../couch/dbHelpers.js"
import { findOne } from "../couch/findOne.js"
import { findProtectedTagIds } from "../couch/findProtectedTagIds.js"
import {
  toAnsweredStatus,
  toRemoteRequestKind,
} from "../http/remoteRequestError.js"
import type { UserPostgresEntity } from "../features/postgres/entities.js"
import {
  ConnectorConnectionService,
  ConnectorServerError,
} from "../source-connections/connectors/connector-connection.service.js"
import { GoogleConnectionService } from "../integrations/google/google-connection.service.js"
import {
  DriveFileError,
  GoogleDriveFilesService,
} from "../integrations/google/google-drive-files.service.js"
import {
  compareByTitle,
  compareNewestFirst,
  isBookShown,
  isLinkServed,
  SERVED_COVER_TYPE,
  type ServedConnections,
  type ServedLink,
  toCatalogPage,
  toServedFileHeaders,
  toServedShelfBookIds,
  toServedTitle,
  toShelfTitle,
} from "./opds-books.js"

/**
 * What a reading app gets for a file its source would not send. A 401
 * would read as wrong catalog credentials, so a source's refusals never
 * answer one.
 */
const toSourceFailure = ({
  isRateLimited,
  isFileUnreachable,
}: {
  isRateLimited: boolean
  isFileUnreachable: boolean
}) => {
  if (isRateLimited) return new ServiceUnavailableException()

  if (isFileUnreachable) return new NotFoundException()

  return new BadGatewayException()
}

/** What a reading app gets for a file its connector's server would not send. */
const toConnectorFailure = (error: unknown) => {
  const failureKind = toRemoteRequestKind(error)
  const isRateLimited = failureKind === "rate-limited"
  const isFileUnreachable =
    failureKind === "refused" || failureKind === "not-found"

  return toSourceFailure({ isRateLimited, isFileUnreachable })
}

/** A Mango selector matches one link type, so each served type has its own. */
const SERVED_CONNECTOR_LINK_SELECTORS: {
  [T in OpdsServedConnectorType]: { type: T }
} = {
  webdav: { type: "webdav" },
  koofr: { type: "koofr" },
}

const readServedLinkIds = async ({
  db,
  connections,
}: {
  db: createNano.DocumentScope<unknown>
  connections: ServedConnections
}) => {
  const hasConnectedConnectors = connections.connectedConnectorIds.size > 0
  const [driveLinks, ...connectorLinksByType] = await Promise.all([
    connections.isGoogleConnected
      ? find(db, "link", {
          selector: { type: "DRIVE" },
          fields: ["_id", "type", "data"],
        })
      : [],
    ...OPDS_SERVED_CONNECTOR_TYPES.map(function findConnectorLinks(type) {
      return hasConnectedConnectors
        ? find(db, "link", {
            selector: SERVED_CONNECTOR_LINK_SELECTORS[type],
            fields: ["_id", "type", "data"],
          })
        : []
    }),
  ])
  const servedLinks = [driveLinks, ...connectorLinksByType]
    .flat()
    .filter((link) => isLinkServed(link, connections))

  return new Set(servedLinks.map(({ _id }) => _id))
}

/**
 * The summaries of the books the catalogs serve, in the library's order, and
 * the ids of every book under a protected tag, served or not.
 */
const readServedLibrary = async ({
  db,
  connections,
}: {
  db: createNano.DocumentScope<unknown>
  connections: ServedConnections
}) => {
  const [protectedTagIds, servedLinkIds, bookSummaries] = await Promise.all([
    findProtectedTagIds(db),
    readServedLinkIds({ db, connections }),
    find(db, "book", {
      selector: {},
      fields: ["_id", "links", "tags", "isNotInterested", "createdAt"],
    }),
  ])
  const summaries: Pick<
    BookDocType,
    "_id" | "links" | "tags" | "isNotInterested" | "createdAt"
  >[] = bookSummaries

  return {
    summaries: summaries
      .filter(function isServedBook(book) {
        const firstLinkId = book.links[0]
        const isFirstLinkServed =
          firstLinkId !== undefined && servedLinkIds.has(firstLinkId)

        return isFirstLinkServed && isBookShown({ book, protectedTagIds })
      })
      .toSorted(compareNewestFirst),
    protectedBookIds: new Set(
      summaries
        .filter((book) => isBookProtected(protectedTagIds, book))
        .map(({ _id }) => _id),
    ),
  }
}

/**
 * The shelves the catalogs list, alphabetically, with how many of their books
 * the catalogs serve.
 */
const readServedShelves = async ({
  db,
  servedBookIds,
  protectedBookIds,
}: {
  db: createNano.DocumentScope<unknown>
  servedBookIds: ReadonlySet<string>
  protectedBookIds: ReadonlySet<string>
}) => {
  const shelves = await find(db, "obokucollection", {
    selector: {},
    fields: ["_id", "books", "metadata"],
  })

  return shelves
    .flatMap(function toServedShelf(shelf) {
      const bookCount = toServedShelfBookIds({
        shelfBookIds: shelf.books,
        servedBookIds,
        protectedBookIds,
      }).length
      const isShelfListed = bookCount > 0

      return isShelfListed
        ? [{ id: shelf._id, title: toShelfTitle(shelf), bookCount }]
        : []
    })
    .toSorted(compareByTitle)
}

/** The books an owner's OPDS servers serve, and their files. */
@Injectable()
export class OpdsBooksService {
  private readonly logger = new Logger(OpdsBooksService.name)

  constructor(
    private readonly couchService: CouchService,
    private readonly googleConnectionService: GoogleConnectionService,
    private readonly googleDriveFilesService: GoogleDriveFilesService,
    private readonly connectorConnectionService: ConnectorConnectionService,
    private readonly coversService: CoversService,
  ) {}

  /**
   * A page of the books the owner's catalogs serve, in the library's order:
   * none while the owner has no usable connection.
   *
   * @param page 1-based.
   * @throws `NotFoundException` for a page past the last; the first always
   * exists, empty or not.
   */
  async listServedBooks({
    owner,
    page,
  }: {
    owner: Pick<UserPostgresEntity, "id" | "couchName">
    page: number
  }) {
    const library = await this.findServedLibrary(owner)
    const servedPage = toCatalogPage(library?.summaries ?? [], page)

    if (!servedPage) throw new NotFoundException()

    const pageIds = servedPage.items.map(({ _id }) => _id)

    return {
      books: library ? await fetchByIds(library.db, "book", pageIds) : [],
      page: servedPage.page,
    }
  }

  /**
   * A page of the shelves the owner's catalogs list, alphabetically, as the
   * app's Shelves tab: every shelf, whatever its type, but those holding
   * a book under a protected tag and those with no served book. None while
   * the owner has no usable connection.
   *
   * @param page 1-based.
   * @throws `NotFoundException` for a page past the last; the first always
   * exists, empty or not.
   */
  async listServedShelves({
    owner,
    page,
  }: {
    owner: Pick<UserPostgresEntity, "id" | "couchName">
    page: number
  }) {
    const library = await this.findServedLibrary(owner)
    const shelves = library
      ? await readServedShelves({
          db: library.db,
          servedBookIds: new Set(library.summaries.map(({ _id }) => _id)),
          protectedBookIds: library.protectedBookIds,
        })
      : []
    const servedPage = toCatalogPage(shelves, page)

    if (!servedPage) throw new NotFoundException()

    return { shelves: servedPage.items, page: servedPage.page }
  }

  /**
   * A page of a listed shelf's served books, alphabetically, as the app
   * sorts a shelf.
   *
   * @param page 1-based.
   * @throws `NotFoundException` for a shelf the catalogs do not list, or a
   * page past the last.
   */
  async listServedShelfBooks({
    owner,
    shelfId,
    page,
  }: {
    owner: Pick<UserPostgresEntity, "id" | "couchName">
    shelfId: string
    page: number
  }) {
    const library = await this.findServedLibrary(owner)

    if (!library) throw new NotFoundException()

    const shelf = await findOne(
      "obokucollection",
      { selector: { _id: shelfId } },
      { db: library.db },
    )
    const shelfBookIds = shelf
      ? toServedShelfBookIds({
          shelfBookIds: shelf.books,
          servedBookIds: new Set(library.summaries.map(({ _id }) => _id)),
          protectedBookIds: library.protectedBookIds,
        })
      : []
    const isShelfListed = !!shelf && shelfBookIds.length > 0

    if (!isShelfListed) throw new NotFoundException()

    const books = await fetchByIds(library.db, "book", shelfBookIds)
    const booksByTitle = books
      .map((book) => ({ id: book._id, title: toServedTitle(book), book }))
      .toSorted(compareByTitle)
      .map(({ book }) => book)
    const servedPage = toCatalogPage(booksByTitle, page)

    if (!servedPage) throw new NotFoundException()

    return {
      shelf: { id: shelf._id, title: toShelfTitle(shelf) },
      books: servedPage.items,
      page: servedPage.page,
    }
  }

  /**
   * Streams the file of a book the owner's catalogs serve, from its source.
   *
   * @throws `NotFoundException` for a book the catalogs do not serve, a
   * connection that is not usable, or a file the source refuses;
   * `ServiceUnavailableException` while the source rate-limits;
   * `BadGatewayException` for any other failure of the source.
   */
  async streamServedBook({
    owner,
    bookId,
  }: {
    owner: Pick<UserPostgresEntity, "id" | "couchName">
    bookId: string
  }) {
    const { couchName, book, firstLink } = await this.findServedBook({
      owner,
      bookId,
    })

    if (firstLink.type === "DRIVE") {
      return this.streamDriveBook({ owner, book, link: firstLink })
    }

    return this.streamConnectorBook({
      owner,
      couchName,
      book,
      link: firstLink,
    })
  }

  /**
   * The cover of a book the owner's catalogs serve, as a JPEG: its stored
   * cover, else the placeholder the app shows. Covers do not count towards the
   * download quotas.
   *
   * @throws `NotFoundException` for a book the catalogs do not serve, such as
   * one whose connection is not usable.
   */
  async deliverServedBookCover({
    owner,
    bookId,
  }: {
    owner: Pick<UserPostgresEntity, "id" | "couchName">
    bookId: string
  }) {
    const { couchName } = await this.findServedBook({ owner, bookId })
    const coverKey = getBookCoverKey(emailToNameHex(couchName), bookId)

    return lastValueFrom(
      this.coversService.deliverCover(coverKey, SERVED_COVER_TYPE),
    )
  }

  /**
   * A book the owner's catalogs serve, with its first link, from the owner's
   * library, whose CouchDB user name also keys the book's cover. A book is
   * served exactly when the catalogs list it.
   *
   * @throws `NotFoundException` for an owner without a CouchDB user name, or a
   * book the catalogs do not serve.
   */
  private async findServedBook({
    owner,
    bookId,
  }: {
    owner: Pick<UserPostgresEntity, "id" | "couchName">
    bookId: string
  }) {
    const { couchName } = owner

    if (!couchName) throw new NotFoundException()

    const db = await this.couchService.createNanoInstanceForUser({
      email: couchName,
    })
    const [book, protectedTagIds, connections] = await Promise.all([
      findOne("book", { selector: { _id: bookId } }, { db }),
      findProtectedTagIds(db),
      this.findServedConnections({ userId: owner.id, couchName }),
    ])
    const firstLinkId = book?.links[0]
    const firstLink = firstLinkId
      ? await findOne("link", { selector: { _id: firstLinkId } }, { db })
      : null

    if (!book || !firstLink) throw new NotFoundException()

    const isServed =
      isLinkServed(firstLink, connections) &&
      isBookShown({ book, protectedTagIds })

    if (!isServed) throw new NotFoundException()

    return { couchName, book, firstLink }
  }

  private async findServedConnections({
    userId,
    couchName,
  }: {
    userId: number
    couchName: string
  }): Promise<ServedConnections> {
    const [isGoogleConnected, connectedConnectorIds] = await Promise.all([
      this.googleConnectionService.isConnected(userId),
      this.connectorConnectionService.listConnectedIds({
        userId,
        email: couchName,
      }),
    ])

    return {
      isGoogleConnected,
      connectedConnectorIds: new Set(connectedConnectorIds),
    }
  }

  /**
   * The owner's library as the catalogs serve it, none while the owner has no
   * usable connection or no CouchDB user name yet.
   */
  private async findServedLibrary(
    owner: Pick<UserPostgresEntity, "id" | "couchName">,
  ) {
    const { couchName } = owner

    if (!couchName) return undefined

    const connections = await this.findServedConnections({
      userId: owner.id,
      couchName,
    })
    const isAnyConnectionUsable =
      connections.isGoogleConnected ||
      connections.connectedConnectorIds.size > 0

    if (!isAnyConnectionUsable) return undefined

    const db = await this.couchService.createNanoInstanceForUser({
      email: couchName,
    })

    return { db, ...(await readServedLibrary({ db, connections })) }
  }

  private async streamDriveBook({
    owner,
    book,
    link,
  }: {
    owner: Pick<UserPostgresEntity, "id">
    book: Pick<BookDocType, "_id" | "metadata" | "metadataSourcePriority">
    link: LinkDocTypeForSource<"DRIVE">
  }) {
    const { logger } = this
    const file = await this.googleDriveFilesService
      .streamConnectedFile({ userId: owner.id, link })
      .catch(function answerDriveFailure(error: unknown) {
        if (!(error instanceof DriveFileError)) throw error

        logger.warn(
          `Reading book ${book._id} from Drive failed: ${error.message}`,
        )

        throw toSourceFailure(error)
      })

    if (!file) throw new NotFoundException()

    return {
      headers: toServedFileHeaders(book),
      stream: file.stream,
      size: file.size,
      expectedSize: file.expectedSize,
    }
  }

  /**
   * Streams a book's file from the server of its connector, through the
   * connector's connection: the password never leaves
   * `ConnectorConnectionService`.
   */
  private async streamConnectorBook({
    owner,
    couchName,
    book,
    link,
  }: {
    owner: Pick<UserPostgresEntity, "id">
    couchName: string
    book: Pick<BookDocType, "_id" | "metadata" | "metadataSourcePriority">
    link: Exclude<ServedLink, { type: "DRIVE" }>
  }) {
    const { logger } = this
    const file = await this.connectorConnectionService
      .streamConnectedFile({ userId: owner.id, email: couchName, link })
      .catch(function answerConnectorFailure(error: unknown) {
        if (!(error instanceof ConnectorServerError)) throw error

        logger.warn(
          `Reading book ${book._id} from its connector's server (${link.type}) failed: status ${toAnsweredStatus(error.cause) ?? "none"}`,
        )

        throw toConnectorFailure(error.cause)
      })

    if (!file) throw new NotFoundException()

    return {
      headers: toServedFileHeaders(book),
      stream: file.stream,
      size: file.size,
      expectedSize: file.expectedSize,
    }
  }
}
