import { isRecord } from "./isRecord.js"

/** nano's error for an error answer of CouchDB has only CouchDB's reason as its message, such as `missing`. */
const toCouchDbRequestLine = (error: Error) => {
  const isCouchDbAnswer = "scope" in error && error.scope === "couch"
  const request =
    isCouchDbAnswer && "request" in error && isRecord(error.request)
      ? error.request
      : undefined
  const method = request?.method
  const url = request?.url
  const status = "statusCode" in error ? error.statusCode : undefined
  const isRequestKnown =
    typeof method === "string" && typeof url === "string" && URL.canParse(url)

  return isRequestKnown
    ? `CouchDB answered ${status} to ${method.toUpperCase()} ${new URL(url).pathname}\n`
    : ""
}

const toStacks = (error: unknown): string[] =>
  error instanceof Error
    ? [
        `${toCouchDbRequestLine(error)}${error.stack ?? error.message}`,
        ...toStacks(error.cause),
      ]
    : []

const URL_PARTS =
  /\b([a-z][a-z\d+.-]*:\/\/)(?:[^\s/?#]+@)?([^\s?#]*)(\?[^\s#]*)?/gi

const withoutUserInfoAndQuery = (
  _url: string,
  scheme: string,
  hostAndPath: string,
  query: string | undefined,
) => `${scheme}${hostAndPath}${query === undefined ? "" : "?…"}`

/**
 * The stack of `error`, then the stack of each error that caused it, without
 * the user name, password and query of a URL in them. Only the stacks: the
 * other fields of an error can hold a request's credentials. A stack starts
 * with the message of its error, so an error's message must hold no other
 * secret. The stack of a CouchDB error from nano starts with the method and
 * path of its request.
 */
export const toStackWithCauses = (error: unknown) =>
  toStacks(error)
    .join("\nCaused by: ")
    .replace(URL_PARTS, withoutUserInfoAndQuery)
