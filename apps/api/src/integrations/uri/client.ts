import {
  createStatusFailure,
  isSuccessStatus,
  RemoteRequestError,
} from "../../http/remoteRequestError.js"
import { requestUserAddress } from "../../http/userAddressRequest.js"

/**
 * GETs the file at `url`.
 *
 * @throws the errors of `requestUserAddress`, a `no-answer` for an address
 * that is not a URL, and the failure for the `status` the server answered
 * with, the answer closed, when it answered no success.
 */
export async function getFromWebAddress({
  url,
  allowSelfSigned,
  headers,
}: {
  url: string
  allowSelfSigned?: boolean
  headers?: Record<string, string>
}) {
  if (!URL.canParse(url)) {
    throw new RemoteRequestError("no-answer", "The web address is not a URL")
  }

  const address = new URL(url)
  const request = `Request to ${address.origin}`
  const answer = await requestUserAddress({
    url: address,
    request,
    headers,
    allowSelfSigned,
  })

  if (!isSuccessStatus(answer.status)) {
    answer.stream.destroy()

    throw createStatusFailure(
      `${request} failed with status ${answer.status}`,
      answer.status,
    )
  }

  return answer
}
