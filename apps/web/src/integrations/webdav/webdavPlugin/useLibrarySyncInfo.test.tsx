import type { ReactNode } from "react"
import { i18n } from "@lingui/core"
import { I18nProvider } from "@lingui/react"
import { renderHook } from "@testing-library/react"
import type {
  LibrarySyncDocTypeFor,
  WebdavConnectorDocType,
} from "@oboku/shared"
import { beforeAll, describe, expect, it, vi } from "vitest"
import { activateLocale } from "../../../i18n/activateLocale"

const { useConnector } = vi.hoisted(function createConnectorMocks() {
  return { useConnector: vi.fn() }
})

vi.mock("../../../connectors/useConnector", function mockConnector() {
  return { useConnector }
})

import { useLibrarySyncInfo } from "./useLibrarySyncInfo"

const librarySync: LibrarySyncDocTypeFor<"webdav"> = {
  _id: "data-source",
  _rev: "1-data-source",
  rxdbMeta: { lwt: 0 },
  rx_model: "datasource",
  type: "webdav",
  createdAt: "2026-01-01T00:00:00.000Z",
  modifiedAt: null,
  lastSyncedAt: null,
  syncStatus: null,
  data_v2: { connectorId: "connector", items: ["/books"] },
}

const connectorWithoutUrl: Omit<WebdavConnectorDocType, "url"> = {
  id: "connector",
  type: "webdav",
  username: "reader",
  passwordAsSecretId: "secret",
}

function EnglishI18nProvider({ children }: { children: ReactNode }) {
  return <I18nProvider i18n={i18n}>{children}</I18nProvider>
}

describe("useLibrarySyncInfo", () => {
  beforeAll(function activateEnglish() {
    return activateLocale("en")
  })

  it.each([
    {
      form: "has a scheme",
      url: "https://nas.local:5005/dav",
      label: "webdav://reader@nas.local (1 location)",
    },
    {
      form: "has no scheme",
      url: "192.168.1.10/dav",
      label: "webdav://? (1 location)",
    },
    {
      form: "is a host and port",
      url: "nas.local:5005/dav",
      label: "webdav://? (1 location)",
    },
  ])(
    "labels a source whose connector URL $form as $label",
    ({ url, label }) => {
      useConnector.mockReturnValue({ data: { ...connectorWithoutUrl, url } })

      const { result } = renderHook(
        function renderWebdavSourceInfo() {
          return useLibrarySyncInfo({ librarySync, enabled: true })
        },
        { wrapper: EnglishI18nProvider },
      )

      expect(result.current.name).toBe(label)
    },
  )
})
