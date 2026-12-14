import { isRecord } from "../http/isRecord.js"

/**
 * A request to CouchDB that failed. Its stack names the code that made the
 * request. When CouchDB answered, its message names the request and the
 * answer. Otherwise, its cause is nano's failure.
 */
export class CouchRequestError extends Error {
  /** The HTTP status of CouchDB's answer, or undefined when CouchDB did not answer. */
  readonly status: number | undefined
  /** Why CouchDB refused the request, such as `missing` or `Database does not exist.` */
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

export const isCouchNotFound = (error: unknown): error is CouchRequestError =>
  error instanceof CouchRequestError && error.status === 404

export const isCouchMissingDatabase = (error: unknown) =>
  isCouchNotFound(error) && error.reason === "Database does not exist."

export const isCouchConflict = (error: unknown) =>
  error instanceof CouchRequestError && error.status === 409

export const isCouchServerError = (error: unknown) =>
  error instanceof CouchRequestError &&
  error.status !== undefined &&
  error.status >= 500

const readString = (record: Record<string, unknown>, key: string) => {
  const value = record[key]

  return typeof value === "string" ? value : undefined
}

const describeRequest = (request: unknown) => {
  if (!isRecord(request)) return "a request"

  const method = readString(request, "method")
  const url = readString(request, "url")

  return method && url
    ? `${method.toUpperCase()} ${new URL(url).pathname}`
    : "a request"
}

const isAnsweredByCouchDb = (
  failure: unknown,
): failure is Record<string, unknown> & { statusCode: number } =>
  isRecord(failure) && typeof failure.statusCode === "number"

/**
 * When CouchDB answered, the error keeps no cause: nano's error holds the
 * request's headers, `x-access-secret` among them.
 */
const toCouchRequestError = (failure: unknown) => {
  if (!isAnsweredByCouchDb(failure)) {
    return new CouchRequestError("CouchDB request failed", { cause: failure })
  }

  const status = failure.statusCode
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

/** In nano 11, every scope is a plain object, such as a server, its `db`, a database or its `attachment`. */
const isNanoScope = (value: unknown): value is object =>
  isRecord(value) && Object.getPrototypeOf(value) === Object.prototype

/**
 * Only an own property: a method's inherited `call`, `apply` and `bind` run
 * the method through its `apply` trap already.
 */
function readWithCouchRequestErrors<Target extends object>(
  target: Target,
  property: string | symbol,
): unknown {
  const value: unknown = Reflect.get(target, property)

  return Object.hasOwn(target, property)
    ? toValueWithCouchRequestErrors(value)
    : value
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
 * requests of the scopes it gives, such as the database of `use`. A method
 * that returns a stream (`listAsStream`, `attachment.getAsStream`) and the
 * `changesReader` still fail with nano's error.
 */
export const withCouchRequestErrors = <Scope extends object>(
  scope: Scope,
): Scope => new Proxy(scope, { get: readWithCouchRequestErrors })
