import { i18n } from "@lingui/core"
import { I18nProvider } from "@lingui/react"
import type { NotificationsListResponse } from "@oboku/shared"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, render, screen } from "@testing-library/react"
import { MemoryRouter } from "react-router"
import { afterEach, beforeAll, describe, expect, it } from "vitest"
import { HttpApiClientWeb, HttpClientApiContext } from "../../http"
import { activateLocale } from "../../i18n/activateLocale"
import { NotificationCard } from "./NotificationCard"

const storedFields = {
  id: 1,
  createdAt: "2026-12-28T10:00:00.000Z",
  severity: "success",
  title: "Title stored by the API",
  body: null,
  seenAt: null,
  archivedAt: null,
} as const

const renderCard = (notification: NotificationsListResponse[number]) =>
  render(
    <I18nProvider i18n={i18n}>
      <QueryClientProvider client={new QueryClient()}>
        <HttpClientApiContext.Provider value={new HttpApiClientWeb()}>
          <MemoryRouter>
            <NotificationCard notification={notification} />
          </MemoryRouter>
        </HttpClientApiContext.Provider>
      </QueryClientProvider>
    </I18nProvider>,
  )

describe("NotificationCard", () => {
  beforeAll(function activateFrench() {
    return activateLocale("fr")
  })

  afterEach(cleanup)

  it("titles a finished sync in the app's language, not with the title the API stored", () => {
    renderCard({
      ...storedFields,
      kind: "sync_finished",
      data: { datasourceId: "library-sync", state: "success" },
    })

    expect(screen.getByText("Synchronisation terminée")).toBeTruthy()
    expect(screen.queryByText(storedFields.title)).toBeNull()
  })

  it("titles an admin's message with the title the admin wrote", () => {
    renderCard({ ...storedFields, kind: "admin_broadcast", data: null })

    expect(screen.getByText(storedFields.title)).toBeTruthy()
  })
})
