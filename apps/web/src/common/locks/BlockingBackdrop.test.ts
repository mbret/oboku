import { afterEach, describe, expect, it } from "vitest"
import { firstValueFrom, Observable, of, throwError } from "rxjs"
import { lock, lockState, unlock, withLock } from "./utils"

describe("BlockingBackdrop lock state", () => {
  afterEach(() => {
    lockState.update([])
  })

  it("keeps one entry per key, in locking order", () => {
    lock("signup")
    lock("one-drive")
    lock("one-drive")

    expect(lockState.getValue()).toEqual(["signup", "one-drive"])
  })

  it("unlocks only the requested key and ignores an unknown key", () => {
    lock("signup")
    lock("one-drive")

    unlock("one-drive")
    unlock("magic-link-complete")

    expect(lockState.getValue()).toEqual(["signup"])
  })

  it("gives each lock without a key its own entry", () => {
    const releaseFirstLock = lock()
    const releaseSecondLock = lock()

    releaseFirstLock()

    expect(lockState.getValue()).toHaveLength(1)

    releaseSecondLock()

    expect(lockState.getValue()).toEqual([])
  })

  it("locks on subscribe and releases on completion", async () => {
    await expect(
      firstValueFrom(of(1).pipe(withLock("magic-link-complete"))),
    ).resolves.toBe(1)

    expect(lockState.getValue()).toEqual([])
  })

  it("releases the lock when the stream errors", async () => {
    await expect(
      firstValueFrom(
        throwError(() => new Error("boom")).pipe(withLock("signup")),
      ),
    ).rejects.toThrow("boom")

    expect(lockState.getValue()).toEqual([])
  })

  it("releases the lock when the subscription is disposed", () => {
    const subscription = new Observable<number>(() => {
      expect(lockState.getValue()).toEqual(["authentication"])

      return () => undefined
    })
      .pipe(withLock("authentication"))
      .subscribe()

    expect(lockState.getValue()).toEqual(["authentication"])

    subscription.unsubscribe()

    expect(lockState.getValue()).toEqual([])
  })
})
