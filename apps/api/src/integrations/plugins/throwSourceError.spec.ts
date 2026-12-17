import {
  ObokuErrorCode,
  ObokuSharedError,
  type SourceType,
} from "@oboku/shared"
import { describe, expect, it } from "vitest"
import { createNonPublicAddressError } from "../../http/publicAddress.js"
import {
  createStatusFailure,
  RemoteRequestError,
} from "../../http/remoteRequestError.js"
import { FileSizeUnstatedError } from "./sourceFile.js"
import { throwSignInError, throwSourceError } from "./throwSourceError.js"

const createAnsweredFailure = (status: number) =>
  createStatusFailure(`Invalid response: ${status}`, status)

const DEADLINE_MESSAGE = "The operation was aborted due to timeout"

const SOURCE_FAILURES: ReadonlyArray<
  [string, SourceType, unknown, ObokuErrorCode]
> = [
  [
    "a file Drive does not find",
    "DRIVE",
    createAnsweredFailure(404),
    ObokuErrorCode.ERROR_RESOURCE_NOT_FOUND,
  ],
  [
    "a file OneDrive does not find",
    "one-drive",
    new ObokuSharedError(
      ObokuErrorCode.ERROR_RESOURCE_NOT_FOUND,
      Object.assign(new Error("Item not found"), { status: 404 }),
    ),
    ObokuErrorCode.ERROR_RESOURCE_NOT_FOUND,
  ],
  [
    "a token Drive refuses",
    "DRIVE",
    createAnsweredFailure(403),
    ObokuErrorCode.ERROR_DATASOURCE_UNAUTHORIZED,
  ],
  [
    "a rate limit Drive answers with 403",
    "DRIVE",
    new RemoteRequestError("rate-limited", "User rate limit exceeded", {
      status: 403,
    }),
    ObokuErrorCode.ERROR_DATASOURCE_RATE_LIMIT_EXCEEDED,
  ],
  [
    "a web address the instance does not reach",
    "URI",
    createNonPublicAddressError("10.0.0.5"),
    ObokuErrorCode.ERROR_ADDRESS_NOT_ALLOWED,
  ],
  [
    "a web address that refuses the request",
    "URI",
    createAnsweredFailure(403),
    ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SERVER_UNREACHABLE,
  ],
  [
    "a file a web address does not find",
    "URI",
    createAnsweredFailure(404),
    ObokuErrorCode.ERROR_RESOURCE_NOT_FOUND,
  ],
  [
    "Dropbox out of reach",
    "dropbox",
    new RemoteRequestError("no-answer", "fetch failed"),
    ObokuErrorCode.ERROR_DATASOURCE_UNKNOWN,
  ],
  [
    "Drive past the deadline of its request",
    "DRIVE",
    new RemoteRequestError("timed-out", DEADLINE_MESSAGE),
    ObokuErrorCode.ERROR_DATASOURCE_TIMEOUT,
  ],
  [
    "any other error status of Dropbox",
    "dropbox",
    createAnsweredFailure(500),
    ObokuErrorCode.ERROR_DATASOURCE_UNKNOWN,
  ],
  [
    "a OneDrive answer without the item's id",
    "one-drive",
    new RemoteRequestError(
      "unreadable-answer",
      "OneDrive item is missing an id.",
    ),
    ObokuErrorCode.ERROR_DATASOURCE_UNKNOWN,
  ],
  [
    "a password a connector's server refuses",
    "webdav",
    createAnsweredFailure(401),
    ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SIGN_IN_REFUSED,
  ],
  [
    "a file a connector's server does not find",
    "synology-drive",
    createAnsweredFailure(404),
    ObokuErrorCode.ERROR_RESOURCE_NOT_FOUND,
  ],
  [
    "a rate limit of a connector's server",
    "opds",
    createAnsweredFailure(429),
    ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SERVER_UNREACHABLE,
  ],
  [
    "a connector's server it cannot reach",
    "opds",
    new RemoteRequestError("no-answer", "connect ECONNREFUSED"),
    ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SERVER_UNREACHABLE,
  ],
  [
    "a connector's server past the deadline of its request",
    "opds",
    new RemoteRequestError("timed-out", DEADLINE_MESSAGE),
    ObokuErrorCode.ERROR_DATASOURCE_TIMEOUT,
  ],
  [
    "a connector's server that answers what the client cannot read",
    "webdav",
    new RemoteRequestError("unreadable-answer", "No root multistatus found"),
    ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SERVER_UNREACHABLE,
  ],
  [
    "an app password Koofr refuses",
    "koofr",
    createAnsweredFailure(401),
    ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SIGN_IN_REFUSED,
  ],
  [
    "a file Koofr does not find",
    "koofr",
    createAnsweredFailure(404),
    ObokuErrorCode.ERROR_RESOURCE_NOT_FOUND,
  ],
  [
    "a failure of Koofr, whose address the user does not enter,",
    "koofr",
    createAnsweredFailure(500),
    ObokuErrorCode.ERROR_DATASOURCE_UNKNOWN,
  ],
  [
    "Koofr out of reach",
    "koofr",
    new RemoteRequestError("no-answer", "fetch failed"),
    ObokuErrorCode.ERROR_DATASOURCE_UNKNOWN,
  ],
  [
    "Koofr past the deadline of its request",
    "koofr",
    new RemoteRequestError("timed-out", DEADLINE_MESSAGE),
    ObokuErrorCode.ERROR_DATASOURCE_TIMEOUT,
  ],
  [
    "a book file that the WebDAV server of the server source does not find",
    "server",
    createAnsweredFailure(404),
    ObokuErrorCode.ERROR_RESOURCE_NOT_FOUND,
  ],
  [
    "a file whose size the connector's server does not state",
    "webdav",
    new FileSizeUnstatedError(),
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
    "the WebDAV server that oboku runs for the server source past the deadline of its request",
    "server",
    new RemoteRequestError("timed-out", DEADLINE_MESSAGE),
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
    "a download of a book file that only the device holds",
    "file",
    new Error("file plugin does not support download"),
  ],
]

describe("throwSourceError", () => {
  it.each(SOURCE_FAILURES)(
    "gives %s its code",
    (_case, sourceType, error, code) => {
      expect(() => throwSourceError(sourceType)(error)).toThrow(
        expect.objectContaining({
          constructor: ObokuSharedError,
          code,
          cause: error,
        }),
      )
    },
  )

  it.each(FAILURES_NOT_CAUSED_BY_THE_SOURCE)(
    "passes on %s unchanged",
    async (_case, sourceType, error) => {
      const throwing = Promise.reject(error).catch(throwSourceError(sourceType))

      await expect(throwing).rejects.toBe(error)
    },
  )
})

describe("throwSignInError", () => {
  it.each([
    [
      "asks to check the address of a connector's server that does not answer in time",
      "webdav",
      ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SERVER_UNREACHABLE,
    ],
    [
      "gives Koofr, whose address the user does not enter, its code for no answer when it does not answer in time",
      "koofr",
      ObokuErrorCode.ERROR_DATASOURCE_UNKNOWN,
    ],
  ] as const)("%s", (_case, connectorType, code) => {
    const error = new RemoteRequestError("timed-out", DEADLINE_MESSAGE)

    expect(() => throwSignInError(connectorType)(error)).toThrow(
      expect.objectContaining({ code, cause: error }),
    )
  })
})
