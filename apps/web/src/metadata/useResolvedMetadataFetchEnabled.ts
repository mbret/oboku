import {
  type BookDocType,
  type ShelfDocType,
  type MetadataFetchOverride,
  resolveMetadataFetchEnabled,
} from "@oboku/shared"
import type { DeepReadonlyObject } from "rxdb"
import type { I18n, MessageDescriptor } from "@lingui/core"
import { msg } from "@lingui/core/macro"
import { useIsBookProtected } from "../books/states"
import { useIsShelfProtected } from "../shelves/useIsShelfProtected"

type Target =
  | {
      kind: "book"
      book?: DeepReadonlyObject<BookDocType> | null
    }
  | {
      kind: "shelf"
      shelf?: DeepReadonlyObject<ShelfDocType> | null
    }

type Result = {
  /** What the user explicitly persisted (`undefined`/`null` when "default"). */
  override: MetadataFetchOverride
  /** Whether the item is currently protected (any related tag has `isProtected`). */
  isProtected: boolean | undefined
  /**
   * Final policy: `true` if external metadata fetching should run.
   * `undefined` while the protection state is loading.
   */
  resolved: boolean | undefined
}

/**
 * Short human label for the persisted override (the tri-state surfaced to the
 * user as "Default / Always / Never").
 */
export const formatMetadataFetchOverride = (
  override: MetadataFetchOverride,
  i18n: I18n,
): string => {
  if (override === true) return i18n._(msg`Always`)
  if (override === false) return i18n._(msg`Never`)
  return i18n._(
    msg({ message: "Default", context: "metadata fetching policy" }),
  )
}

const getCurrentFetchingMessage = (
  resolved: boolean,
  isProtected: boolean,
): MessageDescriptor => {
  if (resolved) {
    return isProtected
      ? msg`currently fetching external metadata (this item is protected)`
      : msg`currently fetching external metadata (this item is not protected)`
  }

  return isProtected
    ? msg`currently not fetching external metadata (this item is protected)`
    : msg`currently not fetching external metadata (this item is not protected)`
}

/**
 * Long human label combining the persisted policy with the current resolved
 * behaviour. Used as the `secondary` text on list items that open the policy
 * dialog.
 */
export const formatMetadataFetchSecondary = (
  {
    override,
    isProtected,
    resolved,
  }: {
    override: MetadataFetchOverride
    isProtected: boolean | undefined
    resolved: boolean | undefined
  },
  i18n: I18n,
): string => {
  const policy = formatMetadataFetchOverride(override, i18n)

  if (isProtected === undefined || resolved === undefined) {
    return policy
  }

  const currentFetching = i18n._(
    getCurrentFetchingMessage(resolved, isProtected),
  )

  return i18n._(msg`${policy} — ${currentFetching}`)
}

const getDefaultDescriptionMessage = (
  resolved: boolean,
  isProtected: boolean,
): MessageDescriptor => {
  if (resolved) {
    return isProtected
      ? msg`Currently fetching because this item is protected.`
      : msg`Currently fetching because this item is not protected.`
  }

  return isProtected
    ? msg`Currently not fetching because this item is protected.`
    : msg`Currently not fetching because this item is not protected.`
}

/**
 * Description used under the "Default" radio inside the policy dialog. Mirrors
 * the resolved behaviour without repeating the policy name.
 */
export const formatMetadataFetchDefaultDescription = (
  {
    isProtected,
    resolved,
  }: {
    isProtected: boolean | undefined
    resolved: boolean | undefined
  },
  i18n: I18n,
): string => {
  if (isProtected === undefined || resolved === undefined) {
    return i18n._(msg`Decide based on protection.`)
  }

  return i18n._(getDefaultDescriptionMessage(resolved, isProtected))
}

/**
 * Computes the effective metadata-fetch policy for a book or a shelf
 * using the same rule as the server (`resolveMetadataFetchEnabled`). UI uses
 * this to surface the current behaviour and to disable refresh entry points
 * when the policy is "never".
 */
export const useResolvedMetadataFetchEnabled = (target: Target): Result => {
  const bookProtection = useIsBookProtected(
    target.kind === "book" ? target.book : null,
  )
  const shelfProtection = useIsShelfProtected(
    target.kind === "shelf" ? target.shelf : null,
  )

  const isProtected =
    target.kind === "book" ? bookProtection.data : shelfProtection.data

  const override =
    target.kind === "book"
      ? target.book?.metadataFetchEnabled
      : target.shelf?.metadataFetchEnabled

  const resolved =
    isProtected === undefined
      ? undefined
      : resolveMetadataFetchEnabled(override, isProtected)

  return { override, isProtected, resolved }
}
