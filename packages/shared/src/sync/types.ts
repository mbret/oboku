import type {
  SourceType,
  LibrarySyncWarningCode,
  LinkDataForSource,
} from "../db/docTypes"

type NameWithMetadata = string
type ISOString = string

/**
 * Sync item; generic in the source type so linkData is typed per source.
 * linkData carries the plugin-specific identity and access fields for this item.
 */
export type SynchronizeAbleItem<TSourceType extends SourceType = SourceType> = {
  type: `file` | `folder`
  name: NameWithMetadata
  items?: SynchronizeAbleItem<TSourceType>[]
  modifiedAt: ISOString
  tags?: string[]
  linkData: LinkDataForSource<TSourceType>
}

/**
 * Result of a source plugin's sync; generic in the source type.
 */
export type SynchronizeAbleLibrarySync<
  TSourceType extends SourceType = SourceType,
> = {
  items: SynchronizeAbleItem<TSourceType>[]
  /**
   * Set when the listing stopped before it read the whole source, so items
   * that the source holds can be missing.
   */
  isPartial?: boolean
  /** What to tell the user about a listing that is partial. */
  warningCode?: LibrarySyncWarningCode
}
