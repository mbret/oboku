import type { Mock } from "vitest"
import { Test, type TestingModule } from "@nestjs/testing"
import { USER_DB_INDEXES } from "./userDbIndexes.js"
import { CouchService } from "./couch.service.js"
import { UserDbIndexesService } from "./user-db-indexes.service.js"

const emailToDbName = (email: string) =>
  `userdb-${Buffer.from(email).toString("hex")}`

describe("UserDbIndexesService", () => {
  let service: UserDbIndexesService
  let createIndex: Mock
  let listDatabases: Mock
  let findUsers: Mock

  beforeEach(async () => {
    createIndex = vi.fn()
    listDatabases = vi.fn()
    findUsers = vi.fn()

    const adminNano = {
      use: vi.fn((dbName: string) =>
        dbName === "_users" ? { find: findUsers } : { createIndex },
      ),
      db: { list: listDatabases },
    }

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UserDbIndexesService,
        {
          provide: CouchService,
          useValue: {
            createAdminNanoInstance: vi.fn().mockResolvedValue(adminNano),
          },
        },
      ],
    }).compile()

    service = module.get(UserDbIndexesService)
  })

  it("creates the indexes on every user database that exists", async () => {
    findUsers.mockResolvedValue({
      docs: [{ name: "a@example.com" }, { name: "b@example.com" }],
    })
    listDatabases.mockResolvedValue([
      emailToDbName("a@example.com"),
      emailToDbName("b@example.com"),
    ])
    createIndex.mockImplementation(async ({ name }) => ({
      result: name === "rx_model" ? "exists" : "created",
      id: `_design/idx-${name}`,
      name,
    }))

    const result = await service.ensureOnAllUserDatabases()

    expect(createIndex).toHaveBeenCalledTimes(USER_DB_INDEXES.length * 2)
    expect(result).toEqual({
      ranOnUsers: 2,
      indexesCreated: (USER_DB_INDEXES.length - 1) * 2,
      indexesExisting: 2,
    })
  })

  it("does not let a failing startup pass crash the application", async () => {
    findUsers.mockRejectedValue(new Error("couch is down"))

    expect(() => service.onApplicationBootstrap()).not.toThrow()
    await new Promise(process.nextTick)
  })
})
