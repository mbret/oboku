import { z } from "zod"

export type SynologyApiCredentials = {
  otpCode?: string
  password: string
}

export type SynologySessionAuth = SynologyApiCredentials & {
  baseUrl: string
  username: string
}

export type SynologySession = {
  auth: Pick<SynologySessionAuth, "baseUrl">
  sid: string
}

export const SYNOLOGY_AUTH_VERSION = "6"

export const normalizeSynologyBaseUrl = (baseUrl: string) => {
  const url = new URL(baseUrl)

  url.pathname = url.pathname.replace(/\/+$/, "")
  url.search = ""
  url.hash = ""

  return url.toString().replace(/\/+$/, "")
}

const synologyErrorSchema = z
  .object({
    code: z.number().optional(),
    errors: z.array(z.unknown()).optional(),
  })
  .partial()

const synologyDownloadErrorSchema = z
  .object({
    error: z
      .object({
        code: z.number().optional(),
      })
      .partial()
      .optional(),
    success: z.boolean().optional(),
  })
  .passthrough()

const createSynologyResponseSchema = <T>(dataSchema: z.ZodType<T>) =>
  z.union([
    z.object({
      data: dataSchema,
      success: z.literal(true),
    }),
    z.object({
      error: synologyErrorSchema.optional(),
      success: z.literal(false),
    }),
  ])

/** An answer with `success: false`. `apiErrorCode` is the code of its `error`, when it has one. */
export class SynologyApiError extends Error {
  readonly apiErrorCode: number | undefined

  constructor(apiErrorCode: number | undefined) {
    super(
      apiErrorCode
        ? `synology_request_failed:${apiErrorCode}`
        : "synology_request_failed",
    )
    this.name = "SynologyApiError"
    this.apiErrorCode = apiErrorCode
  }
}

/**
 * The session errors among the common error codes of the DSM Web API: no
 * permission (105), session timeout (106), session interrupted by a duplicate
 * sign-in (107) and SID not found (119).
 */
const SESSION_API_ERROR_CODES = [105, 106, 107, 119]

export const isSynologySessionApiError = (
  error: unknown,
): error is SynologyApiError =>
  error instanceof SynologyApiError &&
  SESSION_API_ERROR_CODES.some((code) => code === error.apiErrorCode)

/** The common error code of the DSM Web API for an API that the NAS does not have. */
const NO_SUCH_API_ERROR_CODE = 102

export const isSynologyNoSuchApiError = (
  error: unknown,
): error is SynologyApiError =>
  error instanceof SynologyApiError &&
  error.apiErrorCode === NO_SUCH_API_ERROR_CODE

/** The error code that DSM answered: `error` or one of its causes, if one is a `SynologyApiError`. */
export const findSynologyApiError = (
  error: unknown,
): SynologyApiError | undefined => {
  if (error instanceof SynologyApiError) return error

  return error instanceof Error ? findSynologyApiError(error.cause) : undefined
}

/**
 * The sign-in error codes of `SYNO.API.Auth`, from the DSM Login Web API
 * guide: no such account or a wrong password (400), a disabled account (401),
 * a denied permission (402), a 2-step verification code that is missing or
 * wrong (403, 404), a 2-step verification that the account must set up (406),
 * a blocked IP address (407), and an expired password, or one that must change
 * (408, 409, 410).
 */
const SIGN_IN_REFUSED_API_ERROR_CODES = [
  400, 401, 402, 403, 404, 406, 407, 408, 409, 410,
]

/** DSM refused the sign-in for the account, its password or its address. */
export const isSynologySignInRefusedApiError = (
  error: unknown,
): error is SynologyApiError =>
  error instanceof SynologyApiError &&
  SIGN_IN_REFUSED_API_ERROR_CODES.some((code) => code === error.apiErrorCode)

/**
 * The `data` of a DSM answer.
 *
 * @throws `SynologyApiError` for an answer with `success: false`.
 */
export const parseSynologyResponseData = <T>(
  payload: unknown,
  dataSchema: z.ZodType<T>,
) => {
  const response = createSynologyResponseSchema(dataSchema).parse(payload)

  if (!response.success) {
    throw new SynologyApiError(response.error?.code)
  }

  return response.data
}

const synologyLoginDataSchema = z.object({
  sid: z.string(),
})

export type SynologyApiEndpoint = "auth.cgi" | "entry.cgi"

export const buildApiUrls = (
  baseUrl: string,
  endpoint: SynologyApiEndpoint,
) => {
  const normalizedBaseUrl = normalizeSynologyBaseUrl(baseUrl)
  const primaryUrl = new URL(
    `./webapi/${endpoint}`,
    normalizedBaseUrl.endsWith("/")
      ? normalizedBaseUrl
      : `${normalizedBaseUrl}/`,
  )
  const rootUrl = new URL(normalizedBaseUrl)
  const fallbackUrl = new URL(`/webapi/${endpoint}`, rootUrl.origin)

  if (primaryUrl.toString() === fallbackUrl.toString()) {
    return [primaryUrl]
  }

  return [primaryUrl, fallbackUrl]
}

/** What one address of the DSM API gave back to a request. */
export type SynologyApiAddressAnswer<T> =
  | { type: "answered"; value: T }
  | { type: "not-found" }
  | { type: "unreachable"; error: unknown }

/**
 * The value of the first of `urls` that answers, in order. DSM serves its API
 * either under the address of the NAS or at the root of its host, so
 * `buildApiUrls` gives both and the other one answers 404. An address that
 * the request cannot reach is skipped too: the next one can answer.
 *
 * @throws what `request` throws, else the error of the last address that the
 * request could not reach, else the error of `toNotFoundError`.
 */
