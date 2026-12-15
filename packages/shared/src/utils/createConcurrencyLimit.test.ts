import { describe, expect, it, vi } from "vitest"
import { createConcurrencyLimit } from "./createConcurrencyLimit"

const wait = (delay: number) =>
  new Promise(function resolveAfterDelay(resolve) {
    setTimeout(resolve, delay)
  })

describe("createConcurrencyLimit", () => {
  it("runs at most `concurrency` tasks at the same time", async () => {
    const runWithinLimit = createConcurrencyLimit(2)
    const runningCounts = vi.fn<(count: number) => void>()
    let running = 0

    await Promise.all(
      [1, 2, 3, 4, 5].map(() =>
        runWithinLimit(async function countRunningTasks() {
          running += 1
          runningCounts(running)
          await wait(5)
          running -= 1
        }),
      ),
    )

    expect(runningCounts).toHaveBeenCalledTimes(5)
    expect(Math.max(...runningCounts.mock.calls.map(([count]) => count))).toBe(
      2,
    )
  })

  it("starts the waiting tasks in the order they were given", async () => {
    const runWithinLimit = createConcurrencyLimit(1)
    const startTask = vi.fn<(name: string) => void>()

    await Promise.all(
      ["first", "second", "third"].map((name) =>
        runWithinLimit(async function recordStart() {
          startTask(name)
          await wait(1)
        }),
      ),
    )

    expect(startTask.mock.calls).toEqual([["first"], ["second"], ["third"]])
  })

  it("gives the result of each task", async () => {
    const runWithinLimit = createConcurrencyLimit(1)

    await expect(runWithinLimit(async () => "done")).resolves.toBe("done")
  })

  it("frees the slot of a task that fails", async () => {
    const runWithinLimit = createConcurrencyLimit(1)

    await expect(
      runWithinLimit(async () => {
        throw new Error("NAS unreachable")
      }),
    ).rejects.toThrow("NAS unreachable")
    await expect(runWithinLimit(async () => "next")).resolves.toBe("next")
  })
})
