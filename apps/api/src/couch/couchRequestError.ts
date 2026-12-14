import { isRecord } from "../http/isRecord.js"

/**
 * A request to CouchDB that failed. Its message names the request and what
 * CouchDB answered, and its stack names the code that made the request.
 *
 * - `status`: the error status CouchDB answered with, or undefined when it
 *   did not answer.
 * - `reason`: why CouchDB refused the request, such as `missing` or
 *   `Database does not exist.`
 */
export class CouchRequestError extends Error {
  readonly status: number | undefined
  readonly reason: string | undefined

  constructor(
    message: string,
    {
      status,
      reason,
      cause,
    }: { status?: number; reason?: string; cause?: unknown } = {},
  ) {
    super(message, { cause })
    this.name = "CouchRequestError"
    this.status = status
    this.reason = reason
  }
}

const readString = (record: Record<string, unknown>, key: string) => {
  const value = record[key]

  return typeof value === "string" ? value : undefined
}

const describeRequest = (request: unknown) => {
  const method = isRecord(request) ? readString(request, "method") : undefined
  const url = isRecord(request) ? readString(request, "url") : undefined

  return method && url
    ? `${method.toUpperCase()} ${new URL(url).pathname}`
    : "a request"
}

/**
 * The `CouchRequestError` of a failure of nano. An error that CouchDB
 * answered keeps no cause: nano's error holds the headers of the request,
 * and their credentials.
 */
const toCouchRequestError = (failure: unknown) => {
  const status =
    isRecord(failure) && typeof failure.statusCode === "number"
      ? failure.statusCode
      : undefined

  if (!isRecord(failure) || status === undefined) {
    return new CouchRequestError("CouchDB request failed", { cause: failure })
  }

  const error = readString(failure, "error")
  const reason = readString(failure, "reason")
  const answer = [status, error, reason && `(${reason})`]
    .filter(Boolean)
    .join(" ")

  return new CouchRequestError(
    `CouchDB answered ${answer} to ${describeRequest(failure.request)}`,
    { status, reason },
  )
}

function throwCouchRequestError(failure: unknown): never {
  throw toCouchRequestError(failure)
}

/** The scopes of nano are plain objects: a server, its `db`, a database, its `attachment`. */
const isNanoScope = (value: unknown): value is object =>
  isRecord(value) && Object.getPrototypeOf(value) === Object.prototype

/**
 * `scope`, whose requests fail with a `CouchRequestError`, as do the
 * requests of the scopes it gives, such as the database of `use`.
 */
export const withCouchRequestErrors = <Scope extends object>(
  scope: Scope,
): Scope =>
  new Proxy(scope, {
    get(target, property) {
      const value: unknown = Reflect.get(target, property)

      if (typeof value === "function") {
        return function requestCouchDb(...args: unknown[]) {
          const result: unknown = value.apply(target, args)

          if (result instanceof Promise) {
            return result.catch(throwCouchRequestError)
          }

          return isNanoScope(result) ? withCouchRequestErrors(result) : result
        }
      }

      return isNanoScope(value) ? withCouchRequestErrors(value) : value
    },
  })
