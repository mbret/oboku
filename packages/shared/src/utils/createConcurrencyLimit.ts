/**
 * Runs each task given to the function it returns, with at most `concurrency`
 * tasks running at the same time. Tasks start in the order they are given.
 *
 * A task must not wait for another task of the same limit: once every running
 * task waits for one, no task can start.
 */
export const createConcurrencyLimit = (concurrency: number) => {
  let runningCount = 0
  const waitingStarts: Array<() => void> = []

  const takeSlot = async () => {
    if (runningCount < concurrency) {
      runningCount += 1

      return
    }

    await new Promise<void>(function waitForFreeSlot(resolve) {
      waitingStarts.push(resolve)
    })
  }

  const releaseSlot = () => {
    const startNextWaitingTask = waitingStarts.shift()

    if (startNextWaitingTask) {
      startNextWaitingTask()
    } else {
      runningCount -= 1
    }
  }

  return async function runWithinLimit<T>(task: () => Promise<T>) {
    await takeSlot()

    try {
      return await task()
    } finally {
      releaseSlot()
    }
  }
}
