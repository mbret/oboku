import type { I18n, MessageDescriptor } from "@lingui/core"
import { msg, t } from "@lingui/core/macro"
import {
  catalogUrlFromIdentifier,
  inferIdentifierScheme,
  normalizeIdentifierScheme,
  type KnownMetadataIdentifierScheme,
  normalizeGtin,
  normalizeIsbn,
  parseUrn,
} from "@prose-reader/archive-reader"
import { isHttpUrl } from "@oboku/shared"

export const CUSTOM_SCHEME_OPTION = "custom"

export const DEFAULT_IDENTIFIER_SCHEME = "ISBN"

type IdentifierSchemeTemplate = {
  label: MessageDescriptor
  placeholder?: string
  validate?: (value: string) => true | string
}

/**
 * Catalog values are checked against the link the writer would build for them:
 * a value the catalog cannot address has nowhere to live in a container that
 * only stores links.
 */
const isCatalogAddressable = (scheme: string, value: string): boolean =>
  catalogUrlFromIdentifier({ scheme, value }) !== undefined

/**
 * Keyed by the reader's scheme union so a scheme added upstream fails to
 * compile until it is given a label and, where the format is checkable, a
 * validator. Declaration order is the order the picker offers them in.
 */
const IDENTIFIER_SCHEME_TEMPLATES: Record<
  KnownMetadataIdentifierScheme,
  IdentifierSchemeTemplate
> = {
  ISBN: {
    label: msg`ISBN`,
    placeholder: "9783161484100",
    validate: function validateIsbn(value) {
      return normalizeIsbn(value) !== undefined
        ? true
        : t`Not a recognizable ISBN-10 or ISBN-13`
    },
  },
  GoogleBooks: {
    label: msg`Google Books id`,
    placeholder: "zyTCAlFPjgYC",
    validate: function validateGoogleBooksId(value) {
      return isCatalogAddressable("GoogleBooks", value)
        ? true
        : t`Not a Google Books volume id`
    },
  },
  GTIN: {
    label: msg`GTIN / barcode`,
    placeholder: "9783161484100",
    validate: function validateGtin(value) {
      return normalizeGtin(value) !== undefined
        ? true
        : t`Not a recognizable 8, 12, 13 or 14 digit GTIN`
    },
  },
  OpenLibrary: {
    label: msg`Open Library`,
    placeholder: "/books/OL7353617M",
    validate: function validateOpenLibraryKey(value) {
      return isCatalogAddressable("OpenLibrary", value)
        ? true
        : t`Not an Open Library id, e.g. /books/OL7353617M or OL7353617M`
    },
  },
  ProjectGutenberg: {
    label: msg`Project Gutenberg`,
    placeholder: "2701",
    validate: function validateProjectGutenbergId(value) {
      return isCatalogAddressable("ProjectGutenberg", value)
        ? true
        : t`Not a Project Gutenberg ebook number`
    },
  },
  DOI: {
    label: msg`DOI`,
    placeholder: "10.1000/182",
    validate: function validateDoi(value) {
      return isCatalogAddressable("DOI", value)
        ? true
        : t`Not a DOI, e.g. 10.1000/182`
    },
  },
  UUID: {
    label: msg`UUID`,
    placeholder: "urn:uuid:f81d4fae-7dec-11d0-a765-00a0c91e6bf6",
    validate: function validateUuid(value) {
      return inferIdentifierScheme(value) === "UUID"
        ? true
        : t`Not a UUID, e.g. urn:uuid:f81d4fae-7dec-11d0-a765-00a0c91e6bf6`
    },
  },
  URN: {
    label: msg`URN`,
    placeholder: "urn:nbn:de:101:1-2011",
    validate: function validateUrn(value) {
      return parseUrn(value) !== undefined
        ? true
        : t`Not a URN, e.g. urn:nbn:de:101:1-2011`
    },
  },
  URL: {
    label: msg`URL`,
    placeholder: "https://example.com/book",
    validate: function validateUrl(value) {
      return isHttpUrl(value) ? true : t`Not an http(s) URL`
    },
  },
  Unknown: {
    label: msg`No scheme`,
  },
}

const SCHEME_TEMPLATE_ENTRIES = Object.entries(IDENTIFIER_SCHEME_TEMPLATES)

const TEMPLATES_BY_SCHEME = new Map<string, IdentifierSchemeTemplate>(
  SCHEME_TEMPLATE_ENTRIES,
)

export const IDENTIFIER_SCHEME_OPTIONS = SCHEME_TEMPLATE_ENTRIES.map(
  function toSchemeOption([scheme, { label }]) {
    return { scheme, label }
  },
)

const templateFor = (scheme: string): IdentifierSchemeTemplate | undefined =>
  TEMPLATES_BY_SCHEME.get(normalizeIdentifierScheme(scheme))

export const isPredefinedIdentifierScheme = (scheme: string): boolean =>
  templateFor(scheme) !== undefined

export const identifierSchemeLabel = (scheme: string, i18n: I18n): string => {
  const label = templateFor(scheme)?.label

  return label ? i18n._(label) : scheme
}

export const identifierValuePlaceholder = (
  scheme: string,
): string | undefined => templateFor(scheme)?.placeholder

export const validateIdentifierScheme = (scheme: string): true | string =>
  scheme.trim() === "" ? t`Required` : true

export const validateIdentifierValue = (
  scheme: string,
  value: string,
): true | string => {
  const trimmed = value.trim()

  if (trimmed === "") return t`Required`

  return templateFor(scheme)?.validate?.(trimmed) ?? true
}
