import axios from "axios"
import { findNonPublicAddressError } from "./publicAddress.js"
import { isDeadlineReason, RemoteRequestError } from "./remoteRequestError.js"

/**
 * The failure of an axios request that accepts every status, made with
 * `signal`. axios then fails when the request gets no answer, when the
 * answer stops, or when a redirect fails. The failure keeps only the message
 * and code of `error`: the AxiosError holds the request's URL and headers in
 * its config and request, with whatever credentials they carry, such as a
 * password in the query or an Authorization header. So can its causes: Node
 * keeps the URL as `base` when a redirect leads to an invalid URL.
 *
 * axios fails a request that `signal` aborts with a `CanceledError`, which
 * drops the reason of `signal`, so the deadline is read from `signal`.
 *
 * The error of a fetch answer's stream, such as node-fetch's "Premature
 * close", maps the same way, to a `no-answer`.
 *
 * @returns the `NonPublicAddressError` for an address that oboku refuses to
 * request, a `timed-out` once the deadline of `signal` passed, and a
 * `no-answer` otherwise.
 */
export const toAxiosRequestFailure = (
  description: string,
  error: Error,
  signal: AbortSignal | undefined,
) => {
  const refusal = findNonPublicAddressError(error)

  if (refusal) return refusal

  const failure = Object.assign(new Error(`${description}: ${error.message}`), {
    code: "code" in error ? error.code : undefined,
  })
  const isPastDeadline =
    axios.isCancel(error) && isDeadlineReason(signal?.reason)

  return new RemoteRequestError(
    isPastDeadline ? "timed-out" : "no-answer",
    failure.message,
    { cause: failure },
  )
}
