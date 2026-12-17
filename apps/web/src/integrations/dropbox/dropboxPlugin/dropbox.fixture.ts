import { DropboxAuth } from "dropbox"
import { vi } from "vitest"
import { dropboxAuthSignal } from "./lib/auth"

const file = (id: string, pathDisplay: string) => ({
  ".tag": "file",
  id,
  name: pathDisplay.slice(pathDisplay.lastIndexOf("/") + 1),
  path_lower: pathDisplay.toLowerCase(),
  path_display: pathDisplay,
})

const folder = (id: string, pathDisplay: string) => ({
  ...file(id, pathDisplay),
  ".tag": "folder",
})

export const BOOKS = folder("id:books", "/Books")
export const SCI_FI = folder("id:sci-fi", "/Books/Sci-Fi")
export const DUNE = file("id:dune", "/Books/Dune.epub")
export const COMICS = folder("id:comics", "/Comics")
export const NOTES = file("id:notes", "/notes.docx")

const ITEMS_BY_ID = new Map(
  [BOOKS, SCI_FI, DUNE, COMICS, NOTES].map((item) => [item.id, item]),
)

/** The pages of each folder, by the path that `files/list_folder` takes. */
const PAGES_BY_FOLDER: Record<string, unknown[][]> = {
  "": [[BOOKS], [COMICS, NOTES, { ".tag": "deleted", name: "Old" }]],
  [BOOKS.id]: [[DUNE, SCI_FI]],
}

const answerJson = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  })

export const answerDropboxError = (status: number, errorSummary: string) =>
  answerJson({ error_summary: errorSummary, error: {} }, status)

const toPageAnswer = (folderPath: string, pageIndex: number) => {
  const pages = PAGES_BY_FOLDER[folderPath] ?? [[]]

  return answerJson({
    entries: pages[pageIndex],
    cursor: JSON.stringify({ folderPath, pageIndex: pageIndex + 1 }),
    has_more: pageIndex < pages.length - 1,
  })
}

const toEndpoint = (input: RequestInfo | URL) =>
  new URL(input instanceof Request ? input.url : String(input)).pathname

const answerMetadata = (fileId: string) => {
  const item = ITEMS_BY_ID.get(fileId)

  return item ? answerJson(item) : answerDropboxError(409, "path/not_found/..")
}

export const dropboxFetch = vi.fn<typeof fetch>()

/**
 * Answers as the user's Dropbox with `PAGES_BY_FOLDER`. `answerMetadataOf`
 * can answer `files/get_metadata` in place of it.
 */
export const serveDropbox = (
  answerMetadataOf: (fileId: string) => Response | undefined = () => undefined,
) => {
  dropboxFetch.mockImplementation(async function answerAsDropbox(input, init) {
    const endpoint = toEndpoint(input)
    const arg = JSON.parse(String(init?.body))

    if (endpoint === "/2/files/get_metadata") {
      return answerMetadataOf(arg.path) ?? answerMetadata(arg.path)
    }

    if (endpoint === "/2/files/list_folder") return toPageAnswer(arg.path, 0)

    if (endpoint === "/2/files/list_folder/continue") {
      const { folderPath, pageIndex } = JSON.parse(arg.cursor)

      return toPageAnswer(folderPath, pageIndex)
    }

    throw new Error(`No fake answer for ${endpoint}`)
  })
}

export const requestedMetadataPaths = () =>
  dropboxFetch.mock.calls.flatMap(function toMetadataPath([input, init]) {
    return toEndpoint(input) === "/2/files/get_metadata"
      ? [JSON.parse(String(init?.body)).path]
      : []
  })

export const useValidDropboxToken = () => {
  dropboxAuthSignal.update(
    new DropboxAuth({
      clientId: "dropbox-client-id",
      accessToken: "dropbox-access-token",
      accessTokenExpiresAt: new Date(Date.now() + 1000 * 60 * 60 * 4),
      fetch: dropboxFetch,
    }),
  )
}
