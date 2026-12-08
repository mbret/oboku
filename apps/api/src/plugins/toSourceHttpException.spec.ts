import { HttpException } from "@nestjs/common"
import {
  KoofrApiError,
  ObokuErrorCode,
  ObokuSharedError,
  type SourceType,
} from "@oboku/shared"
import { DropboxResponseError } from "dropbox"
import { describe, expect, it } from "vitest"
import { UnusableAnswerError } from "../http/answeredStatus.js"
import { NonPublicAddressError } from "../http/publicAddress.js"
import { SourceStalledError } from "./failOnceSourceStalls.js"
import { throwSourceHttpException } from "./toSourceHttpException.js"

const toAnswer = (sourceType: SourceType, error: unknown) => {
  try {
    return throwSourceHttpException(sourceType)(error)
  } catch (thrown) {
    if (!(thrown instanceof HttpException)) throw thrown

    return { status: thrown.getStatus(), body: thrown.getResponse() }
  }
}

const SOURCE_FAILURES: ReadonlyArray<
  [string, SourceType, unknown, number, ObokuErrorCode]
> = [
  [
    "a file Drive does not find with 404",
    "DRIVE",
    { response: { status: 404 } },
    404,
    ObokuErrorCode.ERROR_RESOURCE_NOT_FOUND,
  ],
  [
    "a file OneDrive does not find with 404",
    "one-drive",
    new ObokuSharedError(
      ObokuErrorCode.ERROR_RESOURCE_NOT_FOUND,
      Object.assign(new Error("Item not found"), { status: 404 }),
    ),
    404,
    ObokuErrorCode.ERROR_RESOURCE_NOT_FOUND,
  ],
  [
    "a token Drive refuses with 502",
    "DRIVE",
    { response: { status: 403 } },
    502,
    ObokuErrorCode.ERROR_DATASOURCE_UNAUTHORIZED,
  ],
  [
    "a token OneDrive refuses with 502",
    "one-drive",
    Object.assign(new Error("Access token has expired"), { status: 401 }),
    502,
    ObokuErrorCode.ERROR_DATASOURCE_UNAUTHORIZED,
  ],
  [
    "a rate limit Drive answers with 403 with 503",
    "DRIVE",
    {
      response: {
        status: 403,
        data: { error: { errors: [{ reason: "userRateLimitExceeded" }] } },
      },
    },
    503,
    ObokuErrorCode.ERROR_DATASOURCE_RATE_LIMIT_EXCEEDED,
  ],
  [
    "a path Dropbox does not find with 404",
    "dropbox",
    new DropboxResponseError(
      409,
      {},
      {
        error_summary: "path/not_found/..",
        error: { ".tag": "path", path: { ".tag": "not_found" } },
      },
    ),
    404,
    ObokuErrorCode.ERROR_RESOURCE_NOT_FOUND,
  ],
  [
    "any other conflict of Dropbox with 502",
    "dropbox",
    new DropboxResponseError(
      409,
      {},
      {
        error_summary: "path/not_folder/..",
        error: { ".tag": "path", path: { ".tag": "not_folder" } },
      },
    ),
    502,
    ObokuErrorCode.ERROR_DATASOURCE_UNKNOWN,
  ],
  [
    "a rate limit of Dropbox with 503",
    "dropbox",
    { status: 429 },
    503,
    ObokuErrorCode.ERROR_DATASOURCE_RATE_LIMIT_EXCEEDED,
  ],
  [
    "a web address the instance does not reach with 400",
    "URI",
    new NonPublicAddressError("nas.local"),
    400,
    ObokuErrorCode.ERROR_ADDRESS_NOT_ALLOWED,
  ],
  [
    "a web address that refuses the request with 502",
    "URI",
    Object.assign(new Error("Invalid response: 403"), { status: 403 }),
    502,
    ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SERVER_UNREACHABLE,
  ],
  [
    "any other failure of an account's source with 502",
    "dropbox",
    new Error("socket hang up"),
    502,
    ObokuErrorCode.ERROR_DATASOURCE_UNKNOWN,
  ],
  [
    "a password a connector's server refuses with 502",
    "webdav",
    Object.assign(new Error("Invalid response: 401"), { status: 401 }),
    502,
    ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SIGN_IN_REFUSED,
  ],
  [
    "an app password Koofr refuses with 502",
    "koofr",
    new KoofrApiError(401, ""),
    502,
    ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SIGN_IN_REFUSED,
  ],
  [
    "a failure of Koofr, whose address the user does not enter, with 502",
    "koofr",
    new KoofrApiError(500, "Internal Server Error"),
    502,
    ObokuErrorCode.ERROR_DATASOURCE_UNKNOWN,
  ],
  [
    "a connector's server it cannot reach with 502",
    "opds",
    Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED" }),
    502,
    ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SERVER_UNREACHABLE,
  ],
  [
    "a connector's server whose certificate it does not trust with 502",
    "webdav",
    Object.assign(new Error("self-signed certificate"), {
      code: "DEPTH_ZERO_SELF_SIGNED_CERT",
    }),
    502,
    ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SERVER_UNREACHABLE,
  ],
  [
    "a connector's server that does not answer before the deadline with 502",
    "server",
    new DOMException("The operation timed out.", "TimeoutError"),
    502,
    ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SERVER_UNREACHABLE,
  ],
  [
    "a connector's server that stops sending with 502",
    "opds",
    new SourceStalledError(30_000),
    502,
    ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SERVER_UNREACHABLE,
  ],
  [
    "a connector's server that answers with an error with 502",
    "synology-drive",
    Object.assign(new Error("Synology Drive request failed with status 500"), {
      status: 500,
    }),
    502,
    ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SERVER_UNREACHABLE,
  ],
  [
    "a connector's server that answers what the request cannot use with 502",
    "opds",
    new UnusableAnswerError(
      "https://catalog.example.com did not answer with an OPDS feed",
    ),
    502,
    ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SERVER_UNREACHABLE,
  ],
  [
    "a failed CouchDB read during a connector's request with 502",
    "webdav",
    Object.assign(new Error("couch returned 500"), {
      scope: "couch",
      statusCode: 500,
    }),
    502,
    ObokuErrorCode.ERROR_DATASOURCE_UNKNOWN,
  ],
  [
    "a bug in a connector's source plugin with 502",
    "URI",
    new TypeError("Cannot read properties of undefined (reading 'url')"),
    502,
    ObokuErrorCode.ERROR_DATASOURCE_UNKNOWN,
  ],
]

describe("throwSourceHttpException", () => {
  it.each(SOURCE_FAILURES)(
    "answers %s",
    (_case, sourceType, error, status, code) => {
      expect(toAnswer(sourceType, error)).toEqual({
        status,
        body: { errors: [{ code }] },
      })
    },
  )
})
