export class WebdavConnectorsMigrationResponseDto {
  usersMigrated!: number
  connectorsCreated!: number
}

export class ConnectorUrlSchemesMigrationResponseDto {
  usersMigrated!: number
  connectorsUpdated!: number
}

export class KoofrDirectivesMigrationResponseDto {
  usersMigrated!: number
  librarySyncsUpdated!: number
}

export class BookListsMigrationResponseDto {
  usersMigrated!: number
  booksUpdated!: number
  listsUpdated!: number
  /** The documents that CouchDB refused, left for the next run. */
  refusedWrites!: number
}

export class ResourceIdMigrationResponseDto {
  usersMigrated!: number
  linksUpdated!: number
  collectionsUpdated!: number
}

export class ShelfCoverKeysMigrationResponseDto {
  storageStrategy!: "fs" | "s3"
  ranOnUsers!: number
  renamed!: number
  skippedDestinationExists!: number
  skippedSourceMissing!: number
}

export class RefreshTokenCreatedAtResetResponseDto {
  updated!: number
}
