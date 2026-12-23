import type { I18n } from "@lingui/core"
import { msg } from "@lingui/core/macro"
import type { LibrarySyncWarningCode } from "@oboku/shared"

const warningMessages = {
  "crawl-limit-reached": msg`The catalog is larger than one sync can read, so some books may be missing. Add several syncs that each read a smaller feed.`,
} satisfies Record<LibrarySyncWarningCode, unknown>

export const librarySyncWarningToMessage = (
  warningCode: LibrarySyncWarningCode,
  { i18n }: { i18n: I18n },
) => i18n._(warningMessages[warningCode])
