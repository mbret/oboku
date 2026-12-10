import type { AxiosError } from "axios"
import { isRecord } from "./isRecord.js"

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
 * failed connection, DNS lookup or TLS handshake with a string `code`, which
 * axios, node-fetch and `toRequestFailure` keep. Node's `fetch` rejects with a
 * `TypeError` whose `cause` is that error. A deadline or a cancel ends a
 * request with an `AbortError` or a `TimeoutError`, and node-fetch, under the
 * webdav library, names its other failures `FetchError`.
 *
 * A Node programmer error, such as `ERR_INVALID_ARG_TYPE`, also carries a
 * string `code`.
 */
export const isUnansweredRequest = (error: unknown) =>
  isRequestFailureShape(error) ||
  (error instanceof TypeError && isRequestFailureShape(error.cause))

/**
 * Keeps only the message and code of a failed request. The AxiosError holds
 * the request's URL and headers in its config and request, with whatever
 * credentials they carry: a password in the query, an Authorization header.
 * So can its causes: Node keeps the URL as `base` when a redirect leads to an
 * invalid URL.
 */
export const toRequestFailure = (description: string, error: AxiosError) =>
  Object.assign(new Error(`${description}: ${error.message}`), {
    code: error.code,
  })
