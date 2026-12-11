import { HttpException } from "@nestjs/common"
import {
  ObokuErrorCode,
  ObokuSharedError,
  type SourceType,
} from "@oboku/shared"
import { DropboxResponseError } from "dropbox"
import { describe, expect, it } from "vitest"
import { createNonPublicAddressError } from "../http/publicAddress.js"
import {
  createStatusFailure,
  RemoteRequestError,
} from "../http/remoteRequestError.js"
import {
  ConnectorNotConfiguredError,
  ConnectorNotFoundError,
} from "./connectorHelpers.js"
import { FileSizeUnstatedError } from "./sourceFile.js"
import { throwSourceHttpException } from "./toSourceHttpException.js"

const toAnswer = (sourceType: SourceType, error: unknown) => {
  try {
    return throwSourceHttpException(sourceType)(error)
  } catch (thrown) {
    if (!(thrown instanceof HttpException)) throw thrown

    return { status: thrown.getStatus(), body: thrown.getResponse() }
  }
}

const createAnsweredFailure = (status: number) =>
  createStatusFailure(`Invalid response: ${status}`, status)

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
    createNonPublicAddressError("10.0.0.5"),
    400,
    ObokuErrorCode.ERROR_ADDRESS_NOT_ALLOWED,
  ],
  [
    "a web address that refuses the request with 502",
    "URI",
    createAnsweredFailure(403),
    502,
    ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SERVER_UNREACHABLE,
  ],
  [
    "a file a web address does not find with 404",
    "URI",
    createAnsweredFailure(404),
    404,
    ObokuErrorCode.ERROR_RESOURCE_NOT_FOUND,
  ],
  [
    "Dropbox out of reach, behind the TypeError of Node's fetch, with 502",
    "dropbox",
    new TypeError("fetch failed", {
      cause: Object.assign(
        new Error("getaddrinfo ENOTFOUND api.dropboxapi.com"),
        {
          code: "ENOTFOUND",
        },
      ),
    }),
    502,
    ObokuErrorCode.ERROR_DATASOURCE_UNKNOWN,
  ],
  [
    "any other error status of Dropbox with 502",
    "dropbox",
    { status: 500 },
    502,
    ObokuErrorCode.ERROR_DATASOURCE_UNKNOWN,
  ],
  [
    "a OneDrive answer without the item's id with 502",
    "one-drive",
    new RemoteRequestError(
      "unreadable-answer",
      "OneDrive item is missing an id.",
    ),
    502,
    ObokuErrorCode.ERROR_DATASOURCE_UNKNOWN,
  ],
  [
    "a password a connector's server refuses with 502",
    "webdav",
    createAnsweredFailure(401),
    502,
    ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SIGN_IN_REFUSED,
  ],
  [
    "a file a connector's server does not find with 404",
    "synology-drive",
    createAnsweredFailure(404),
    404,
    ObokuErrorCode.ERROR_RESOURCE_NOT_FOUND,
  ],
  [
    "a rate limit of a connector's server with 502",
    "opds",
    createAnsweredFailure(429),
    502,
    ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SERVER_UNREACHABLE,
  ],
  [
    "a connector's server it cannot reach with 502",
    "opds",
    new RemoteRequestError("no-answer", "connect ECONNREFUSED"),
    502,
    ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SERVER_UNREACHABLE,
  ],
  [
    "a connector's server that answers what the client cannot read with 502",
    "webdav",
    new RemoteRequestError("unreadable-answer", "No root multistatus found"),
    502,
    ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SERVER_UNREACHABLE,
  ],
  [
    "an app password Koofr refuses with 502",
    "koofr",
    createAnsweredFailure(401),
    502,
    ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SIGN_IN_REFUSED,
  ],
  [
    "a file Koofr does not find with 404",
    "koofr",
    createAnsweredFailure(404),
    404,
    ObokuErrorCode.ERROR_RESOURCE_NOT_FOUND,
  ],
  [
    "a failure of Koofr, whose address the user does not enter, with 502",
    "koofr",
    createAnsweredFailure(500),
    502,
    ObokuErrorCode.ERROR_DATASOURCE_UNKNOWN,
  ],
  [
    "Koofr out of reach with 502",
    "koofr",
    new RemoteRequestError("no-answer", "fetch failed"),
    502,
    ObokuErrorCode.ERROR_DATASOURCE_UNKNOWN,
  ],
  [
    "a book file that the WebDAV server of the server source does not find with 404",
    "server",
    createAnsweredFailure(404),
    404,
    ObokuErrorCode.ERROR_RESOURCE_NOT_FOUND,
  ],
  [
    "a library sync without its connector with 400",
    "webdav",
    new ConnectorNotConfiguredError(),
    400,
    ObokuErrorCode.ERROR_CONNECTOR_NOT_CONFIGURED,
  ],
  [
    "a connector the settings no longer hold with 400",
    "koofr",
    new ConnectorNotFoundError(),
    400,
    ObokuErrorCode.ERROR_PROVIDER_CONNECTION_CONNECTOR_NOT_FOUND,
  ],
  [
    "a file whose size the connector's server does not state with 502",
    "webdav",
    new FileSizeUnstatedError(),
    502,
    ObokuErrorCode.ERROR_PROXIED_DOWNLOAD_SIZE_UNKNOWN,
  ],
]

const FAILURES_NOT_CAUSED_BY_THE_SOURCE: ReadonlyArray<
  [string, SourceType, unknown]
> = [
  [
    "a failed CouchDB read during a connector's request",
    "webdav",
    Object.assign(new Error("couch returned 500"), {
      scope: "couch",
      statusCode: 500,
    }),
  ],
  [
    "a failure of the WebDAV server that oboku runs for the server source",
    "server",
    createAnsweredFailure(500),
  ],
  [
    "the WebDAV server that oboku runs for the server source out of reach",
    "server",
    new RemoteRequestError("no-answer", "connect ECONNREFUSED"),
  ],
  [
    "a Node programmer error with a string code during a connector's request",
    "webdav",
    Object.assign(new TypeError("The argument must be a string"), {
      code: "ERR_INVALID_ARG_TYPE",
    }),
  ],
  [
    "an error with a status that no source request reported",
    "opds",
    Object.assign(new Error("Invalid response: 401"), { status: 401 }),
  ],
  [
    "a failure of a book file that only the device holds",
    "file",
    new RemoteRequestError("no-answer", "The device is out of reach"),
  ],
  [
    "a bug in the source plugin of a web address",
    "URI",
    new TypeError("Cannot read properties of undefined (reading 'url')"),
  ],
  [
    "a failed CouchDB read during a request to Drive",
    "DRIVE",
    Object.assign(new Error("couch returned 500"), {
      scope: "couch",
      statusCode: 500,
    }),
  ],
  [
    "a bug in oboku during a request to Dropbox",
    "dropbox",
    new TypeError("Cannot read properties of undefined (reading 'linkId')"),
  ],
  [
    "a download of a book file that only the device holds",
    "file",
    new Error("file plugin does not support download"),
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

  it.each(FAILURES_NOT_CAUSED_BY_THE_SOURCE)(
    "passes on %s unchanged, for a 500",
    async (_case, sourceType, error) => {
      const answering = Promise.resolve(error).then(
        throwSourceHttpException(sourceType),
      )

      await expect(answering).rejects.toBe(error)
    },
  )
})
