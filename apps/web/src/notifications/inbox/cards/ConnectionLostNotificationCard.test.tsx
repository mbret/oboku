import { i18n } from "@lingui/core"
import { I18nProvider } from "@lingui/react"
import type {
  ConnectionLostNotificationDto,
  SettingsConnectorDocType,
} from "@oboku/shared"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import { MemoryRouter, useLocation } from "react-router"
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest"
import { userEvent } from "vitest/browser"
import {
  KOOFR_ACCOUNT,
  NAS,
} from "../../../connectors/connection/connectorConnection.fixture"
import { HttpClientApiContext } from "../../../http"
import type { HttpApiClientWeb } from "../../../http/HttpClientApi.web"
import { activateLocale } from "../../../i18n/activateLocale"
import { NotificationCard } from "../NotificationCard"

const mocks = vi.hoisted(() => ({ useSettings: vi.fn() }))

vi.mock("../../../settings/useSettings", function mockSettings() {
  return { useSettings: mocks.useSettings }
})

const NOTIFICATION_ID = 10

const toNotification = (
  data: ConnectionLostNotificationDto["data"],
): ConnectionLostNotificationDto => ({
  id: NOTIFICATION_ID,
  kind: "connection_lost",
  data,
  createdAt: "2026-12-22T10:00:00.000Z",
  severity: "warning",
  title: "Title stored by the API",
  body: null,
  seenAt: null,
  archivedAt: null,
})

const setConnectors = (connectors: SettingsConnectorDocType[]) => {
  mocks.useSettings.mockReturnValue({
    data: { _id: "settings", connectors },
    isPending: false,
  })
}

function CurrentPath() {
  return <output>{useLocation().pathname}</output>
}

const renderCard = (data: ConnectionLostNotificationDto["data"]) => {
  const post = vi.fn(async () => ({ data: { ok: true } }))
  // test double: the card only calls the generated client's `post`
  const client = { sdkClient: { post } } as unknown as HttpApiClientWeb

  render(
    <I18nProvider i18n={i18n}>
      <QueryClientProvider client={new QueryClient()}>
        <HttpClientApiContext.Provider value={client}>
          <MemoryRouter initialEntries={["/profile/notifications"]}>
            <NotificationCard notification={toNotification(data)} />
            <CurrentPath />
          </MemoryRouter>
        </HttpClientApiContext.Provider>
      </QueryClientProvider>
    </I18nProvider>,
  )

  return { post }
}

describe("ConnectionLostNotificationCard", () => {
  beforeAll(function activateEnglish() {
    return activateLocale("en")
  })

  beforeEach(() => {
    setConnectors([NAS, KOOFR_ACCOUNT])
  })

  afterEach(cleanup)

  it.each([
    {
      data: { source: "webdav", connectorId: NAS.id },
      names: "WebDAV connector https://nas.example.com/dav/ (reader)",
      path: "/integrations/webdav/connectors/nas",
    },
    {
      data: { source: "koofr", connectorId: KOOFR_ACCOUNT.id },
      names: "Koofr connector reader@koofr.example",
      path: "/integrations/koofr/connectors/koofr",
    },
    {
      data: { source: "google" },
      names: "Google account",
      path: "/integrations/drive",
    },
  ] as const)(
    "names the lost $data.source connection, and opens the screen that connects it again",
    async ({ data, names, path }) => {
      const { post } = renderCard(data)

      expect(screen.getByText("Connection lost")).toBeTruthy()
      expect(
        screen.getByText(`Your ${names} was disconnected`, { exact: false }),
      ).toBeTruthy()

      await userEvent.click(screen.getByRole("link", { name: "Connect again" }))

      expect(screen.getByRole("status").textContent).toBe(path)
      await waitFor(function expectMarkedAsRead() {
        expect(post).toHaveBeenCalledWith(
          expect.objectContaining({ path: { id: NOTIFICATION_ID } }),
        )
      })
    },
  )

  it("offers no way to connect again a connector that was deleted since", () => {
    setConnectors([KOOFR_ACCOUNT])
    renderCard({ source: "webdav", connectorId: NAS.id })

    expect(
      screen.getByText("One of your WebDAV connectors was disconnected", {
        exact: false,
      }),
    ).toBeTruthy()
    expect(screen.queryByRole("link", { name: "Connect again" })).toBeNull()
  })

  it("does not take a connector for deleted while the settings load", () => {
    mocks.useSettings.mockReturnValue({ data: undefined, isPending: true })
    renderCard({ source: "webdav", connectorId: NAS.id })

    expect(
      screen.queryByText("One of your WebDAV connectors", { exact: false }),
    ).toBeNull()
  })
})
