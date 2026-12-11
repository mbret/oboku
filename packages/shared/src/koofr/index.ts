import { z } from "zod"
import { isFileSupported } from "../contentType"
import { toBasicAuthorization } from "../utils/basicAuthorization"

export * from "./pickedTree"

/** Base URL of Koofr's REST API, documented at https://app.koofr.net/developers and specified at https://app.koofr.net/api/v2/swagger.json. */
const KOOFR_URL = "https://app.koofr.net"

/** The email of a Koofr account and one of its app passwords. */
export type KoofrCredentials = {
  username: string
  password: string
}

/** A file or folder inside a place. Paths start with `/`, and `/` is the place's root. */
export type KoofrLocation = {
  mountId: string
  path: string
}

/** A place is a storage space of the account: its own storage, a connected device or a folder shared with it. */
const koofrPlaceSchema = z.object({
  id: z.string(),
  name: z.string(),
  isPrimary: z.boolean(),
})

export type KoofrPlace = z.infer<typeof koofrPlaceSchema>

const koofrFileSchema = z.object({
  name: z.string(),
  type: z.enum(["file", "dir"]),
  /** Milliseconds since the Unix epoch. */
  modified: z.number(),
  size: z.number(),
  contentType: z.string(),
  /** The MD5 of a file's content. A folder has none. */
  hash: z.string().optional(),
})

export type KoofrFile = z.infer<typeof koofrFileSchema>

const koofrPlacesSchema = z.object({ places: z.array(koofrPlaceSchema) })

const koofrFilesSchema = z.object({ files: z.array(koofrFileSchema) })

const koofrErrorSchema = z.object({ code: z.string(), message: z.string() })

const koofrErrorBodySchema = z.object({ error: koofrErrorSchema })

/** A line of a recursive listing. `path` is relative to the listed folder and starts with `/`. The listed folder itself is `/`. */
const koofrRecursiveListLineSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("file"),
    path: z.string(),
    file: koofrFileSchema,
  }),
  z.object({ type: z.literal("error"), error: koofrErrorSchema }),
])

export class KoofrApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message)
    this.name = "KoofrApiError"
  }
}

/** Koofr answered with a body that reports an error, or that this client cannot read. */
export class KoofrAnswerError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options)
    this.name = "KoofrAnswerError"
  }
}

const readKoofrAnswer = <T>(parse: () => T) => {
  try {
    return parse()
  } catch (error) {
    throw new KoofrAnswerError(
      "Koofr answered with a payload that this client does not know",
      { cause: error },
    )
  }
}

/** Koofr answers an error with `{ error: { code, message } }`, except a 401, which has no body. The app writes its own messages from `status`. */
const toKoofrApiError = async (response: Response) => {
  const body = koofrErrorBodySchema.safeParse(
    await response.json().catch(function ignoreBodyWithoutJson() {
      return undefined
    }),
  )

  return new KoofrApiError(
    response.status,
    body.data?.error.message ?? response.statusText,
  )
}

export const getKoofrAuthorizationHeaders = ({
  username,
  password,
}: KoofrCredentials) => ({
  Authorization: toBasicAuthorization(username, password),
})

const toMountFilesUrl = (
  api: "api" | "content/api",
  operation: "list" | "info" | "get" | "listrecursive",
  { mountId, path }: KoofrLocation,
) =>
  `${KOOFR_URL}/${api}/v2.1/mounts/${encodeURIComponent(mountId)}/files/${operation}?${new URLSearchParams({ path })}`

export const buildKoofrFileContentUrl = (location: KoofrLocation) =>
  toMountFilesUrl("content/api", "get", location)

/**
 * The key of a location: `<mountId>:<path>`. Place ids are UUIDs, so the
 * first `:` of a key ends the place id.
 */
export const toKoofrLocationKey = ({ mountId, path }: KoofrLocation) =>
  `${mountId}:${path}`

/** Koofr ignores the case of paths, so two keys in another case name one item. */
export const toKoofrLooseLocationKey = (key: string) => key.toLowerCase()

export const joinKoofrPath = (folderPath: string, name: string) =>
  folderPath === "/" ? `/${name}` : `${folderPath}/${name}`

