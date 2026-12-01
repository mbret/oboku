import { z } from "zod"
import { toBasicAuthorization } from "../utils/basicAuthorization"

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

export const joinKoofrPath = (folderPath: string, name: string) =>
  folderPath === "/" ? `/${name}` : `${folderPath}/${name}`

/**
 * The paths of the items directly in `folderPath` that are one of `paths` or
 * hold one, each once.
 */
export const toKoofrChildPathsToward = (
  folderPath: string,
  paths: ReadonlyArray<string>,
) => {
  const prefix = folderPath === "/" ? "/" : `${folderPath}/`
  const childPaths = paths
    .filter((path) => path !== folderPath && path.startsWith(prefix))
    .map(function toChildPath(path) {
      const childPathEnd = path.indexOf("/", prefix.length)

      return childPathEnd === -1 ? path : path.slice(0, childPathEnd)
    })

  return Array.from(new Set(childPaths))
}

const isInsideKoofrFolder = (location: KoofrLocation, folder: KoofrLocation) =>
  location.mountId === folder.mountId &&
  location.path !== folder.path &&
  (folder.path === "/" || location.path.startsWith(`${folder.path}/`))

const isSameKoofrLocation = (left: KoofrLocation, right: KoofrLocation) =>
  left.mountId === right.mountId && left.path === right.path

/** The locations that no other location of the list holds, each once. */
export const toTopMostKoofrLocations = <T extends KoofrLocation>(
  locations: ReadonlyArray<T>,
) =>
  locations.filter(function isHeldByNoOtherLocation(location, index) {
    const isListedEarlier = locations
      .slice(0, index)
      .some((other) => isSameKoofrLocation(other, location))
    const isInsideOtherLocation = locations.some((other) =>
      isInsideKoofrFolder(location, other),
    )

    return !isListedEarlier && !isInsideOtherLocation
  })

export const toKoofrModifiedAt = ({ modified }: Pick<KoofrFile, "modified">) =>
  new Date(modified).toISOString()

const fetchKoofr = async (credentials: KoofrCredentials, url: string) => {
  const response = await fetch(url, {
    headers: getKoofrAuthorizationHeaders(credentials),
  })

  if (!response.ok) throw await toKoofrApiError(response)

  return response
}

const fetchKoofrJson = async <T>(
  credentials: KoofrCredentials,
  url: string,
  schema: z.ZodType<T>,
) => schema.parse(await (await fetchKoofr(credentials, url)).json())

/** Koofr's answer with the file's content as its body. */
export const fetchKoofrFile = (
  credentials: KoofrCredentials,
  location: KoofrLocation,
) => fetchKoofr(credentials, buildKoofrFileContentUrl(location))

export const listKoofrPlaces = async (credentials: KoofrCredentials) => {
  const { places } = await fetchKoofrJson(
    credentials,
    `${KOOFR_URL}/api/v2.1/places`,
    koofrPlacesSchema,
  )

  return places
}

export const listKoofrFiles = async (
  credentials: KoofrCredentials,
  folder: KoofrLocation,
) => {
  const { files } = await fetchKoofrJson(
    credentials,
    toMountFilesUrl("api", "list", folder),
    koofrFilesSchema,
  )

  return files
}

export const getKoofrFileInfo = (
  credentials: KoofrCredentials,
  location: KoofrLocation,
) =>
  fetchKoofrJson(
    credentials,
    toMountFilesUrl("api", "info", location),
    koofrFileSchema,
  )

/** Every file and folder under `folder`, at any depth. Each path starts at the place's root. */
export const listKoofrFilesRecursively = async (
  credentials: KoofrCredentials,
  folder: KoofrLocation,
) => {
  const response = await fetchKoofr(
    credentials,
    toMountFilesUrl("content/api", "listrecursive", folder),
  )
  const lines = (await response.text())
    .split("\n")
    .filter(Boolean)
    .map((line) => koofrRecursiveListLineSchema.parse(JSON.parse(line)))

  return lines.flatMap(function toFileUnderFolder(line) {
    if (line.type === "error") throw new Error(line.error.message)

    const isListedFolder = line.path === "/"

    if (isListedFolder) return []

    return [
      { path: joinKoofrPath(folder.path, line.path.slice(1)), file: line.file },
    ]
  })
}
