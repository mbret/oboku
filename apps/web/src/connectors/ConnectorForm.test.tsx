import { i18n } from "@lingui/core"
import { I18nProvider } from "@lingui/react"
import type {
  KoofrConnectorDocType,
  SynologyDriveConnectorDocType,
  WebdavConnectorDocType,
} from "@oboku/shared"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest"
import { userEvent } from "vitest/browser"

const mocks = vi.hoisted(function createConnectorFormMocks() {
  return {
    connector: vi.fn(),
    testConnectionProps: vi.fn(),
    updateConnector: vi.fn(),
  }
})

vi.mock("./useConnector", function mockConnector() {
  return {
    useConnector: function useConnector() {
      return { data: mocks.connector() }
    },
  }
})

vi.mock("./useUpdateConnector", function mockUpdateConnector() {
  return {
    useUpdateConnector: function useUpdateConnector() {
      return { mutateAsync: mocks.updateConnector }
    },
  }
})

vi.mock("./useAddConnector", function mockAddConnector() {
  return {
    useAddConnector: function useAddConnector() {
      return { mutateAsync: vi.fn() }
    },
  }
})

vi.mock("../secrets/useSecrets", function mockSecrets() {
  return {
    useSecrets: function useSecrets() {
      return { data: [{ _id: "koofr-secret", name: "Koofr app password" }] }
    },
  }
})

vi.mock("./TestConnection", function mockTestConnection() {
  return {
    TestConnection: function FakeTestConnection(props: unknown) {
      mocks.testConnectionProps(props)

      return <p>Connection test</p>
    },
  }
})

import { ConnectorForm } from "./ConnectorForm"
import { activateLocale } from "../i18n/activateLocale"

const koofrConnector: WebdavConnectorDocType = {
  id: "koofr",
  type: "webdav",
  url: "https://app.koofr.net/dav/Koofr",
  username: "reader@example.com",
  passwordAsSecretId: "koofr-secret",
  proxyThroughServer: true,
}

const synologyConnector: SynologyDriveConnectorDocType = {
  id: "nas",
  type: "synology-drive",
  url: "https://nas.example.com",
  username: "reader",
  passwordAsSecretId: "koofr-secret",
}

const koofrAccountConnector: KoofrConnectorDocType = {
  id: "koofr-account",
  type: "koofr",
  username: "reader@example.com",
  passwordAsSecretId: "koofr-secret",
}

const renderConnectorForm = (
  props: Pick<
    Parameters<typeof ConnectorForm>[0],
    "connectorType" | "usernameFieldLabel"
  >,
) =>
  render(
    <I18nProvider i18n={i18n}>
      <QueryClientProvider client={new QueryClient()}>
        <ConnectorForm
          {...props}
          connectorId="connector"
          onSubmitSuccess={vi.fn()}
          testConnection={vi.fn()}
          topAlert={null}
        />
      </QueryClientProvider>
    </I18nProvider>,
  )

describe("ConnectorForm", () => {
  beforeAll(function activateEnglish() {
    return activateLocale("en")
  })

  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  it("tests the connection with the proxy setting, and saves the setting once unchecked", async () => {
    mocks.connector.mockReturnValue(koofrConnector)
    mocks.updateConnector.mockResolvedValue(undefined)
    renderConnectorForm({ connectorType: "webdav" })
    const proxyCheckbox = await screen.findByRole("checkbox", {
      name: "Use oboku's server as a proxy",
    })

    await expect.element(proxyCheckbox).toBeChecked()
    expect(screen.getByText("Connection test")).toBeDefined()
    expect(mocks.testConnectionProps).toHaveBeenLastCalledWith(
      expect.objectContaining({
        connectionData: {
          url: koofrConnector.url,
          username: koofrConnector.username,
          passwordAsSecretId: koofrConnector.passwordAsSecretId,
          allowSelfSigned: false,
          proxyThroughServer: true,
        },
      }),
    )

    await userEvent.click(proxyCheckbox)
    await expect
      .poll(() => mocks.testConnectionProps.mock.lastCall?.[0])
      .toMatchObject({ connectionData: { proxyThroughServer: false } })
    await userEvent.click(screen.getByRole("button", { name: "Confirm" }))

    await expect
      .poll(() => mocks.updateConnector.mock.calls)
      .toEqual([[expect.objectContaining({ proxyThroughServer: false })]])
  })

  it("asks for http:// or https://, and saves the address once it has one", async () => {
    mocks.connector.mockReturnValue(synologyConnector)
    mocks.updateConnector.mockResolvedValue(undefined)
    renderConnectorForm({ connectorType: "synology-drive" })
    const urlField = await screen.findByRole("textbox", { name: "URL" })
    const confirmButton = screen.getByRole("button", { name: "Confirm" })

    await userEvent.fill(urlField, "nas.local:5005/dav")

    await expect
      .element(
        screen.getByText(
          "Enter the full address, starting with http:// or https://",
        ),
      )
      .toBeVisible()
    await expect.element(confirmButton).toBeDisabled()

    await userEvent.fill(urlField, "http://nas.local:5005/dav")
    await userEvent.click(confirmButton)

    await expect
      .poll(() => mocks.updateConnector.mock.calls)
      .toEqual([
        [expect.objectContaining({ url: "http://nas.local:5005/dav" })],
      ])
  })

  it("leaves the setting out of the form of a connector type without a proxy", async () => {
    mocks.connector.mockReturnValue(koofrAccountConnector)
    mocks.updateConnector.mockResolvedValue(undefined)
    renderConnectorForm({ connectorType: "koofr" })
    await screen.findByRole("textbox", { name: "Username" })

    expect(
      screen.queryByRole("checkbox", {
        name: "Use oboku's server as a proxy",
      }),
    ).toBeNull()
    await userEvent.click(screen.getByRole("button", { name: "Confirm" }))

    await expect.poll(() => mocks.updateConnector.mock.calls).toHaveLength(1)
    expect(mocks.updateConnector.mock.calls[0]?.[0]).not.toHaveProperty(
      "proxyThroughServer",
    )
  })

  it("saves a connector of a type that stores no URL without asking for one", async () => {
    mocks.connector.mockReturnValue(koofrAccountConnector)
    mocks.updateConnector.mockResolvedValue(undefined)
    renderConnectorForm({ connectorType: "koofr", usernameFieldLabel: "Email" })
    await screen.findByRole("textbox", { name: "Email" })

    expect(screen.queryByRole("textbox", { name: "URL" })).toBeNull()
    expect(
      screen.queryByRole("checkbox", { name: "Allow self-signed certificate" }),
    ).toBeNull()
    await userEvent.click(screen.getByRole("button", { name: "Confirm" }))

    await expect.poll(() => mocks.updateConnector.mock.calls).toHaveLength(1)
    const savedConnector = mocks.updateConnector.mock.calls[0]?.[0]
    expect(savedConnector).toMatchObject({
      username: "reader@example.com",
      passwordAsSecretId: "koofr-secret",
    })
    expect(savedConnector).not.toHaveProperty("url")
    expect(savedConnector).not.toHaveProperty("allowSelfSigned")
  })
})
