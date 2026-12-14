import { isRecord } from "../http/isRecord.js"

/**
 * A request to CouchDB that failed. Its stack names the code that made the
 * request. When CouchDB answered, its message names the request and the
 * answer. Otherwise, its cause is nano's failure.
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

const toCouchStatus = (error: unknown) =>
  error instanceof CouchRequestError ? error.status : undefined

export const isCouchNotFound = (error: unknown) => toCouchStatus(error) === 404

export const isCouchMissingDatabase = (error: unknown) =>
  isCouchNotFound(error) &&
  error instanceof CouchRequestError &&
  error.reason === "Database does not exist."

export const isCouchConflict = (error: unknown) => toCouchStatus(error) === 409

export const isCouchServerError = (error: unknown) =>
  (toCouchStatus(error) ?? 0) >= 500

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
 * An error that CouchDB answered keeps no cause: nano's error holds the
 * headers of the request, and their credentials.
 */
const toCouchRequestError = (failure: unknown) => {
  const status =
    isRecord(failure) && typeof failure.statusCode === "number"
      ? failure.statusCode
      : undefined
  const isAnsweredByCouchDb = isRecord(failure) && status !== undefined

  if (!isAnsweredByCouchDb) {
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
  const error = toCouchRequestError(failure)

  Error.captureStackTrace(error, throwCouchRequestError)

  throw error
}

/** The scopes of nano are plain objects: a server, its `db`, a database, its `attachment`. */
const isNanoScope = (value: unknown): value is object =>
  isRecord(value) && Object.getPrototypeOf(value) === Object.prototype

function readWithCouchRequestErrors<Target extends object>(
  target: Target,
  property: string | symbol,
): unknown {
  return toValueWithCouchRequestErrors(Reflect.get(target, property))
}

function toValueWithCouchRequestErrors(value: unknown): unknown {
  if (value instanceof Promise) return value.catch(throwCouchRequestError)

  if (typeof value === "function") {
    return new Proxy(value, {
      get: readWithCouchRequestErrors,
      apply(method, thisArg, args) {
        return toValueWithCouchRequestErrors(
          Reflect.apply(method, thisArg, args),
        )
      },
    })
  }

  return isNanoScope(value) ? withCouchRequestErrors(value) : value
}

/**
 * `scope`, whose requests fail with a `CouchRequestError`, as do the
 * requests of the scopes it gives, such as the database of `use`. A request
 * that answers with a stream (`listAsStream`, `attachment.getAsStream`) or
 * the `changesReader` still fails with nano's error.
 */
export const withCouchRequestErrors = <Scope extends object>(
  scope: Scope,
): Scope => new Proxy(scope, { get: readWithCouchRequestErrors })
