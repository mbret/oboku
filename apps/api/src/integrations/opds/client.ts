import {
  getOpdsCredentialHeaders,
  isOpdsConnectorOrigin,
  type SettingsResolvedConnectorData,
} from "@oboku/shared"
import {
  createStatusFailure,
  isSuccessStatus,
  RemoteRequestError,
} from "../../http/remoteRequestError.js"
import { requestUserAddress } from "../../http/userAddressRequest.js"

export type OpdsConnector = SettingsResolvedConnectorData<"opds">

type CatalogRequestOptions = {
  headers?: Record<string, string>
  signal?: AbortSignal
}

const REDIRECT_STATUSES = [301, 302, 303, 307, 308]
const MAX_REDIRECTS = 5

/**
 * Redirects are followed here rather than by axios, so that only requests to
 * the connector's origin carry its credentials and accept its self-signed
 * certificate.
 *
 * @returns `url`, the address that answered after the redirects.
 * @throws the errors of `requestUserAddress`, the failure for the `status`
 * the catalog answered with when it answered neither a success nor a
 * redirect, and an `unreadable-answer` for a redirect to an invalid address
 * or past `MAX_REDIRECTS`.
 */
export async function getFromCatalog(
  connector: OpdsConnector,
  requestedUrl: URL,
  { headers = {}, signal }: CatalogRequestOptions = {},
) {
  let url = requestedUrl

  for (let redirectCount = 0; redirectCount <= MAX_REDIRECTS; redirectCount++) {
    const request = `OPDS request to ${url.origin}`
    const isConnectorOrigin = isOpdsConnectorOrigin(url.href, connector.url)
    const answer = await requestUserAddress({
      url,
      request,
      headers: { ...headers, ...getOpdsCredentialHeaders(url.href, connector) },
      maxRedirects: 0,
      allowSelfSigned: connector.allowSelfSigned && isConnectorOrigin,
      signal,
    })

    if (isSuccessStatus(answer.status)) {
      return { stream: answer.stream, url, headers: answer.headers }
    }

    answer.stream.destroy()

    const { location } = answer.headers
    const isRedirect =
      REDIRECT_STATUSES.includes(answer.status) && typeof location === "string"

    if (!isRedirect) {
      throw createStatusFailure(
        `${request} failed with status ${answer.status}`,
        answer.status,
      )
    }

    if (!URL.canParse(location, url)) {
      throw new RemoteRequestError(
        "unreadable-answer",
        `${request} was redirected to an invalid address`,
      )
    }

    url = new URL(location, url)
  }

  throw new RemoteRequestError(
    "unreadable-answer",
    `OPDS request to ${requestedUrl.origin} was redirected more than ${MAX_REDIRECTS} times`,
  )
}
