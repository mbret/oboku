import { msg } from "@lingui/core/macro"
import type { I18n } from "@lingui/core"
import type { FieldError } from "react-hook-form"

/**
 * The helper text for a form field's error, in the language of `i18n`.
 * During render, pass the `i18n` of `useLingui()`.
 */
export const errorToHelperText = (
  error: FieldError | undefined,
  { i18n }: { i18n: I18n },
) => {
  if (!error?.type) return error?.message

  switch (error.type) {
    case "required":
      return i18n._(msg`Required`)
    case "pattern":
      return error.message ?? i18n._(msg`Invalid value`)
    case "minLength":
      return i18n._(msg`Value too short`)
    default:
      return error.message || i18n._(msg`Invalid value`)
  }
}