export const isKoofrFolderOrSupportedFile = (file: KoofrFile) =>
  file.type === "dir" ||
  isFileSupported({ name: file.name, mimeType: file.contentType })

export const toKoofrModifiedAt = ({ modified }: Pick<KoofrFile, "modified">) =>
  new Date(modified).toISOString()

type KoofrRequestOptions = Pick<RequestInit, "signal">

const fetchKoofr = async (
  credentials: KoofrCredentials,
  url: string,
  options?: KoofrRequestOptions,
) => {
  const response = await fetch(url, {
    ...options,
    headers: getKoofrAuthorizationHeaders(credentials),
  })

  if (!response.ok) throw await toKoofrApiError(response)

  return response
}

const fetchKoofrJson = async <T>(
  credentials: KoofrCredentials,
  url: string,
  schema: z.ZodType<T>,
  options?: KoofrRequestOptions,
) => {
  const answer = await (await fetchKoofr(credentials, url, options)).text()

  return readKoofrAnswer(function parseKoofrJson() {
    return schema.parse(JSON.parse(answer))
  })
}

/** Koofr's answer with the file's content as its body. */
export const fetchKoofrFile = (
  credentials: KoofrCredentials,
  location: KoofrLocation,
) => fetchKoofr(credentials, buildKoofrFileContentUrl(location))

export const listKoofrPlaces = async (
  credentials: KoofrCredentials,
  options?: KoofrRequestOptions,
) => {
  const { places } = await fetchKoofrJson(
    credentials,
    `${KOOFR_URL}/api/v2.1/places`,
    koofrPlacesSchema,
    options,
  )

  return places
}

export const listKoofrFiles = async (
  credentials: KoofrCredentials,
  folder: KoofrLocation,
  options?: KoofrRequestOptions,
) => {
  const { files } = await fetchKoofrJson(
    credentials,
    toMountFilesUrl("api", "list", folder),
    koofrFilesSchema,
    options,
  )

  return files
}

export const getKoofrFileInfo = (
  credentials: KoofrCredentials,
  location: KoofrLocation,
  options?: KoofrRequestOptions,
) =>
  fetchKoofrJson(
    credentials,
    toMountFilesUrl("api", "info", location),
    koofrFileSchema,
    options,
  )

async function* readTextLines(body: ReadableStream<Uint8Array<ArrayBuffer>>) {
  const reader = body.pipeThrough(new TextDecoderStream()).getReader()

  try {
    let unfinishedLine = ""

    while (true) {
      const { done, value } = await reader.read()

      if (done) break

      const lines = (unfinishedLine + value).split("\n")
      unfinishedLine = lines.pop() ?? ""

      yield* lines
    }

    yield unfinishedLine
  } finally {
    await reader.cancel()
  }
}

/**
 * Every file and folder under `folder`, at any depth, as Koofr sends them.
 * Each path starts at the place's root.
 *
 * @throws `KoofrAnswerError` with Koofr's message as soon as Koofr cannot
 * list part of `folder`, and for a line that this client cannot read.
 * @throws `KoofrApiError` with the answer's status when the answer has no line
 * for `folder` itself, as an answer with no body does. Koofr always sends that
 * line first, so an answer without it does not show that `folder` is empty.
 */
export async function* listKoofrFilesRecursively(
  credentials: KoofrCredentials,
  folder: KoofrLocation,
  options?: KoofrRequestOptions,
) {
  const response = await fetchKoofr(
    credentials,
    toMountFilesUrl("content/api", "listrecursive", folder),
    options,
  )
  const lines = response.body ? readTextLines(response.body) : []
  let hasListedFolderLine = false

  for await (const line of lines) {
    if (line === "") continue

    const listLine = readKoofrAnswer(function parseListLine() {
      return koofrRecursiveListLineSchema.parse(JSON.parse(line))
    })

    if (listLine.type === "error") {
      throw new KoofrAnswerError(listLine.error.message)
    }

    const isListedFolder = listLine.path === "/"

    if (isListedFolder) {
      hasListedFolderLine = true

      continue
    }

    yield {
      path: joinKoofrPath(folder.path, listLine.path.slice(1)),
      file: listLine.file,
    }
  }

  if (!hasListedFolderLine) {
    throw new KoofrApiError(response.status, response.statusText)
  }
}
