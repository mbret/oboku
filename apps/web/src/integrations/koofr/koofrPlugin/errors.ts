import { KoofrApiError } from "@oboku/shared"
import { isXMLHttpResponseError } from "../../../http/httpClient.web"

/** Koofr answers a wrong email or app password with a 401. A 403 refuses one file, not the app password. */
const isAppPasswordRefused = (error: unknown) =>
  (error instanceof KoofrApiError || isXMLHttpResponseError(error)) &&
  error.status === 401

export const toKoofrUserError = (error: unknown) =>
  isAppPasswordRefused(error)
    ? new Error(
        "Koofr refused the app password. Check the email and app password of the connector.",
      )
    : error
