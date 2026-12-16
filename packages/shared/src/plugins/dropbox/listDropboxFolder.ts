/** The top of the user's Dropbox, as `files/list_folder` names it. */
export const DROPBOX_ROOT_PATH = ""

type DropboxEntry = { ".tag": string }

type DropboxListFolderResult<Entry> = {
  entries: Entry[]
  cursor: string
  has_more: boolean
}

/** The `files/list_folder` routes of the client of the Dropbox SDK. */
type DropboxFolderLister<Entry> = {
  filesListFolder: (arg: {
    path: string
    include_non_downloadable_files: boolean
  }) => Promise<{ result: DropboxListFolderResult<Entry> }>
  filesListFolderContinue: (arg: {
    cursor: string
  }) => Promise<{ result: DropboxListFolderResult<Entry> }>
}

type FileOrFolder<Entry extends DropboxEntry> = Exclude<
  Entry,
  { ".tag": "deleted" }
>

const isFileOrFolder = <Entry extends DropboxEntry>(
  entry: Entry,
): entry is FileOrFolder<Entry> => entry[".tag"] !== "deleted"

/**
 * The files and folders in the folder at `path`, every page of them, without
 * the deleted entries. `path` is {@link DROPBOX_ROOT_PATH} or the file id of
 * a folder. Rejects with the error of the SDK.
 */
export const listDropboxFolder = async <Entry extends DropboxEntry>(
  dropbox: DropboxFolderLister<Entry>,
  path: string,
): Promise<FileOrFolder<Entry>[]> => {
  const listPagesFrom = async (
    page: DropboxListFolderResult<Entry>,
  ): Promise<Entry[]> => {
    if (!page.has_more) return page.entries

    const { result: nextPage } = await dropbox.filesListFolderContinue({
      cursor: page.cursor,
    })

    return [...page.entries, ...(await listPagesFrom(nextPage))]
  }

  const { result: firstPage } = await dropbox.filesListFolder({
    path,
    include_non_downloadable_files: false,
  })

  return (await listPagesFrom(firstPage)).filter(isFileOrFolder)
}