export const requestFirstAnsweringSynologyApiAddress = async <TUrl, T>({
  request,
  toNotFoundError,
  urls,
}: {
  request: (url: TUrl) => Promise<SynologyApiAddressAnswer<T>>
  toNotFoundError: () => Error
  urls: ReadonlyArray<TUrl>
}) => {
  let lastUnreachableError: unknown

  for (const url of urls) {
    const answer = await request(url)

    if (answer.type === "answered") return answer.value

    if (answer.type === "unreachable") lastUnreachableError = answer.error
  }

  throw lastUnreachableError ?? toNotFoundError()
}

/**
 * The parameters of a DSM sign-in. `sessionName` is the DSM application the
 * session is for, such as `SynologyDrive`.
 */
export const buildSynologyLoginParams = (
  auth: SynologySessionAuth,
  sessionName: string,
) => {
  /**
   * DSM sign-in currently sends credentials as query parameters.
   *
   * Why this is intentional:
   * - The browser flow talks directly to the NAS, not to our API.
   * - For `SYNO.API.Auth`, we only rely on the URL-parameter form that we have
   *   observed working against target NAS instances.
   * - We do not currently have a verified contract showing that the same
   *   endpoint accepts credentials in a POST body.
   *
   * Why we keep it centralized here:
   * - This makes the transport choice explicit and easy to revisit.
   * - If we later validate a safer body-based contract on real NAS targets, we
   *   should change this helper in one place instead of having multiple ad hoc
   *   request shapes across the app.
   *
   * Security note:
   * - Query parameters are less desirable because they can appear in browser
   *   tooling, proxy logs, or NAS logs.
   * - Until we have a verified alternative, compatibility with the NAS login
   *   endpoint takes priority here.
   */
  const params = new URLSearchParams({
    account: auth.username,
    api: "SYNO.API.Auth",
    format: "sid",
    method: "login",
    passwd: auth.password,
    session: sessionName,
    version: SYNOLOGY_AUTH_VERSION,
  })

  if (auth.otpCode) {
    params.set("otp_code", auth.otpCode)
  }

  return params
}

export const withSynologySessionParams = (
  session: SynologySession,
  params: Record<string, string>,
) =>
  /**
   * Follow-up requests currently keep `_sid` in query params for the same
   * reason as the sign-in: this is the contract shape we have validated for
   * the direct-to-NAS browser flow.
   *
   * Do not silently move `_sid` into headers or request bodies unless that
   * behavior has been confirmed against real DSM endpoints.
   * If a safer transport is validated later, update this helper so all request
   * builders move together.
   */
  new URLSearchParams({
    ...params,
    _sid: session.sid,
  })

/**
 * The `entry.cgi` URLs of the NAS of `session`, one for each API address of
 * `buildApiUrls`, with `params` and the session in the query.
 */
export const buildSynologyEntryUrls = (
  session: SynologySession,
  params: Record<string, string>,
) =>
  buildApiUrls(session.auth.baseUrl, "entry.cgi").map(
    function withSessionQuery(url) {
      const entryUrl = new URL(url)

      entryUrl.search = withSynologySessionParams(session, params).toString()

      return entryUrl.toString()
    },
  )

/** One page of a DSM list. `total` counts the items of every page, when DSM states it. */
export type SynologyListPage<TItem> = {
  items: TItem[]
  total?: number
}

/**
 * Every item of a DSM list, read in pages of `limit` items until a page is
 * short or the items reach the stated `total`.
 */
export const listAllSynologyPages = async <TItem>({
  buildParams,
  limit,
  requestPage,
}: {
  buildParams: (pagination: {
    limit: number
    offset: number
  }) => URLSearchParams
  limit: number
  requestPage: (params: URLSearchParams) => Promise<SynologyListPage<TItem>>
}) => {
  const items: TItem[] = []

  while (true) {
    const page = await requestPage(buildParams({ limit, offset: items.length }))

    items.push(...page.items)

    const isLastPage =
      page.items.length < limit ||
      (page.total !== undefined && items.length >= page.total)

    if (isLastPage) return items
  }
}

export const parseSynologyLoginPayload = (payload: unknown) =>
  parseSynologyResponseData(payload, synologyLoginDataSchema)

export const isSynologyDownloadErrorContentType = (
  contentType: string | null | undefined,
) => !!contentType && contentType.toLowerCase().includes("json")

/**
 * The failure of a download that DSM refused, read from the JSON it answers in
 * place of the file, or `undefined` when that JSON is no DSM failure.
 */
export const parseSynologyDownloadFailure = (payload: unknown) => {
  const answer = synologyDownloadErrorSchema.safeParse(payload)
  const isDsmFailure = answer.success && answer.data.success === false

  return isDsmFailure ? { code: answer.data.error?.code } : undefined
}

/** A DSM date, in Unix seconds or as a date string, as an ISO date. */
export const toSynologyModifiedAt = (value: number | string | undefined) => {
  if (typeof value === "number") {
    return new Date(value * 1000).toISOString()
  }

  if (typeof value === "string") {
    const numericValue = Number(value)

    if (!Number.isNaN(numericValue)) {
      return new Date(numericValue * 1000).toISOString()
    }

    const dateValue = new Date(value)

    if (!Number.isNaN(dateValue.getTime())) {
      return dateValue.toISOString()
    }
  }

  return undefined
}
