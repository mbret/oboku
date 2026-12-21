import { i18n } from "@lingui/core"
import { I18nProvider } from "@lingui/react"
import {
  QueryClient,
  QueryClientProvider,
  useMutation,
} from "@tanstack/react-query"
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest"
import { userEvent } from "vitest/browser"
import { OfflineError } from "../errors/errors.shared"
import { activateLocale } from "../i18n/activateLocale"
import { SetupMasterPasswordDialog } from "./SetupMasterPasswordDialog"

const { updateMasterKey } = vi.hoisted(function createUpdateMasterKeySpy() {
  return { updateMasterKey: vi.fn<() => Promise<unknown>>() }
})

vi.mock("../settings/useSettings", function mockUseSettings() {
  return {
    useSettings: function useSettingsWithoutMasterPassword() {
      return { data: {} }
    },
  }
})

vi.mock("./useUpdateMasterKey", function mockUseUpdateMasterKey() {
  return {
    useUpdateMasterKey: function useUpdateMasterKeyWithSpy(options?: {
      meta?: Record<string, unknown>
    }) {
      return useMutation({ ...options, mutationFn: updateMasterKey })
    },
  }
})

function renderDialog({ open }: { open: boolean }) {
  const queryClient = new QueryClient()
  const onClose = vi.fn()
  const dialog = (isOpen: boolean) => (
    <I18nProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <SetupMasterPasswordDialog open={isOpen} onClose={onClose} />
      </QueryClientProvider>
    </I18nProvider>
  )
  const { rerender } = render(dialog(open))

  return {
    setOpen: function setOpen(isOpen: boolean) {
      rerender(dialog(isOpen))
    },
  }
}

async function submitPassword() {
  await userEvent.fill(screen.getByLabelText(/^Password/), "new-password")
  await userEvent.click(screen.getByRole("button", { name: "Initialize" }))
}

describe("SetupMasterPasswordDialog", () => {
  beforeAll(function activateEnglish() {
    return activateLocale("en")
  })

  afterEach(cleanup)

  it("shows the message of the error that stopped the save", async () => {
    updateMasterKey.mockRejectedValue(new OfflineError())
    renderDialog({ open: true })

    await submitPassword()

    const alert = await screen.findByRole("alert")

    expect(alert.textContent).toBe(
      "You need to be online to proceed with this action",
    )
  })

  it("forgets the error when the dialog opens again", async () => {
    updateMasterKey.mockRejectedValue(new OfflineError())
    const { setOpen } = renderDialog({ open: true })

    await submitPassword()
    await screen.findByRole("alert")

    setOpen(false)
    setOpen(true)

    await screen.findByLabelText(/^Password/)
    expect(screen.queryByRole("alert")).toBeNull()
  })
})
