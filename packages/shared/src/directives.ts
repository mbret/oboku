const BASE_DETECTION_REGEX = `\\[oboku\\~[^\\]]*\\]`

/** The directive that keeps a folder from being a shelf: `[oboku~not-shelf]`. */
const NOT_SHELF_DIRECTIVE = "not-shelf"

/**
 * The former name of `not-shelf`. Folder names and the directives that library
 * syncs store keep it, so oboku reads it but never writes it.
 */
const LEGACY_NOT_SHELF_DIRECTIVE = "no_collection"

const isNotShelfDirective = (directive: string) =>
  directive === NOT_SHELF_DIRECTIVE || directive === LEGACY_NOT_SHELF_DIRECTIVE

/**
 * The stored directives of an item, with `not-shelf` turned on or off.
 * Turning it off removes its former name too.
 */
export const toggleNotShelfDirective = (
  directives: ReadonlyArray<string>,
): string[] => {
  const otherDirectives = directives.filter(
    (directive) => !isNotShelfDirective(directive),
  )
  const isStoredAsNotAShelf = otherDirectives.length < directives.length

  return isStoredAsNotAShelf
    ? otherDirectives
    : [...otherDirectives, NOT_SHELF_DIRECTIVE]
}

/**
 * The directives in a name, without their `[oboku~` and `]`:
 * "foo [oboku~tags~bar]" gives `["tags~bar"]`.
 */
export const toDirectivesOfName = (name: string) =>
  name
    .match(/(\[oboku~[^\]]*\])+/gi)
    ?.map((str) => str.replace(/\[oboku~/, "").replace(/\]/, "")) ?? []

/**
 * Will extract any oboku normalized metadata that exist in the resource id string.
 * Use this method to enrich the content that is being synchronized
 * @example
 * "foo [oboku~not-shelf]" -> { isNotAShelf: true }
 * "foo [oboku~tags~bar]" -> { tags: ['bar'] }
 * "foo [oboku~tags~bar,bar2]" -> { tags: ['bar', 'bar2'] }
 */
export const extractDirectivesFromName = (name: string) =>
  extractDirectives(toDirectivesOfName(name))

/**
 * What a list of directives means, such as the directives of a name or those
 * a library sync stores for an item.
 */
export const extractDirectives = (
  directives: ReadonlyArray<string>,
): {
  isNotAShelf: boolean
  tags: string[]
  isIgnored: boolean
  direction: "rtl" | "ltr" | undefined
  isbn?: string | undefined
  series: boolean | undefined
  year?: string | undefined
  ignoreMetadataFile: boolean
  ignoreMetadataProviders: boolean
  isWebtoon: boolean
  metadataTitle?: string | undefined
  googleVolumeId?: string | undefined
  metadataProviderOnly?: string | undefined
} => {
  let isNotAShelf = false
  let tags: string[] = []
  let isIgnored = false
  let direction: "rtl" | "ltr" | undefined
  let year: string | undefined
  let isbn: string | undefined
  let series: boolean | undefined
  let ignoreMetadataFile = false
  let ignoreMetadataProviders = false
  let metadataTitle: string | undefined
  let isWebtoon = false
  let googleVolumeId: string | undefined
  let metadataProviderOnly: string | undefined

  directives.forEach((directive) => {
    if (isNotShelfDirective(directive)) {
      isNotAShelf = true
    }

    if (directive === "webtoon") {
      isWebtoon = true
    }

    if (directive.startsWith("google-volume-id~")) {
      const value = directive.replace(/google-volume-id~/, "")
      googleVolumeId = value
    }

    if (directive.startsWith("metadata-ignore-file")) {
      ignoreMetadataFile = true
    }

    if (directive.startsWith("metadata-ignore-sources")) {
      ignoreMetadataProviders = true
    }

    if (directive.startsWith("metadata-title~")) {
      const value = directive.replace(/metadata-title~/, "")
      metadataTitle = value
    }

    if (directive.startsWith("metadata-source-")) {
      // Extract the pattern metadata-source-{foo}-only
      const match = directive.match(/^metadata-source-(.+)-only$/)
      if (match) {
        metadataProviderOnly = match[1] // This captures the dynamic 'foo' part
      }
    }

    if (directive === "ignore") {
      isIgnored = true
    }

    if (directive === "series") {
      series = true
    }

    if (directive.startsWith("year~")) {
      const value = directive.replace(/year~/, "")
      year = value
    }

    if (directive.startsWith("direction~")) {
      const value = directive.replace(/direction~/, "")
      if (value === "ltr" || value === "rtl") {
        direction = value
      }
    }

    if (directive.startsWith("isbn~")) {
      const value = directive.replace(/isbn~/, "")
      isbn = value
    }

    if (directive.startsWith("tags~")) {
      const newTags: string[] | undefined = directive
        .replace(/tags~/, "")
        .split(",")
      tags = [...tags, ...(newTags || [])]
    }
  })

  return {
    series,
    isNotAShelf,
    tags,
    isIgnored,
    direction,
    isbn,
    year,
    ignoreMetadataFile,
    ignoreMetadataProviders,
    isWebtoon,
    metadataTitle,
    googleVolumeId,
    metadataProviderOnly,
  }
}

export const removeDirectiveFromString = (str: string) =>
  str
    .replace(new RegExp(`( ${BASE_DETECTION_REGEX})+`, "ig"), "")
    .replace(new RegExp(`(${BASE_DETECTION_REGEX} )+`, "ig"), "")
    .replace(new RegExp(`(${BASE_DETECTION_REGEX})+`, "ig"), "")
