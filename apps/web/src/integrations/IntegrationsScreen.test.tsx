import { i18n } from "@lingui/core"
import { I18nProvider } from "@lingui/react"
import { activateLocale } from "../i18n/activateLocale"
import { cleanup, render, screen } from "@testing-library/react"
import { MemoryRouter } from "react-router"
import { beforeAll, afterEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(function createIntegrationsScreenMocks() {
  return { useConfig: vi.fn() }
})

vi.mock("../config/useConfig", async function mockConfig(importOriginal) {
  return {
    ...(await importOriginal<typeof import("../config/useConfig")>()),
    useConfig: mocks.useConfig,
  }
})

vi.mock("./catalogs/CatalogsSection", function mockCatalogsSection() {
  return { CatalogsSection: () => null }
})

vi.mock("./reading-apps/ReadingAppsSection", function mockReadingAppsSection() {
  return { ReadingAppsSection: () => <section>Reading apps section</section> }
})

import { IntegrationsScreen } from "./IntegrationsScreen"

const EVERY_PROVIDER_CONFIGURED = {
  FEATURE_DROPBOX_ENABLED: true,
  FEATURE_GOOGLE_DRIVE_ENABLED: true,
  FEATURE_ONE_DRIVE_ENABLED: true,
  FEATURE_SERVER_SYNC_ENABLED: true,
  SHOW_DISABLED_PLUGINS: false,
}

const INTEGRATION_HREF_BY_NAME = {
  Dropbox: "/integrations/dropbox",
  "Google Drive": "/integrations/drive",
  Koofr: "/integrations/koofr",
  OneDrive: "/integrations/one-drive",
  "OPDS catalog": "/integrations/opds",
  "Server files": "/integrations/server",
  "Synology Drive": "/integrations/synology-drive",
  "Synology File Station": "/integrations/synology-file-station",
  WebDAV: "/integrations/webdav",
}

function renderIntegrationsScreen(config: Record<string, boolean>) {
  mocks.useConfig.mockReturnValue({ data: config })

  render(
    <I18nProvider i18n={i18n}>
      <MemoryRouter>
        <IntegrationsScreen />
      </MemoryRouter>
    </I18nProvider>,
  )
}

function getIntegrationLink(name: string) {
  return screen.getByRole("link", { name: new RegExp(`^${name}`) })
}

function queryIntegrationLink(name: string) {
  return screen.queryByRole("link", { name: new RegExp(`^${name}`) })
}

beforeAll(function activateEnglish() {
  return activateLocale("en")
})

describe("IntegrationsScreen", () => {
  afterEach(() => {
    cleanup()
  })

  it("links each integration to its page, in the order of their names, without the plugins that belong to none", () => {
    renderIntegrationsScreen(EVERY_PROVIDER_CONFIGURED)

    const linkedPages = screen
      .getAllByRole("link")
      .map((link) => link.getAttribute("href"))

    expect(linkedPages).toEqual(Object.values(INTEGRATION_HREF_BY_NAME))

    for (const [name, href] of Object.entries(INTEGRATION_HREF_BY_NAME)) {
      expect(getIntegrationLink(name).getAttribute("href")).toBe(href)
    }
  })

  it("shows the reading apps section", () => {
    renderIntegrationsScreen(EVERY_PROVIDER_CONFIGURED)

    expect(screen.getByText("Reading apps section")).toBeDefined()
  })

  it.each([
    ["Dropbox", "FEATURE_DROPBOX_ENABLED"],
    ["Google Drive", "FEATURE_GOOGLE_DRIVE_ENABLED"],
    ["OneDrive", "FEATURE_ONE_DRIVE_ENABLED"],
    ["Server files", "FEATURE_SERVER_SYNC_ENABLED"],
  ])("hides %s when the instance turns %s off", (name, featureFlag) => {
    renderIntegrationsScreen({
      ...EVERY_PROVIDER_CONFIGURED,
      [featureFlag]: false,
    })

    expect(queryIntegrationLink(name)).toBeNull()
    expect(getIntegrationLink("WebDAV")).toBeDefined()
  })

  it("shows it disabled when the instance shows non-configured providers", () => {
    renderIntegrationsScreen({
      ...EVERY_PROVIDER_CONFIGURED,
      FEATURE_DROPBOX_ENABLED: false,
      SHOW_DISABLED_PLUGINS: true,
    })

    expect(getIntegrationLink("Dropbox").getAttribute("aria-disabled")).toBe(
      "true",
    )
    expect(getIntegrationLink("WebDAV").getAttribute("aria-disabled")).toBe(
      null,
    )
  })
})
