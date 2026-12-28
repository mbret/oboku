import { i18n } from "@lingui/core"
import { I18nProvider } from "@lingui/react"
import { activateLocale } from "../../i18n/activateLocale"
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react"
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest"
import { createCustomDialog } from "./createCustomDialog"
import { createDialog } from "./createDialog"
import { DialogProvider } from "./DialogProvider"
import { createConfirmDialogOptions, showConfirmDialog } from "./presets"
import { dialogSignal } from "./state"

const renderDialogProvider = () => {
  render(
    <I18nProvider i18n={i18n}>
      <DialogProvider>
        <div>Application content</div>
      </DialogProvider>
    </I18nProvider>,
  )
}

describe("DialogProvider", () => {
  beforeAll(function activateEnglish() {
    return activateLocale("en")
  })

  beforeEach(() => {
    dialogSignal.update([])
  })

  afterEach(() => {
    cleanup()
    dialogSignal.update([])
  })

  it("renders template dialogs created programmatically", async () => {
    renderDialogProvider()

    let dialog: ReturnType<typeof createDialog<string>> | undefined
    act(() => {
      dialog = createDialog<string>({
        title: "Remove books",
        message: "This cannot be undone.",
        actions: [{ title: "Remove", onAction: () => "removed" }],
      })
    })
    if (!dialog) {
      throw new Error("Expected a dialog handle")
    }

    expect(await screen.findByRole("dialog")).not.toBeNull()
    expect(screen.getByText("Remove books")).not.toBeNull()
    expect(screen.getByText("This cannot be undone.")).not.toBeNull()

    fireEvent.click(screen.getByRole("button", { name: "Remove" }))

    await expect(dialog.promise).resolves.toBe("removed")
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull()
    })
  })

  it("renders confirm preset actions with the safe action emphasized", async () => {
    renderDialogProvider()

    let dialog: ReturnType<typeof createDialog<boolean>> | undefined
    act(() => {
      dialog = createDialog(
        createConfirmDialogOptions({ actions: [{ title: "Overwrite" }] }),
      )
    })
    if (!dialog) {
      throw new Error("Expected a dialog handle")
    }

    expect(await screen.findByRole("dialog")).not.toBeNull()

    const cancelButton = screen.getByRole("button", { name: "Cancel" })
    const actionButton = screen.getByRole("button", { name: "Overwrite" })

    expect(cancelButton.className).toContain("MuiButton-contained")
    expect(actionButton.className).toContain("MuiButton-outlined")

    fireEvent.click(actionButton)

    await expect(dialog.promise).resolves.toBe(true)
  })

  it("resolves confirm preset cancellation as false", async () => {
    renderDialogProvider()

    let dialog: ReturnType<typeof createDialog<boolean>> | undefined
    act(() => {
      dialog = createDialog(createConfirmDialogOptions())
    })
    if (!dialog) {
      throw new Error("Expected a dialog handle")
    }

    expect(await screen.findByRole("dialog")).not.toBeNull()

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }))

    await expect(dialog.promise).resolves.toBe(false)
  })

  it("shows confirm dialogs through the async wrapper", async () => {
    renderDialogProvider()

    let result: Promise<boolean> | undefined
    act(() => {
      result = showConfirmDialog({ actions: [{ title: "Continue" }] })
    })
    if (!result) {
      throw new Error("Expected a dialog result")
    }

    expect(await screen.findByRole("dialog")).not.toBeNull()

    fireEvent.click(screen.getByRole("button", { name: "Continue" }))

    await expect(result).resolves.toBe(true)
  })

  it("renders custom dialogs created programmatically", async () => {
    renderDialogProvider()

    let dialog: ReturnType<typeof createCustomDialog<string>> | undefined
    act(() => {
      dialog = createCustomDialog<string>({
        render: ({ confirm }) => (
          <div aria-label="Custom flow" role="dialog">
            <p>Custom dialog body</p>
            <button type="button" onClick={() => confirm("accepted")}>
              Accept
            </button>
          </div>
        ),
      })
    })
    if (!dialog) {
      throw new Error("Expected a dialog handle")
    }

    expect(
      await screen.findByRole("dialog", { name: "Custom flow" }),
    ).not.toBeNull()
    expect(screen.getByText("Custom dialog body")).not.toBeNull()

    fireEvent.click(screen.getByRole("button", { name: "Accept" }))

    await expect(dialog.promise).resolves.toBe("accepted")
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "Custom flow" })).toBeNull()
    })
  })
})
