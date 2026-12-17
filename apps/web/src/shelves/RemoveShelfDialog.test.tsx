import { i18n } from "@lingui/core"
import { I18nProvider } from "@lingui/react"
import { activateLocale } from "../i18n/activateLocale"
import { cleanup, render, screen } from "@testing-library/react"
import { beforeAll, afterEach, describe, expect, it, vi } from "vitest"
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
    <I18nProvider i18n={i18n}>
      <RemoveShelfDialog
        shelfId="comics"
        onCancel={vi.fn()}
        onConfirm={onConfirm}
      />
    </I18nProvider>,
  )

  return { onConfirm }
}

const NOT_SHELF_DIRECTIVE_CHECKBOX = {
  name: "Don't let library syncs add it back",
}

beforeAll(function activateEnglish() {
  return activateLocale("en")
})

describe("RemoveShelfDialog", () => {
  afterEach(cleanup)

  it("stores the not-shelf directive for a shelf that a library sync covers when the user ticks it", async () => {
    const { onConfirm } = renderDialog({ isShelfCoveredByLibrarySync: true })

    const notShelfDirectiveCheckbox = screen.getByRole(
      "checkbox",
      NOT_SHELF_DIRECTIVE_CHECKBOX,
    )

    expect(notShelfDirectiveCheckbox).not.toBeChecked()

    await userEvent.click(notShelfDirectiveCheckbox)
    await userEvent.click(screen.getByRole("button", { name: "Remove" }))

    expect(onConfirm).toHaveBeenCalledExactlyOnceWith({
      _id: "comics",
      storeNotShelfDirective: true,
    })
  })

  it("stores no directive when the user does not tick it", async () => {
    const { onConfirm } = renderDialog({ isShelfCoveredByLibrarySync: true })

    await userEvent.click(screen.getByRole("button", { name: "Remove" }))

    expect(onConfirm).toHaveBeenCalledExactlyOnceWith({
      _id: "comics",
      storeNotShelfDirective: false,
    })
  })

  it("offers no directive for a shelf that no library sync covers", async () => {
    const { onConfirm } = renderDialog({ isShelfCoveredByLibrarySync: false })

    expect(screen.getByText('Remove "Comics"?')).toBeVisible()
    expect(
      screen.queryByRole("checkbox", NOT_SHELF_DIRECTIVE_CHECKBOX),
    ).toBeNull()

    await userEvent.click(screen.getByRole("button", { name: "Remove" }))

    expect(onConfirm).toHaveBeenCalledExactlyOnceWith({
      _id: "comics",
      storeNotShelfDirective: false,
    })
  })
})
