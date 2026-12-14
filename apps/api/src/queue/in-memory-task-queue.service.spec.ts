import { Logger } from "@nestjs/common"
import { Test, TestingModule } from "@nestjs/testing"
import { inspect } from "node:util"
import {
  InMemoryTaskQueueService,
  TaskRejectionError,
} from "./in-memory-task-queue.service.js"
import {
  defer,
  firstValueFrom,
  lastValueFrom,
  NEVER,
  Subject,
  throwError,
  timer,
} from "rxjs"
import { finalize, map } from "rxjs/operators"

function discardLogLine() {}

let service: InMemoryTaskQueueService

beforeEach(async () => {
  const module: TestingModule = await Test.createTestingModule({
    providers: [InMemoryTaskQueueService],
  }).compile()

  service = module.get<InMemoryTaskQueueService>(InMemoryTaskQueueService)
})

it("should be defined", () => {
  expect(service).toBeDefined()
})

describe("max concurrency", () => {
  it("should execute tasks in parallel up to the max concurrency limit", async () => {
    // Create a queue with max concurrency of 2
    const queueName = "test-parallel"
    service.createQueue({
      name: queueName,
      maxConcurrent: 2,
    })

    const executionOrder: string[] = []

    // Create a task that records when it starts and completes
    const createTask = (id: string, duration: number) => {
      return () =>
        defer(() => {
          executionOrder.push(`${id}-start`)

          return timer(duration).pipe(
            map(() => {
              return id
            }),
            finalize(() => {
              executionOrder.push(`${id}-end`)
            }),
          )
        })
    }

    // Enqueue 3 tasks with different durations
    const task1$ = service.enqueue(queueName, createTask("task1", 100))
    const task2$ = service.enqueue(queueName, createTask("task2", 50))
    const task3$ = service.enqueue(queueName, createTask("task3", 75))

    // Wait for all tasks to complete with a timeout

    // Use Promise.all to wait for all tasks to complete
    const [result1, result2, result3] = await Promise.all([
      firstValueFrom(task1$),
      firstValueFrom(task2$),
      firstValueFrom(task3$),
    ])

    // Verify individual results
    expect(result1).toBe("task1")
    expect(result2).toBe("task2")
    expect(result3).toBe("task3")

    // Verify execution order:
    // - task1 and task2 should start immediately (in parallel)
    // - task2 should end first (shortest duration)
    // - task3 should start after task2 ends (since max concurrency is 2)
    // - task1 should end after task3 starts (longest duration)
    // - task3 should end last
    expect(executionOrder).toEqual([
      "task1-start",
      "task2-start",
      "task2-end",
      "task3-start",
      "task1-end",
      "task3-end",
    ])
  })

  it("should execute tasks sequentially when maxConcurrent is 1", async () => {
    // Create a queue with max concurrency of 1
    const queueName = "test-sequential"
    service.createQueue({
      name: queueName,
      maxConcurrent: 1,
    })

    // Track execution order
    const executionOrder: string[] = []

    // Create a task that records its execution
    const createTask = (id: string, duration: number) => {
      return () =>
        defer(() => {
          executionOrder.push(`${id}-start`)
          return timer(duration).pipe(
            map(() => id),
            finalize(() => {
              executionOrder.push(`${id}-end`)
            }),
          )
        })
    }

    // Enqueue 3 tasks
    const task1$ = service.enqueue(queueName, createTask("task1", 50))
    const task2$ = service.enqueue(queueName, createTask("task2", 50))
    const task3$ = service.enqueue(queueName, createTask("task3", 50))

    // Wait for all tasks to complete
    const [result1, result2, result3] = await Promise.all([
      firstValueFrom(task1$),
      firstValueFrom(task2$),
      firstValueFrom(task3$),
    ])

    // Verify results
    expect(result1).toBe("task1")
    expect(result2).toBe("task2")
    expect(result3).toBe("task3")

    // Verify sequential execution
    expect(executionOrder).toEqual([
      "task1-start",
      "task1-end",
      "task2-start",
      "task2-end",
      "task3-start",
      "task3-end",
    ])
  })

  it("should deduplicate tasks with the same ID in the queue", async () => {
    // Create a queue with deduplication enabled and limited concurrency
    const queueName = "test-deduplication"
    service.createQueue({
      name: queueName,
      maxConcurrent: 1, // Only one task at a time to ensure tasks queue up
      deduplicate: true, // Enable deduplication
    })

    // Track which tasks were executed
    const executedTasks: string[] = []

    // Create tasks with different values but same ID
    const createTask = (taskId: string, value: string, duration = 100) => {
      return () =>
        defer(() => {
          executedTasks.push(taskId)
          // Use a timer to simulate async work
          return timer(duration).pipe(map(() => value))
        })
    }

    // Fill the queue with a long-running task to ensure subsequent tasks are queued
    const blockingTask$ = service.enqueue(
      queueName,
      createTask("blocking", "blocking-value", 300),
      { id: "blocking-id" },
    )

    // Enqueue first task with ID "same-id" - this will be queued behind the blocking task
    const task1$ = service.enqueue(
      queueName,
      createTask("task1", "original-value"),
      { id: "same-id" },
    )

    // Enqueue second task with same ID - this should replace the first task in the queue
    const task2$ = service.enqueue(
      queueName,
      createTask("task2", "updated-value"),
      { id: "same-id" },
    )

    // Enqueue third task with different ID - this should be processed normally
    const task3$ = service.enqueue(
      queueName,
      createTask("task3", "different-id-value"),
      { id: "different-id" },
    )

    // Set up error handler for task1 (should be rejected)
    let task1Error: Error | null = null
    let task1ErrorMessage = ""

    task1$.subscribe({
      error: (err: any) => {
        task1Error = new Error(err?.message || "Unknown error")
        task1ErrorMessage = err?.message || ""
      },
    })

    // Wait for all tasks to complete
    const blockingResult = await firstValueFrom(blockingTask$)
    const result2 = await firstValueFrom(task2$)
    const result3 = await firstValueFrom(task3$)

    // Verify task1 was rejected with appropriate error
    expect(task1Error).not.toBeNull()
    expect(task1ErrorMessage).toContain("replaced by a newer task")

    // Verify other tasks completed successfully with correct values
    expect(blockingResult).toBe("blocking-value")
    expect(result2).toBe("updated-value")
    expect(result3).toBe("different-id-value")

    // Verify which tasks were executed
    expect(executedTasks).toContain("blocking")
    expect(executedTasks).toContain("task2")
    expect(executedTasks).toContain("task3")
    expect(executedTasks).not.toContain("task1") // task1 should not be executed

    // Verify queue stats
    const stats = service.getQueueStats(queueName)
    expect(stats?.activeCount).toBe(0)
    expect(stats?.pendingCount).toBe(0)
  }, 10000) // Increase timeout to 10 seconds
})

