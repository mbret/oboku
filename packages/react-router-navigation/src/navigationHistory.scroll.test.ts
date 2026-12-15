import { expect, it } from "vitest"
import {
  navigationNavigator,
  pushShownAddress,
  queueHistoryChange,
} from "./navigationHistory"

// After a traversal, Chromium restores the scroll position of the shown entry
// once the page is tall enough, even after a later push. This test needs a
// page with no traversal before it, so it has a file of its own.

function waitForQueuedChanges() {
  const { promise, resolve } = Promise.withResolvers<void>()

  queueHistoryChange(function resolveOnceChangesBeforeAreDone() {
    resolve()
  })

  return promise
}

it("keeps the scroll position and the focus on a push to the same address", async () => {
  navigationNavigator.push("/scroll")
  await waitForQueuedChanges()
  const tallBlock = document.createElement("div")
  tallBlock.style.height = "5000px"
  const button = document.createElement("button")
  document.body.append(tallBlock, button)
  button.focus({ preventScroll: true })
  window.scrollTo(0, 800)

  pushShownAddress(() => ({ overlay: true }))
  await waitForQueuedChanges()
  await new Promise(requestAnimationFrame)

  expect(window.scrollY).toBe(800)
  expect(document.activeElement).toBe(button)

  tallBlock.remove()
  button.remove()
  window.scrollTo(0, 0)
})
