import type {
  BookDocType,
  CollectionDocType,
  ObokuErrorCode,
  TagsDocType,
} from "@oboku/shared"
import type {
  SyncReportDto,
  SyncReportEntryDto,
  SyncReportRelationDto,
} from "./sync-report.dto.js"

type RecordedEntry = Omit<SyncReportEntryDto, "linkedTo"> & {
  linkedTo?: Map<string, SyncReportRelationDto>
}

const toEntryKey = (rx_model: SyncReportEntryDto["rx_model"], id: string) =>
  `${rx_model}:${id}`

export class SyncReport {
  protected readonly report = {
    created_at: new Date().toISOString(),
    ended_at: new Date().toISOString(),
  }

  protected readonly entries = new Map<string, RecordedEntry>()

  protected readonly references: Record<string, string> = {}

  protected errorCode: ObokuErrorCode | null = null

  protected hasDifferentProviderCredentials = false

  constructor(
    protected librarySyncId: string,
    protected userName: string,
  ) {}

  end() {
    this.report.ended_at = new Date().toISOString()
  }

  fail(errorCode: ObokuErrorCode) {
    this.errorCode = errorCode
  }

  protected hasEntry(rx_model: SyncReportEntryDto["rx_model"], id: string) {
    return this.entries.has(toEntryKey(rx_model, id))
  }

  protected addEntry(entry: RecordedEntry) {
    this.entries.set(toEntryKey(entry.rx_model, entry.id), entry)
  }

  protected getOrCreateEntry(
    rx_model: SyncReportEntryDto["rx_model"],
    { id, label }: { id: string; label?: string | null },
  ) {
    const found = this.entries.get(toEntryKey(rx_model, id))

    if (found) return found

    const entry: RecordedEntry = {
      id,
      rx_model,
      label: label || undefined,
    }

    this.addEntry(entry)

    return entry
  }

  protected getOrCreateLinkedTo(entry: RecordedEntry) {
    entry.linkedTo ??= new Map()

    return entry.linkedTo
  }

  protected getBookLabel(item: Partial<BookDocType>) {
    return item.metadata
      ?.find((entry) => entry.type === "link")
      ?.title?.toString()
  }

  protected getCollectionLabel(item: Partial<CollectionDocType>) {
    const title = item.metadata?.find(({ type }) => type === "link")?.title

    return typeof title === "string" ? title : title?.en
  }

  upsertReference(id: string | undefined, label: string) {
    if (!id) return this

    this.references[id] = label
  }

  addItem(
    rx_model: SyncReportEntryDto["rx_model"],
    { id, label }: { id: string; label?: string },
  ) {
    const item = this.getOrCreateEntry(rx_model, { id, label })

    if (!item.updated && !item.deleted) {
      item.added = true
    }

    if (label !== undefined) {
      this.upsertReference(id, label)
    }
  }

  addBook(id: string, label?: string) {
    this.addItem("book", { id, label })
  }

  updateBook(bookId: string) {
    const item = this.getOrCreateEntry("book", { id: bookId })

    if (!item.added && !item.deleted) {
      item.updated = true
    }
  }

  deleteBook(bookId: string) {
    const item = this.getOrCreateEntry("book", { id: bookId })

    if (!item.added && !item.updated) {
      item.deleted = true
    }
  }

  addLink(id: string) {
    this.addItem("link", { id })
  }

  updateLink(id: string) {
    const item = this.getOrCreateEntry("link", { id })

    if (!item.added && !item.deleted) {
      item.updated = true
    }
  }

  addTag(tag: Partial<TagsDocType> & { _id: string }) {
    this.addItem("tag", { id: tag._id, label: tag.name || undefined })
  }

  updateTag(id: string) {
    if (this.hasEntry("tag", id)) {
      return
    }

    this.addEntry({
      id,
      rx_model: "tag",
      updated: true,
    })
  }

  addOrUpdateBookToTag({
    book,
    tag,
  }: {
    book: Partial<BookDocType> & { _id: string }
    tag: Partial<TagsDocType> & { _id: string }
  }) {
    const foundTag = this.getOrCreateEntry("tag", {
      id: tag._id,
      label: tag.name,
    })
    const linkedTo = this.getOrCreateLinkedTo(foundTag)

    if (!linkedTo.has(book._id)) {
      linkedTo.set(book._id, {
        id: book._id,
        label: this.getBookLabel(book),
        rx_model: "book",
      })
      this.updateTag(tag._id)
    }
  }

