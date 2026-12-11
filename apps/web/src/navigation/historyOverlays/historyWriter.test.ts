import { EMPTY } from "rxjs"
import { describe, expect, it, onTestFinished, vi } from "vitest"
import { closeOverlaysFrom, queueHistoryChange } from "./historyWriter"

function reportErrorsInSpy() {
  const reportError = vi
    .spyOn(window, "reportError")
    .mockImplementation(function keepErrorOutOfTestRun() {})
  onTestFinished(function restoreReportError() {
    vi.restoreAllMocks()
  })

  return reportError
}

describe("queueHistoryChange", () => {
  it("reports a change that fails and runs the next change", () => {
    const reportError = reportErrorsInSpy()
    const nextChange = vi.fn(function writeNothing() {
      return EMPTY
    })
    const failure = new Error("change failed")

    queueHistoryChange(function failingChange() {
      throw failure
    })
    queueHistoryChange(nextChange)

    expect(reportError).toHaveBeenCalledWith(failure)
    expect(nextChange).toHaveBeenCalledTimes(1)
  })
})

describe("closeOverlaysFrom", () => {
  it("reports a close that would leave the app instead of waiting for it", () => {
    const reportError = reportErrorsInSpy()
    const traverseTo = vi.spyOn(navigation, "traverseTo")
    const nextChange = vi.fn(function writeNothing() {
      return EMPTY
    })
    const entryOpenedWithAnOverlay = {
      idx: 0,
      usr: { openOverlays: [{ key: "menu", value: true }] },
    }
    const stateBeforeTest: unknown = window.history.state
    onTestFinished(function restoreHistoryState() {
      window.history.replaceState(stateBeforeTest, "")
    })
    window.history.replaceState(entryOpenedWithAnOverlay, "")

    queueHistoryChange(function closeOverlayOfFirstEntry() {
      return closeOverlaysFrom(0)
    })
    queueHistoryChange(nextChange)

    expect(traverseTo).not.toHaveBeenCalled()
    expect(reportError).toHaveBeenCalledTimes(1)
    expect(nextChange).toHaveBeenCalledTimes(1)
  })
})
