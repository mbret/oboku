import { isDeadlineReason, RemoteRequestError } from "./remoteRequestError.js"

/**
 * Settles as the request to a source `pending` does, unless `signal` aborts
 * first: it then rejects with a `timed-out` once its deadline passed, and a
 * `no-answer` otherwise. It stops listening to the signal once `pending`
 * settles, so the signal does not keep what `pending` resolved with.
 */
export const settleUnlessAborted = <TValue>(
  pending: Promise<TValue>,
  signal: AbortSignal,
) =>
  new Promise<TValue>(function raceWithAbort(resolve, reject) {
    const rejectWithAbortReason = () =>
      reject(
        new RemoteRequestError(
          isDeadlineReason(signal.reason) ? "timed-out" : "no-answer",
          "The source did not answer before the deadline",
          { cause: signal.reason },
        ),
      )

    signal.addEventListener("abort", rejectWithAbortReason, { once: true })
    pending.then(resolve, reject).finally(function stopListeningToAbort() {
      signal.removeEventListener("abort", rejectWithAbortReason)
    })
  })
