import type { KoofrConnectorDocType } from "@oboku/shared"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import type { ReactNode } from "react"
import { afterEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(function createLibrarySyncFormMocks() {
  return { connector: vi.fn(), testConnectionProps: vi.fn() }
})

vi.mock("../../../connectors/useConnector", function mockConnector() {
  return {
    useConnector: function useConnector() {
      return { data: mocks.connector() }
    },
  }
})

vi.mock("../../../connectors/TestConnection", function mockTestConnection() {
  return {
    TestConnection: function FakeTestConnection(props: unknown) {
      mocks.testConnectionProps(props)

      return <p>Connection test</p>
    },
  }
})

vi.mock(
  "../../../common/forms/ControlledConnectorSelector",
  function mockConnectorSelector() {
    return {
      ControlledConnectorSelector: function FakeConnectorSelector() {
        return null
      },
    }
  },
)

vi.mock(
  "../../plugins/common/LibrarySyncFormLayout",
  function mockLibrarySyncFormLayout() {
    return {
      LibrarySyncFormLayout: function FakeLibrarySyncFormLayout({
        children,
      }: {
        children: ReactNode
      }) {
        return <form>{children}</form>
      },
    }
  },
)

import { LibrarySyncForm } from "./LibrarySyncForm"

const koofrConnector: KoofrConnectorDocType = {
  id: "koofr",
  type: "koofr",
  username: "reader@example.com",
  passwordAsSecretId: "koofr-secret",
}

describe("LibrarySyncForm (Koofr)", () => {
  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  it("gives the connection test the connector and the directory", async () => {
    mocks.connector.mockReturnValue(koofrConnector)

    render(<LibrarySyncForm onSubmit={vi.fn()} submitLabel="Save" />)

    expect(await screen.findByText("Connection test")).toBeDefined()
    fireEvent.change(screen.getByLabelText("Directory"), {
      target: { value: "Books" },
    })

    expect(mocks.testConnectionProps).toHaveBeenLastCalledWith(
      expect.objectContaining({
        connectorType: "koofr",
        connectionData: {
          url: "",
          username: koofrConnector.username,
          passwordAsSecretId: koofrConnector.passwordAsSecretId,
          directory: "Books",
        },
      }),
    )
  })
})
