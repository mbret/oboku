import type createNano from "nano"
import { firstValueFrom, Subject } from "rxjs"
import { findMovedLinksByFingerprint } from "./findMovedLinksByFingerprint.js"

type TestLinkData = { filePath: string; md5?: string }

type TestLink = { _id: string; book: string | null; data: TestLinkData }

const DUNE_MD5 = "f4bb0f5be83d1578c4e27c66a82facdb"

const toFile = (filePath: string, md5: string | null = DUNE_MD5) => ({
  linkData: { filePath, ...(md5 !== null && { md5 }) },
})

const toLink = (
  id: string,
  filePath: string,
  md5: string | null = DUNE_MD5,
): TestLink => ({
  _id: id,
  book: `book-of-${id}`,
  data: { filePath, ...(md5 !== null && { md5 }) },
})

const createUserDb = (
  deletedBookIds: ReadonlyArray<string> = [],
): Pick<createNano.DocumentScope<unknown>, "fetchRevs"> => ({
  fetchRevs: async function fetchBookRevisions({ keys }: { keys: string[] }) {
    return {
      offset: 0,
      total_rows: keys.length,
      rows: keys.map(function toRevisionRow(key) {
        return deletedBookIds.includes(key)
          ? { id: key, key, value: { rev: "2-b", deleted: true } }
          : { id: key, key, value: { rev: "1-a" } }
      }),
    }
  },
})

const findMoved = ({
  links,
  files,
  bookFiles = files,
  goneLinkIds = links.map(({ _id }) => _id),
  deletedBookIds,
  isGone = vi.fn(async function isGoneFromSource(link: TestLink) {
    return goneLinkIds.includes(link._id)
  }),
}: {
  links: ReadonlyArray<TestLink>
  files: ReadonlyArray<{ linkData: TestLinkData }>
  bookFiles?: ReadonlyArray<{ linkData: TestLinkData }>
  goneLinkIds?: ReadonlyArray<string>
  deletedBookIds?: ReadonlyArray<string>
  isGone?: (link: TestLink) => Promise<boolean>
}) => {
  const moving = findMovedLinksByFingerprint({
    db: createUserDb(deletedBookIds),
    links,
    files,
    bookFiles,
    toFingerprint: ({ md5 }) => md5,
    toPathKey: ({ filePath }) => filePath,
    isGone,
  })

  return { moving, isGone }
}

