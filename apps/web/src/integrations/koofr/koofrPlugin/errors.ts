import { t } from "@lingui/core/macro"
import { KoofrApiError } from "@oboku/shared"
import { isXMLHttpResponseError } from "../../../http/httpClient.web"

/** Koofr answers a wrong email or app password with a 401. A 403 refuses one file, not the app password. */
const isAppPasswordRefused = (error: unknown) =>
  (error instanceof KoofrApiError || isXMLHttpResponseError(error)) &&
  error.status === 401

/** An answer without an error body, such as a gateway error, carries no message from Koofr. */
const hasNoKoofrMessage = (error: unknown) =>
  error instanceof KoofrApiError && !error.message

export const toKoofrUserError = (error: unknown) => {
  if (isAppPasswordRefused(error)) {
    return new Error(
      t`Koofr refused the app password. Check the email and app password of the connector.`,
    )
  }

  if (hasNoKoofrMessage(error)) {
    return new Error(t`Koofr could not answer. Try again later.`)
  }

  return error
}
