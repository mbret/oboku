import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { userEvent } from "vitest/browser"
import { RemoveShelfDialog } from "./RemoveShelfDialog"

const mocks = vi.hoisted(function createRemoveShelfDialogMocks() {
  return {
    useShelf: vi.fn(function useComicsShelf() {
      return {
        data: {
          metadata: [{ type: "user", title: "Comics" }],
          librarySyncIds: ["library-sync"],
        },
      }
    }),
    useIsShelfCoveredByLibrarySync: vi.fn<() => { data: boolean }>(),
  }
})

vi.mock("./useShelf", function mockUseShelf() {
  return { useShelf: mocks.useShelf }
})

vi.mock(
  "./useIsShelfCoveredByLibrarySync",
  function mockUseIsShelfCoveredByLibrarySync() {
    return {
      useIsShelfCoveredByLibrarySync: mocks.useIsShelfCoveredByLibrarySync,
    }
  },
)

const renderDialog = ({
  isShelfCoveredByLibrarySync,
}: {
  isShelfCoveredByLibrarySync: boolean
}) => {
  mocks.useIsShelfCoveredByLibrarySync.mockReturnValue({
    data: isShelfCoveredByLibrarySync,
  })
  const onConfirm = vi.fn()

  render(
    <RemoveShelfDialog
      shelfId="comics"
      onCancel={vi.fn()}
      onConfirm={onConfirm}
    />,
  )

  return { onConfirm }
}

const MARK_FOLDER_CHECKBOX = { name: "Don't let library syncs add it back" }

describe("RemoveShelfDialog", () => {
  afterEach(cleanup)

  it("marks the folder of a shelf that a library sync covers as not a shelf when the user ticks it", async () => {
    const { onConfirm } = renderDialog({ isShelfCoveredByLibrarySync: true })

    const markFolderCheckbox = screen.getByRole(
      "checkbox",
      MARK_FOLDER_CHECKBOX,
    )

    expect(markFolderCheckbox).not.toBeChecked()

    await userEvent.click(markFolderCheckbox)
    await userEvent.click(screen.getByRole("button", { name: "Remove" }))

    expect(onConfirm).toHaveBeenCalledExactlyOnceWith({
      _id: "comics",
      markFolderAsNotAShelf: true,
    })
  })

  it("keeps the folder a shelf when the user does not tick it", async () => {
    const { onConfirm } = renderDialog({ isShelfCoveredByLibrarySync: true })

    await userEvent.click(screen.getByRole("button", { name: "Remove" }))

    expect(onConfirm).toHaveBeenCalledExactlyOnceWith({
      _id: "comics",
      markFolderAsNotAShelf: false,
    })
  })

  it("offers no folder mark for a shelf that no library sync covers", async () => {
    const { onConfirm } = renderDialog({ isShelfCoveredByLibrarySync: false })

    expect(screen.getByText('Remove "Comics"?')).toBeVisible()
    expect(screen.queryByRole("checkbox", MARK_FOLDER_CHECKBOX)).toBeNull()

    await userEvent.click(screen.getByRole("button", { name: "Remove" }))

    expect(onConfirm).toHaveBeenCalledExactlyOnceWith({
      _id: "comics",
      markFolderAsNotAShelf: false,
    })
  })
})