describe("findMovedLinksByFingerprint", () => {
  it("finds the book file of a file moved and renamed, once the source no longer has its old path", async () => {
    const link = toLink("dune", "/Books/Dune.epub")
    const movedFile = toFile("/Archive/Dune (1965).epub")

    const { moving, isGone } = findMoved({ links: [link], files: [movedFile] })

    await expect(moving).resolves.toEqual([
      { link, linkData: movedFile.linkData },
    ])
    expect(isGone).toHaveBeenCalledExactlyOnceWith(link)
  })

  it("picks, among new files that share the fingerprint, the one named as the gone book file without its directives", async () => {
    const link = toLink("dune", "/Books/Dune.epub")
    const taggedFile = toFile("/Archive/Dune [oboku~tags~classic].epub")
    const copiedFile = toFile("/Archive/Dune copy.epub")

    const { moving } = findMoved({
      links: [link],
      files: [taggedFile, copiedFile],
    })

    await expect(moving).resolves.toEqual([
      { link, linkData: taggedFile.linkData },
    ])
  })

  it("picks, among gone book files that share the fingerprint, the one named as the new file", async () => {
    const link = toLink("dune", "/Books/Dune.epub")
    const copyLink = toLink("dune-copy", "/Books/Dune copy.epub")
    const movedFile = toFile("/Archive/Dune.epub")

    const { moving } = findMoved({
      links: [link, copyLink],
      files: [movedFile],
    })

    await expect(moving).resolves.toEqual([
      { link, linkData: movedFile.linkData },
    ])
  })

  it("pairs each gone book file with the new file of its name when a folder holding a copy moves", async () => {
    const link = toLink("dune", "/Books/Dune.epub")
    const copyLink = toLink("dune-copy", "/Books/Dune copy.epub")
    const movedFile = toFile("/Archive/Dune.epub")
    const movedCopy = toFile("/Archive/Dune copy.epub")

    const { moving } = findMoved({
      links: [link, copyLink],
      files: [movedFile, movedCopy],
    })

    await expect(moving).resolves.toEqual(
      expect.arrayContaining([
        { link, linkData: movedFile.linkData },
        { link: copyLink, linkData: movedCopy.linkData },
      ]),
    )
    await expect(moving).resolves.toHaveLength(2)
  })

  it("finds the book file of a file renamed by letter case only, without asking the source", async () => {
    const link = toLink("dune", "/Books/dune.epub")
    const renamedFile = toFile("/Books/Dune.epub")

    const { moving, isGone } = findMoved({
      links: [link],
      files: [renamedFile],
      goneLinkIds: [],
    })

    await expect(moving).resolves.toEqual([
      { link, linkData: renamedFile.linkData },
    ])
    expect(isGone).not.toHaveBeenCalled()
  })

  it("asks the source about four book files at most at a time", async () => {
    const links = Array.from({ length: 6 }, (_, index) =>
      toLink(`book-${index}`, `/Books/${index}.epub`, `md5-${index}`),
    )
    const files = links.map((_, index) =>
      toFile(`/Archive/${index}.epub`, `md5-${index}`),
    )
    const answers = new Subject<boolean>()
    const isGone = vi.fn(function waitForAnswer() {
      return firstValueFrom(answers)
    })

    const { moving } = findMoved({ links, files, isGone })
    await vi.waitFor(function expectFourChecks() {
      expect(isGone).toHaveBeenCalledTimes(4)
    })
    await new Promise(setImmediate)

    expect(isGone).toHaveBeenCalledTimes(4)

    answers.next(true)
    await vi.waitFor(function expectTheOtherChecks() {
      expect(isGone).toHaveBeenCalledTimes(6)
    })
    answers.next(true)

    await expect(moving).resolves.toHaveLength(6)
  })

  it.each([
    {
      case: "several new files share the fingerprint and none has the gone book file's name",
      links: [toLink("dune", "/Books/Dune.epub")],
      files: [toFile("/A/Dune copy.epub"), toFile("/B/Dune 2.epub")],
    },
    {
      case: "several new files have the gone book file's name",
      links: [toLink("dune", "/Books/Dune.epub")],
      files: [toFile("/A/Dune.epub"), toFile("/B/Dune.epub")],
    },
    {
      case: "the book file has no fingerprint yet",
      links: [toLink("dune", "/Books/Dune.epub", null)],
      files: [toFile("/Archive/Dune.epub")],
    },
    {
      case: "the new file has no fingerprint",
      links: [toLink("dune", "/Books/Dune.epub")],
      files: [toFile("/Archive/Dune.epub", null)],
    },
    {
      case: "the new file already has its own book file",
      links: [
        toLink("dune", "/Books/Dune.epub"),
        toLink("archived-dune", "/Archive/Dune.epub"),
      ],
      files: [toFile("/Archive/Dune.epub")],
    },
  ])("finds none when $case", async ({ links, files }) => {
    const { moving } = findMoved({ links, files })

    await expect(moving).resolves.toEqual([])
  })

  it("finds none when the source still has the old path", async () => {
    const { moving } = findMoved({
      links: [toLink("dune", "/Books/Dune.epub")],
      files: [toFile("/Archive/Dune.epub")],
      goneLinkIds: [],
    })

    await expect(moving).resolves.toEqual([])
  })

  it("finds none for a copy whose original is still listed, without asking the source", async () => {
    const { moving, isGone } = findMoved({
      links: [toLink("dune", "/Books/Dune.epub")],
      files: [toFile("/Books/Dune.epub"), toFile("/Books/Dune copy.epub")],
    })

    await expect(moving).resolves.toEqual([])
    expect(isGone).not.toHaveBeenCalled()
  })

  it("finds none for a file that the sync does not make a book of", async () => {
    const ignoredFile = toFile("/Drafts/Dune.epub")

    const { moving } = findMoved({
      links: [toLink("dune", "/Books/Dune.epub")],
      files: [ignoredFile],
      bookFiles: [],
    })

    await expect(moving).resolves.toEqual([])
  })

  it("finds none for the book file of a deleted book", async () => {
    const { moving } = findMoved({
      links: [toLink("dune", "/Books/Dune.epub")],
      files: [toFile("/Archive/Dune.epub")],
      deletedBookIds: ["book-of-dune"],
    })

    await expect(moving).resolves.toEqual([])
  })
})
