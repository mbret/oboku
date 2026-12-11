import { ObokuErrorCode, ObokuSharedError } from "@oboku/shared"
import type { AxiosError } from "axios"
import { isRecord } from "./isRecord.js"
import { isNonPublicAddressError } from "./publicAddress.js"
import { SourceRequestError } from "./sourceRequestError.js"

const UNANSWERED_REQUEST_ERROR_NAMES = [
  "AbortError",
  "TimeoutError",
  "FetchError",
]

const isRequestFailureShape = (error: unknown) =>
  isRecord(error) &&
  (typeof error.code === "string" ||
    (typeof error.name === "string" &&
      UNANSWERED_REQUEST_ERROR_NAMES.includes(error.name)))

/**
 * Whether a request got no answer, or an answer that stopped. Node names a
 * failed connection, DNS lookup or TLS handshake with a string `code`.
 * Node's `fetch` rejects with a `TypeError` whose `cause` is that error. A
 * deadline or a cancel ends a request with an `AbortError` or a
 * `TimeoutError`.
 *
 * A Node programmer error, such as `ERR_INVALID_ARG_TYPE`, also carries a
 * string `code`.
 */
export const isUnansweredRequest = (error: unknown) =>
  isRequestFailureShape(error) ||
  (error instanceof TypeError && isRequestFailureShape(error.cause))

/**
 * The failure of an axios request that accepts every status, so that axios
 * fails only when the request got no answer, or one that stopped. The
 * failure keeps only the message and code of `error`: the AxiosError holds
 * the request's URL and headers in its config and request, with whatever
 * credentials they carry, such as a password in the query or an
 * Authorization header. So can its causes: Node keeps the URL as `base` when
 * a redirect leads to an invalid URL.
 *
 * @returns an `ObokuSharedError` for an address that oboku refuses to
 * request, and a `no-answer` otherwise.
 */
export const toAxiosRequestFailure = (
  description: string,
  error: AxiosError | Error,
) => {
  const failure = Object.assign(new Error(`${description}: ${error.message}`), {
    code: "code" in error ? error.code : undefined,
  })

  if (isNonPublicAddressError(error)) {
    return new ObokuSharedError(
      ObokuErrorCode.ERROR_ADDRESS_NOT_ALLOWED,
      failure,
    )
  }

  return new SourceRequestError("no-answer", failure.message, {
    cause: failure,
  })
}
