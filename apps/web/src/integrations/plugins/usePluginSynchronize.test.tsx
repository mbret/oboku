import type { ReactNode } from "react"
import { i18n } from "@lingui/core"
import { I18nProvider } from "@lingui/react"
import { activateLocale } from "../../i18n/activateLocale"
import { renderHook } from "@testing-library/react"
import { beforeAll, describe, expect, it, vi } from "vitest"

const { createRequestPopupDialog } = vi.hoisted(function createPopupMocks() {
  return {
    createRequestPopupDialog: vi.fn(
      function createMockRequestPopupDialog(_options: { name: string }) {
        return async function requestPopup() {
          return true
        }
      },
    ),
  }
})

vi.mock("./configure", async function mockPluginHooks(importOriginal) {
  const { pluginsByType } = await importOriginal<typeof import("./configure")>()

  return {
    pluginsByType: Object.fromEntries(
      Object.values(pluginsByType).map(function mockSynchronizeHook(plugin) {
        return [
          plugin.type,
          {
            name: plugin.name,
            useSynchronize: vi.fn(function useMockSynchronize() {
              return { mutateAsync: vi.fn() }
            }),
          },
        ]
      }),
    ),
  }
})
vi.mock("./useCreateRequestPopupDialog", function mockRequestPopupDialog() {
  return {
    useCreateRequestPopupDialog: function useMockCreateRequestPopupDialog() {
      return createRequestPopupDialog
    },
  }
})

import { pluginsByType } from "./configure"
import { usePluginSynchronize } from "./usePluginSynchronize"

function EnglishI18nProvider({ children }: { children: ReactNode }) {
  return <I18nProvider i18n={i18n}>{children}</I18nProvider>
}

describe("usePluginSynchronize", function testUsePluginSynchronize() {
  beforeAll(function activateEnglish() {
    return activateLocale("en")
  })

  it("names each provider's popup after its plugin's display name", function namePopupsAfterPlugins() {
    renderHook(usePluginSynchronize, { wrapper: EnglishI18nProvider })

    for (const plugin of Object.values(pluginsByType)) {
      const popupCallIndex = createRequestPopupDialog.mock.calls.findIndex(
        ([options]) => options.name === i18n._(plugin.name),
      )
      const popupNamedAfterPlugin =
        createRequestPopupDialog.mock.results[popupCallIndex]?.value

      expect(plugin.useSynchronize).toHaveBeenCalledWith({
        requestPopup: popupNamedAfterPlugin,
      })
    }
  })
})
