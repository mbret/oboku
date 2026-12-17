import { renderHook } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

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
      Object.values(pluginsByType).map(
        function mockRefreshMetadataHook(plugin) {
          return [
            plugin.type,
            {
              name: plugin.name,
              useRefreshMetadata: vi.fn(function useMockRefreshMetadata() {
                return { mutateAsync: vi.fn() }
              }),
            },
          ]
        },
      ),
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
import { usePluginRefreshMetadata } from "./usePluginRefreshMetadata"

describe("usePluginRefreshMetadata", function testUsePluginRefreshMetadata() {
  beforeEach(function resetMocks() {
    vi.clearAllMocks()
  })

  it("forwards the caller's meta to every provider hook", function forwardMeta() {
    const meta = { suppressGlobalErrorToast: true }

    renderHook(function renderWithMeta() {
      return usePluginRefreshMetadata({ meta })
    })

    for (const plugin of Object.values(pluginsByType)) {
      expect(plugin.useRefreshMetadata).toHaveBeenCalledWith(
        expect.objectContaining({ meta }),
      )
    }
  })

  it("leaves meta unset when the caller wants the global toast", function defaultMeta() {
    renderHook(function renderWithoutOptions() {
      return usePluginRefreshMetadata()
    })

    for (const plugin of Object.values(pluginsByType)) {
      expect(plugin.useRefreshMetadata).toHaveBeenCalledWith(
        expect.objectContaining({ meta: undefined }),
      )
    }
  })

  it("names each provider's popup after its plugin's display name", function namePopupsAfterPlugins() {
    renderHook(function renderWithoutOptions() {
      return usePluginRefreshMetadata()
    })

    for (const plugin of Object.values(pluginsByType)) {
      const popupCallIndex = createRequestPopupDialog.mock.calls.findIndex(
        ([options]) => options.name === plugin.name,
      )
      const popupNamedAfterPlugin =
        createRequestPopupDialog.mock.results[popupCallIndex]?.value

      expect(plugin.useRefreshMetadata).toHaveBeenCalledWith(
        expect.objectContaining({ requestPopup: popupNamedAfterPlugin }),
      )
    }
  })
})
