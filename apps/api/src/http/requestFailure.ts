import { findNonPublicAddressError } from "./publicAddress.js"
import { RemoteRequestError } from "./remoteRequestError.js"

/**
 * The failure of an axios request that accepts every status. axios then
 * fails when the request gets no answer, when the answer stops, or when a
 * redirect fails. The failure keeps only the message and code of `error`:
 * the AxiosError holds the request's URL and headers in its config and
 * request, with whatever credentials they carry, such as a password in the
 * query or an Authorization header. So can its causes: Node keeps the URL as
 * `base` when a redirect leads to an invalid URL.
 *
 * @returns the `NonPublicAddressError` for an address that oboku refuses to
 * request, and a `no-answer` otherwise.
 */
export const toAxiosRequestFailure = (description: string, error: Error) => {
  const refusal = findNonPublicAddressError(error)

  if (refusal) return refusal

  const failure = Object.assign(new Error(`${description}: ${error.message}`), {
    code: "code" in error ? error.code : undefined,
  })

  return new RemoteRequestError("no-answer", failure.message, {
    cause: failure,
  })
}
