import { isDeadlineReason, RemoteRequestError } from "./remoteRequestError.js"

/**
 * The failure of a request made with Node's `fetch`, or `error` when it is
 * not one. `fetch` rejects a request that got no answer, and errors a body
 * that stops, with a `TypeError` whose `cause` is Node's error. A signal
 * that aborts the request rejects it with its reason: an `AbortError`, or
 * the `TimeoutError` of `AbortSignal.timeout`. `response.json()` rejects a
 * body that is not JSON with a `SyntaxError`.
 */
export const toFetchFailure = (error: unknown) => {
  const isNetworkFailure =
    error instanceof TypeError && error.cause instanceof Error
  const isAborted = error instanceof DOMException && error.name === "AbortError"

  if (isDeadlineReason(error)) {
    return new RemoteRequestError("timed-out", error.message, { cause: error })
  }

  if (isNetworkFailure || isAborted) {
    return new RemoteRequestError("no-answer", error.message, { cause: error })
  }

  if (error instanceof SyntaxError) {
    return new RemoteRequestError("unreadable-answer", error.message, {
      cause: error,
    })
  }

  return error
}
