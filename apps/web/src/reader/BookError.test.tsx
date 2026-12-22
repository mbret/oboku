import { i18n } from "@lingui/core"
import { I18nProvider } from "@lingui/react"
import { type BookDocType, createBookDefaults, links } from "@oboku/shared"
import { cleanup, render, screen } from "@testing-library/react"
import { MemoryRouter } from "react-router"
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest"
import {
  StreamerFileDrmError,
  StreamerFileNotSupportedError,
} from "../errors/errors.shared"
import { activateLocale } from "../i18n/activateLocale"

const BOOK: BookDocType = {
  ...createBookDefaults(),
  _id: "book-1",
  _rev: "1-book",
  rx_model: "book",
  rxdbMeta: { lwt: 1 },
  metadata: [{ type: "link", title: "Dune" }],
}

vi.mock("../books/states", async function mockBookStates(importOriginal) {
  return {
    ...(await importOriginal<typeof import("../books/states")>()),
    useBook: function useStoredBook() {
      return { data: BOOK }
    },
  }
})

import { BookError } from "./BookError"

const renderBookError = (manifestError: unknown) =>
  render(
    <I18nProvider i18n={i18n}>
      <MemoryRouter>
        <BookError bookId={BOOK._id} manifestError={manifestError} />
      </MemoryRouter>
    </I18nProvider>,
  )

beforeAll(function activateEnglish() {
  return activateLocale("en")
})

describe("BookError", () => {
  afterEach(() => {
    cleanup()
  })

  it("says that a book with DRM cannot open, and links to the Kindle books guide", () => {
    renderBookError(new StreamerFileDrmError())

    expect(screen.getByText("This book has DRM")).toBeDefined()
    expect(screen.getByText("Dune")).toBeDefined()
    expect(
      screen.getByRole("link", { name: "Learn more" }).getAttribute("href"),
    ).toBe(links.documentationKindleBooks)
  })

  it("says that a book file oboku cannot read is not supported", () => {
    renderBookError(new StreamerFileNotSupportedError())

    expect(screen.getByText(/is not supported yet/)).toBeDefined()
  })

  it("says that the book could not load for any other error", () => {
    renderBookError(new Response(null, { status: 500 }))

    expect(screen.getByText(/unable to load the book/)).toBeDefined()
  })
})