describe("deduplication", () => {
  describe("Given a queue with a max concurrency of 1", () => {
    describe("and 3 tasks are enqueued with the same ID", () => {
      it("should only process the first and last task, discarding the middle one", async () => {
        const queueName = "test-deduplication"

        service.createQueue({
          name: queueName,
          maxConcurrent: 1,
          deduplicate: true,
        })

        const executionOrder: string[] = []

        const createTask = (id: string, duration: number) => {
          return () => {
            executionOrder.push(`${id}-start`)

            return timer(duration).pipe(
              map(() => {
                executionOrder.push(`${id}-end`)

                return id
              }),
            )
          }
        }

        const task1$ = service.enqueue(queueName, createTask("task1", 100), {
          id: "same-id",
        })
        const task2$ = service.enqueue(queueName, createTask("task2", 100), {
          id: "same-id",
        })
        const task3$ = service.enqueue(queueName, createTask("task3", 100), {
          id: "same-id",
        })

        task1$.subscribe()
        task2$.subscribe({
          error: (err: any) => {
            executionOrder.push("task2-error")
            expect(err).toBeInstanceOf(TaskRejectionError)
          },
        })

        await lastValueFrom(task3$)

        expect(executionOrder).toEqual([
          "task1-start",
          "task2-error",
          "task1-end",
          "task3-start",
          "task3-end",
        ])
      })
    })
  })
})

