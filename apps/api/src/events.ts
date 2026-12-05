import { SourceType, SourceApiCredentials } from "@oboku/shared"

export enum Events {
  BOOKS_METADATA_REFRESH = "books.metadata.refresh",
  SHELF_METADATA_REFRESH = "shelf.metadata.refresh",
}

export class BooksMetadataRefreshEvent {
  constructor(
    public data: {
      bookId: string
      providerCredentials: SourceApiCredentials<SourceType>
      email: string
    },
  ) {}
}

export class ShelfMetadataRefreshEvent {
  constructor(
    public data: {
      shelfId: string
      providerCredentials: SourceApiCredentials<SourceType>
      soft: boolean
      email: string
    },
  ) {}
}
