import { cleanup, render, screen } from "@testing-library/react"
import { userEvent } from "vitest/browser"
import { Route, Routes } from "react-router"
import { afterEach, describe, expect, it, vi } from "vitest"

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

function renderAddConnectorScreen(path: string) {
  window.history.replaceState(null, "", path)
  render(
    <NavigationRouter>
      <Routes>
        <Route
          path={ROUTES.INTEGRATION_CONNECTORS_NEW}
          element={<AddConnectorScreen />}
        />
        <Route
          path={ROUTES.INTEGRATION_SYNOLOGY_DRIVE}
          element={<div>Synology Drive page</div>}
        />
      </Routes>
    </NavigationRouter>,
  )
}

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

    expect(await screen.findByText("Synology Drive page")).toBeDefined()
  })

  it("renders nothing for a plugin without connectors", () => {
    renderAddConnectorScreen("/integrations/dropbox/connectors/new")

    expect(screen.queryByText(/New connector/)).toBeNull()
  })
})