describe("sequential key", () => {
  const queueName = "test-sequential-key"
  const runUntilTheTestEnds = () => NEVER

  beforeEach(() => {
    service.createQueue({
      name: queueName,
      maxConcurrent: 3,
      deduplicate: true,
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("runs the tasks of one key one after the other when maxConcurrent allows more", () => {
    const first = new Subject<never>()
    const startSecond = vi.fn(runUntilTheTestEnds)

    service.enqueue(
      queueName,
      function startFirst() {
        return first
      },
      { id: "library-sync-a", sequentialKey: "reader" },
    )
    service.enqueue(queueName, startSecond, {
      id: "library-sync-b",
      sequentialKey: "reader",
    })

    expect(startSecond).not.toHaveBeenCalled()

    first.complete()

    expect(startSecond).toHaveBeenCalledOnce()
  })

  it("starts a task of another key while an earlier task waits for its key", () => {
    const startSecond = vi.fn(runUntilTheTestEnds)
    const startOtherReader = vi.fn(runUntilTheTestEnds)

    service.enqueue(queueName, runUntilTheTestEnds, {
      id: "library-sync-a",
      sequentialKey: "reader",
    })
    service.enqueue(queueName, startSecond, {
      id: "library-sync-b",
      sequentialKey: "reader",
    })
    service.enqueue(queueName, startOtherReader, {
      id: "library-sync-c",
      sequentialKey: "other-reader",
    })

    expect(startSecond).not.toHaveBeenCalled()
    expect(startOtherReader).toHaveBeenCalledOnce()
  })

  it("starts the next task of a key when the active one fails", () => {
    vi.spyOn(Logger.prototype, "error").mockImplementation(discardLogLine)
    const first = new Subject<never>()
    const startSecond = vi.fn(runUntilTheTestEnds)

    service.enqueue(
      queueName,
      function startFirst() {
        return first
      },
      { id: "library-sync-a", sequentialKey: "reader" },
    )
    service.enqueue(queueName, startSecond, {
      id: "library-sync-b",
      sequentialKey: "reader",
    })

    expect(startSecond).not.toHaveBeenCalled()

    first.error(new Error("The sync failed"))

    expect(startSecond).toHaveBeenCalledOnce()
  })

  it("keeps the pending tasks of one key when their ids differ", () => {
    const first = new Subject<never>()
    const second = new Subject<never>()
    const startSecond = vi.fn(function startSecond() {
      return second
    })
    const startThird = vi.fn(runUntilTheTestEnds)

    service.enqueue(
      queueName,
      function startFirst() {
        return first
      },
      { id: "library-sync-a", sequentialKey: "reader" },
    )
    service.enqueue(queueName, startSecond, {
      id: "library-sync-b",
      sequentialKey: "reader",
    })
    service.enqueue(queueName, startThird, {
      id: "library-sync-c",
      sequentialKey: "reader",
    })

    first.complete()

    expect(startSecond).toHaveBeenCalledOnce()
    expect(startThird).not.toHaveBeenCalled()

    second.complete()

    expect(startThird).toHaveBeenCalledOnce()
  })

  it("replaces a pending task when a task with the same id is added", () => {
    const first = new Subject<never>()
    const startReplacedTask = vi.fn(runUntilTheTestEnds)
    const startNewerTask = vi.fn(runUntilTheTestEnds)
    const recordRejection = vi.fn<(error: unknown) => void>()

    service.enqueue(
      queueName,
      function startFirst() {
        return first
      },
      { id: "library-sync-a", sequentialKey: "reader" },
    )
    service
      .enqueue(queueName, startReplacedTask, {
        id: "library-sync-b",
        sequentialKey: "reader",
      })
      .subscribe({ error: recordRejection })
    service.enqueue(queueName, startNewerTask, {
      id: "library-sync-b",
      sequentialKey: "reader",
    })

    first.complete()

    expect(recordRejection).toHaveBeenCalledWith(expect.any(TaskRejectionError))
    expect(startReplacedTask).not.toHaveBeenCalled()
    expect(startNewerTask).toHaveBeenCalledOnce()
  })
})

describe("failed tasks", () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("logs the error's message and stack but not its other properties", async () => {
    const loggedErrors = vi
      .spyOn(Logger.prototype, "error")
      .mockImplementation(discardLogLine)
    const requestUrl =
      "https://nas.example/webapi/auth.cgi?passwd=dsm-password-1234"
    const failure = Object.assign(new Error("request failed"), {
      config: { url: requestUrl },
    })
    const failingTask = () => throwError(() => failure)
    const queueName = "test-failure-logs"

    service.createQueue({ name: queueName, maxConcurrent: 1 })

    await expect(
      firstValueFrom(service.enqueue(queueName, failingTask)),
    ).rejects.toBe(failure)

    expect(
      inspect(loggedErrors.mock.calls, { depth: Number.POSITIVE_INFINITY }),
    ).not.toContain(requestUrl)
    expect(loggedErrors).toHaveBeenCalledWith(
      `Task unknown of queue "${queueName}" failed`,
      failure.stack,
    )
  })

  it("logs the stack of each error that caused the failure, and none of their other properties", async () => {
    const loggedErrors = vi
      .spyOn(Logger.prototype, "error")
      .mockImplementation(discardLogLine)
    const requestUrl =
      "https://nas.example/webapi/auth.cgi?passwd=dsm-password-1234"
    const sourceFailure = Object.assign(new Error("Invalid response: 401"), {
      config: { url: requestUrl },
    })
    const failure = new Error("Invalid response: 401", {
      cause: sourceFailure,
    })
    const failingTask = () => throwError(() => failure)
    const queueName = "test-failure-causes"

    service.createQueue({ name: queueName, maxConcurrent: 1 })

    await expect(
      firstValueFrom(service.enqueue(queueName, failingTask)),
    ).rejects.toBe(failure)

    expect(
      inspect(loggedErrors.mock.calls, { depth: Number.POSITIVE_INFINITY }),
    ).not.toContain(requestUrl)
    expect(loggedErrors).toHaveBeenCalledWith(
      `Task unknown of queue "${queueName}" failed`,
      `${failure.stack}\nCaused by: ${sourceFailure.stack}`,
    )
  })

  it("logs the URL of an error's message without its user name and password", async () => {
    const loggedErrors = vi
      .spyOn(Logger.prototype, "error")
      .mockImplementation(discardLogLine)
    const failure = new TypeError(
      "https://reader:dav-password@nas.example/dav is an url with embedded credentials.",
    )
    const failingTask = () => throwError(() => failure)
    const queueName = "test-failure-url-password"

    service.createQueue({ name: queueName, maxConcurrent: 1 })

    await expect(
      firstValueFrom(service.enqueue(queueName, failingTask)),
    ).rejects.toBe(failure)

    const loggedText = inspect(loggedErrors.mock.calls, {
      depth: Number.POSITIVE_INFINITY,
    })

    expect(loggedText).not.toContain("dav-password")
    expect(loggedText).toContain("https://nas.example/dav is an url")
  })
})
