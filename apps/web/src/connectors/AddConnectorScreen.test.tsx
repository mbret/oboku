import { i18n } from "@lingui/core"
import { I18nProvider } from "@lingui/react"
import { activateLocale } from "../i18n/activateLocale"
import { cleanup, render, screen } from "@testing-library/react"
import { userEvent } from "vitest/browser"
import { type PathParam, Route, Routes, useParams } from "react-router"
import { beforeAll, afterEach, describe, expect, it, vi } from "vitest"

vi.mock(
  "../integrations/synology/drive/synologyDrivePlugin/connectors/ConnectorForm",
  () => ({
    ConnectorForm: function FakeSynologyConnectorForm({
      onSubmitSuccess,
    }: {
      onSubmitSuccess: () => void
    }) {
      return (
        <button type="button" onClick={onSubmitSuccess}>
          Save connector
        </button>
      )
    },
  }),
)

import { NavigationRouter } from "@oboku/react-router-navigation"
import { ROUTES } from "../navigation/routes"
import { AddConnectorScreen } from "./AddConnectorScreen"

function IntegrationPage() {
  const { type } = useParams<PathParam<typeof ROUTES.INTEGRATION>>()

  return <div>Integration page of {type}</div>
}

function renderAddConnectorScreen(path: string) {
  window.history.replaceState(null, "", path)
  render(
    <I18nProvider i18n={i18n}>
      <NavigationRouter>
        <Routes>
          <Route
            path={ROUTES.INTEGRATION_CONNECTORS_NEW}
            element={<AddConnectorScreen />}
          />
          <Route path={ROUTES.INTEGRATION} element={<IntegrationPage />} />
        </Routes>
      </NavigationRouter>
    </I18nProvider>,
  )
}

beforeAll(function activateEnglish() {
  return activateLocale("en")
})

describe("AddConnectorScreen", () => {
  afterEach(() => {
    cleanup()
  })

  it("shows the form of the connector type and returns to its integration page once saved", async () => {
    renderAddConnectorScreen("/integrations/synology-drive/connectors/new")

    expect(screen.getByText("Synology Drive: New connector")).toBeDefined()

    await userEvent.click(
      screen.getByRole("button", { name: "Save connector" }),
    )

    expect(
      await screen.findByText("Integration page of synology-drive"),
    ).toBeDefined()
  })

  it("renders nothing for a plugin without connectors", () => {
    renderAddConnectorScreen("/integrations/dropbox/connectors/new")

    expect(screen.queryByText(/New connector/)).toBeNull()
  })
})
