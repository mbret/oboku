import { type INestApplication, ValidationPipe } from "@nestjs/common"
import { Test } from "@nestjs/testing"
import type { NextFunction, Request, Response } from "express"
import request from "supertest"
import type { App } from "supertest/types.js"
import type { AuthUser } from "../auth/auth.guard.js"
import {
  NotificationPostgresService,
  type UserNotificationRow,
} from "../features/postgres/notification-postgres.service.js"
import { UserPostgresService } from "../features/postgres/user-postgres.service.js"
import { NotificationsController } from "./notifications.controller.js"
import type { UserNotificationsPageResponseDto } from "./notifications.dto.js"
import { NotificationsService } from "./notifications.service.js"

const READER: AuthUser = {
  name: "reader@example.com",
  sub: "reader@example.com",
  userId: 1,
  email: "reader@example.com",
  "couchdb.roles": [],
}

const PAGE_SIZE = 50

const createRow = (id: number): UserNotificationRow => ({
  notification_id: id,
  notification_created_at: new Date("2026-12-01T00:00:00.000Z"),
  notification_kind: "sync_finished",
  notification_severity: "success",
  notification_title: "Sync finished",
  notification_body: null,
  notification_data: { datasourceId: "library-sync-1", state: "success" },
  delivery_seen_at: null,
  delivery_archived_at: null,
})

const createRowsNewestFirst = (count: number) =>
  Array.from({ length: count }, (_, index) => createRow(count - index))

describe("NotificationsController", () => {
  let app: INestApplication<App>
  let rows: UserNotificationRow[]

  const listPage = async (cursor?: number) => {
    const response = await request(app.getHttpServer())
      .get("/notifications/inbox")
      .query({ cursor })
      .expect(200)
    const page: UserNotificationsPageResponseDto = response.body

    return {
      ids: page.notifications.map(({ id }) => id),
      nextCursor: page.nextCursor,
    }
  }

  beforeEach(async () => {
    const notificationPostgresService: Pick<
      NotificationPostgresService,
      "getUserNotificationRows"
    > = {
      getUserNotificationRows: async ({ beforeId = Infinity, limit }) =>
        rows
          .filter(({ notification_id }) => notification_id < beforeId)
          .slice(0, limit),
    }
    const module = await Test.createTestingModule({
      controllers: [NotificationsController],
      providers: [
        NotificationsService,
        {
          provide: NotificationPostgresService,
          useValue: notificationPostgresService,
        },
        { provide: UserPostgresService, useValue: {} },
      ],
    }).compile()

    app = module.createNestApplication()
    app.use(function signInReader(
      incoming: Request,
      _response: Response,
      next: NextFunction,
    ) {
      Object.assign(incoming, { user: READER })
      next()
    })
    app.useGlobalPipes(new ValidationPipe())
    await app.init()
  })

  afterEach(async () => {
    await app.close()
  })

  it("lists every notification once, page after page", async () => {
    rows = createRowsNewestFirst(PAGE_SIZE + 2)

    const firstPage = await listPage()
    const lastPage = await listPage(firstPage.nextCursor ?? undefined)

    expect(firstPage.ids).toHaveLength(PAGE_SIZE)
    expect(lastPage.nextCursor).toBeNull()
    expect([...firstPage.ids, ...lastPage.ids]).toEqual(
      rows.map(({ notification_id }) => notification_id),
    )
  })

  it("announces no next page when the notifications fill exactly one page", async () => {
    rows = createRowsNewestFirst(PAGE_SIZE)

    const { ids, nextCursor } = await listPage()

    expect(ids).toHaveLength(PAGE_SIZE)
    expect(nextCursor).toBeNull()
  })

  it("still leads to the older notifications when it skips all those of a page", async () => {
    const oldestId = 1
    rows = createRowsNewestFirst(PAGE_SIZE + 1).map((row) =>
      row.notification_id === oldestId
        ? row
        : { ...row, notification_data: "unreadable" },
    )

    const firstPage = await listPage()
    const lastPage = await listPage(firstPage.nextCursor ?? undefined)

    expect(firstPage.ids).toEqual([])
    expect(lastPage.ids).toEqual([oldestId])
  })
})
