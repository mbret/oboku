import { PassThrough, type Readable } from "node:stream"
import { isHttpUrl } from "@oboku/shared"
import axios, { type AxiosResponse } from "axios"
import { toAxiosRequestFailure } from "./requestFailure.js"
import { RemoteRequestError } from "./remoteRequestError.js"
import { getUserAddressRequestOptions } from "./userAddressAgents.js"

/** How long a server may take to start its answer. */
export const RESPONSE_TIMEOUT_MS = 60_000

const acceptEveryStatus = () => true

/**
 * Asks a server for the file as it is: axios decompresses a compressed answer
 * but keeps its `Content-Length`, which counts the compressed bytes.
 */
export const UNCOMPRESSED_ANSWER_HEADERS = { "Accept-Encoding": "identity" }

export type AnswerHeaders = AxiosResponse["headers"]

export const toHeaderText = (value: unknown) =>
  typeof value === "string" ? value : undefined

/**
 * The answer stream `answer` of a request made with `signal`, failing with
 * the `toAxiosRequestFailure` of its errors. axios and fetch report a failure
 * that comes after the headers, such as a reset or an abort, on the answer
 * stream, and the error of axios can hold the request's headers.
 */
export function withRequestFailures(
  failure: string,
  answer: Readable,
  signal: AbortSignal | undefined,
) {
  const stream = new PassThrough()

  answer.on("error", function failWithRequestFailure(error) {
    stream.destroy(toAxiosRequestFailure(failure, error, signal))
  })
  stream.on("close", function stopReadingAnswer() {
    answer.destroy()
  })

  return answer.pipe(stream)
}

/**
 * GETs `url` from a server a user entered, through the private-network guard,
 * and answers every status. `request` names the request in its errors, such
 * as `OPDS request to https://catalog.example.com`.
 *
 * @throws a `no-answer` `RemoteRequestError` for an address that is not
 * http(s), and the failures of `toAxiosRequestFailure`, from the promise and
 * from the answer's stream.
 */
export async function requestUserAddress({
  url,
  request,
  headers,
  maxRedirects,
  allowSelfSigned,
  signal,
}: {
  url: URL
  request: string
  headers?: Record<string, string>
  maxRedirects?: number
  allowSelfSigned?: boolean
  signal?: AbortSignal
}) {
  const failure = `${request} failed`

  if (!isHttpUrl(url.href)) {
    throw new RemoteRequestError(
      "no-answer",
      `${failure}: ${url.protocol} is not http(s)`,
    )
  }

  const response = await axios
    .get<Readable>(url.href, {
      headers,
      maxRedirects,
      responseType: "stream",
      signal,
      timeout: RESPONSE_TIMEOUT_MS,
      validateStatus: acceptEveryStatus,
      ...getUserAddressRequestOptions({ allowSelfSigned }),
    })
    .catch(function throwUserAddressRequestFailure(error: unknown) {
      throw axios.isAxiosError(error)
        ? toAxiosRequestFailure(failure, error, signal)
        : error
    })

  return {
    status: response.status,
    headers: response.headers,
    stream: withRequestFailures(failure, response.data, signal),
  }
}
