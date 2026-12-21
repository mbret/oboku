import { i18n } from "@lingui/core"
import { I18nProvider } from "@lingui/react"
import { cleanup, render, screen } from "@testing-library/react"
import { MemoryRouter, Route, Routes } from "react-router"
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest"

vi.mock("./google/GoogleIntegrationScreen", () => ({
  GoogleIntegrationScreen: function FakeGoogleIntegrationScreen() {
    return <p>Google Drive screen</p>
  },
}))

vi.mock("../connectors/ConnectorIntegrationScreen", () => ({
  ConnectorIntegrationScreen: function FakeConnectorIntegrationScreen({
    title,
  }: {
    title: string
  }) {
    return <p>{title} connectors screen</p>
  },
}))

import { ROUTES } from "../navigation/routes"
import { plugins } from "./plugins/configure"
import { toSourceUrlSegment } from "./plugins/sourceUrlSegment"
import { SourceIntegrationScreen } from "./SourceIntegrationScreen"
import { activateLocale } from "../i18n/activateLocale"

function renderAt(path: string) {
  render(
    <I18nProvider i18n={i18n}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route
            path={ROUTES.INTEGRATIONS}
            element={<p>Integrations list</p>}
          />
          <Route
            path={ROUTES.INTEGRATION}
            element={<SourceIntegrationScreen />}
          />
        </Routes>
      </MemoryRouter>
    </I18nProvider>,
  )
}

describe("SourceIntegrationScreen", () => {
  beforeAll(function activateEnglish() {
    return activateLocale("en")
  })

  afterEach(() => {
    cleanup()
  })

  it.each([
    ["/integrations/drive", "Google Drive screen"],
    ["/integrations/koofr", "Koofr connectors screen"],
    ["/integrations/opds", "OPDS catalogs connectors screen"],
  ])("shows at %s the screen its source declares", (path, screenText) => {
    renderAt(path)

    expect(screen.getByText(screenText)).toBeDefined()
  })

  it.each([
    ["a source written in upper case", "/integrations/DRIVE"],
    ["a source with no integration screen", "/integrations/uri"],
    ["an unknown source", "/integrations/unknown"],
  ])("goes back to the integrations list for %s", (_, path) => {
    renderAt(path)

    expect(screen.getByText("Integrations list")).toBeDefined()
  })

  it("gives no source the URL of another integration page", () => {
    const staticIntegrationSegments = Object.values(ROUTES).flatMap(
      function toStaticIntegrationSegment(pattern) {
        const [, root, segment] = pattern.split("/")
        const isStaticIntegrationSegment =
          root === "integrations" && !!segment && !segment.startsWith(":")

        return isStaticIntegrationSegment ? [segment] : []
      },
    )
    const sourceSegments = plugins.map((plugin) =>
      toSourceUrlSegment(plugin.type),
    )

    expect(staticIntegrationSegments).toContain("opds-servers")
    expect(
      sourceSegments.filter((segment) =>
        staticIntegrationSegments.includes(segment),
      ),
    ).toEqual([])
  })
})
