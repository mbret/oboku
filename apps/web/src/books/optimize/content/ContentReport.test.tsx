import { i18n } from "@lingui/core"
import { I18nProvider } from "@lingui/react"
import { activateLocale } from "../../../i18n/activateLocale"
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest"
import { ContentReport } from "./ContentReport"

const mocks = vi.hoisted(function createMocks() {
  return { useBookOptimize: vi.fn() }
})

vi.mock("../BookOptimizeProvider", function mockBookOptimizeProvider() {
  return { useBookOptimize: mocks.useBookOptimize }
})

describe("ContentReport", function testContentReport() {
  beforeAll(function activateEnglish() {
    return activateLocale("en")
  })

  afterEach(function cleanUpContentReport() {
    cleanup()
    vi.clearAllMocks()
  })

  it("shows the average image aspect ratio", function showAverageImageAspectRatio() {
    mocks.useBookOptimize.mockReturnValue({
      inspection: {
        averageImageResolution: { width: 2143, height: 3056 },
        fileCount: 396,
        fileExtensions: ["JPG"],
        fileSize: 914_700_000,
        imageBytes: 926_200_000,
        imageCount: 396,
      },
    })

    render(
      <I18nProvider i18n={i18n}>
        <ContentReport />
      </I18nProvider>,
    )

    expect(screen.getByText("2143 × 3056 px (0.70:1)")).not.toBeNull()
  })
})