  addOrUpdateTagsToBook({
    book,
    tags,
  }: {
    book: Partial<BookDocType> & { _id: string }
    tags: (Partial<TagsDocType> & { _id: string })[]
  }) {
    const item = this.getOrCreateEntry("book", {
      id: book._id,
      label: this.getBookLabel(book),
    })
    const linkedTo = this.getOrCreateLinkedTo(item)

    for (const tag of tags) {
      if (!linkedTo.has(tag._id)) {
        linkedTo.set(tag._id, {
          id: tag._id,
          label: tag.name || undefined,
          rx_model: "tag",
        })
        this.updateBook(book._id)
      }
    }
  }

  deleteTag(id: string) {
    if (this.hasEntry("tag", id)) {
      return
    }

    this.addEntry({
      id,
      rx_model: "tag",
      deleted: true,
    })
  }

  addCollection(item: Partial<CollectionDocType> & { _id: string }) {
    this.addItem("obokucollection", {
      id: item._id,
      label: this.getCollectionLabel(item),
    })
  }

  updateCollection(id: string) {
    if (this.hasEntry("obokucollection", id)) {
      return
    }

    this.addEntry({
      id,
      rx_model: "obokucollection",
      updated: true,
    })
  }

  addCollectionsToBook({
    collections,
    book,
  }: {
    book: Partial<BookDocType> & { _id: string }
    collections: (Partial<CollectionDocType> & { _id: string })[]
  }) {
    const item = this.getOrCreateEntry("book", {
      id: book._id,
      label: this.getBookLabel(book),
    })
    const linkedTo = this.getOrCreateLinkedTo(item)

    for (const collection of collections) {
      if (!linkedTo.has(collection._id)) {
        linkedTo.set(collection._id, {
          id: collection._id,
          label: this.getCollectionLabel(collection),
          rx_model: "obokucollection",
        })

        this.updateBook(book._id)
      }
    }
  }

  addBooksToCollection({
    collection,
    books,
  }: {
    books: (Partial<BookDocType> & { _id: string })[]
    collection: Partial<CollectionDocType> & { _id: string }
  }) {
    const item = this.getOrCreateEntry("obokucollection", {
      id: collection._id,
      label: this.getCollectionLabel(collection),
    })
    const linkedTo = this.getOrCreateLinkedTo(item)

    for (const book of books) {
      if (!linkedTo.has(book._id)) {
        linkedTo.set(book._id, {
          id: book._id,
          label: this.getBookLabel(book),
          rx_model: "book",
        })

        this.updateCollection(collection._id)
      }
    }
  }

  fetchBookMetadata(bookId: string) {
    const item = this.getOrCreateEntry("book", { id: bookId })

    item.fetchedMetadata = true
  }

  /** Record that at least one book was synced but could not be refreshed (link uses different connector/credentials). */
  bookHasDifferentLink(bookId: string) {
    this.hasDifferentProviderCredentials = true
    const item = this.getOrCreateEntry("book", { id: bookId })

    item.hasDifferentProviderCredentials = true
  }

  /** Record that at least one collection was synced but could not be refreshed (link uses different connector/credentials). */
  collectionHasDifferentLink(collectionId: string) {
    this.hasDifferentProviderCredentials = true
    const item = this.getOrCreateEntry("obokucollection", {
      id: collectionId,
    })

    item.hasDifferentProviderCredentials = true
  }

  prepare() {
    const state: SyncReportDto["state"] =
      this.errorCode === null ? "success" : "error"
    const { references } = this

    return {
      created_at: this.report.created_at,
      ended_at: this.report.ended_at,
      report: Array.from(this.entries.values(), function toLabeledEntry(entry) {
        return {
          ...entry,
          label: entry.label ?? references[entry.id] ?? entry.id,
          linkedTo:
            entry.linkedTo &&
            Array.from(
              entry.linkedTo.values(),
              function toLabeledRelation(linked) {
                return {
                  ...linked,
                  label: linked.label ?? references[linked.id],
                }
              },
            ),
        }
      }),
      datasource_id: this.librarySyncId,
      user_name: this.userName,
      state,
      error_code: this.errorCode,
      has_different_provider_credentials: this.hasDifferentProviderCredentials,
    }
  }
}
