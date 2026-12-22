import { Logger } from "@nestjs/common"
import { Test } from "@nestjs/testing"
import {
  NotificationPostgresService,
  type UserNotificationRow,
} from "../features/postgres/notification-postgres.service.js"
import { UserPostgresService } from "../features/postgres/user-postgres.service.js"
import { NotificationsService } from "./notifications.service.js"

const READER_ID = 1
const NOTIFICATION_ID = 10
const CREATED_AT = "2026-12-22T10:00:00.000Z"

const toRow = (
  kind: UserNotificationRow["notification_kind"],
  data: unknown,
): UserNotificationRow => ({
  notification_id: NOTIFICATION_ID,
  notification_created_at: new Date(CREATED_AT),
  notification_kind: kind,
  notification_severity: "warning",
  notification_title: "Title",
  notification_body: null,
  notification_data: data,
  delivery_seen_at: null,
  delivery_archived_at: null,
})

describe("NotificationsService", () => {
  const saveNotification = vi.fn()
  const createDeliveries = vi.fn()
  const getUserNotificationRows = vi.fn()
  let notificationsService: NotificationsService

  beforeEach(async () => {
    vi.resetAllMocks()
    saveNotification.mockResolvedValue({ id: NOTIFICATION_ID })

    const module = await Test.createTestingModule({
      providers: [
        NotificationsService,
        {
          provide: NotificationPostgresService,
          useValue: {
            saveNotification,
            createDeliveries,
            getUserNotificationRows,
          },
        },
        { provide: UserPostgresService, useValue: {} },
      ],
    }).compile()

    notificationsService = module.get(NotificationsService)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("delivers a lost connection to its user only", async () => {
    await notificationsService.sendConnectionLostNotification({
      userId: READER_ID,
      source: "webdav",
      connectorId: "nas-connector",
    })

    expect(saveNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "connection_lost",
        severity: "warning",
        data: { source: "webdav", connectorId: "nas-connector" },
      }),
    )
    expect(createDeliveries.mock.calls).toEqual([
      [{ notificationId: NOTIFICATION_ID, userIds: [READER_ID] }],
    ])
  })

  it("logs a notification that cannot be saved instead of failing", async () => {
    const logError = vi
      .spyOn(Logger.prototype, "error")
      .mockImplementation(() => {})
    saveNotification.mockRejectedValue(new Error("Postgres is unreachable"))

    await expect(
      notificationsService.sendConnectionLostNotification({
        userId: READER_ID,
        source: "google",
      }),
    ).resolves.toBeUndefined()

    expect(logError).toHaveBeenCalledTimes(1)
    expect(createDeliveries).not.toHaveBeenCalled()
  })

  it("delivers a failed sync to its user as an error", async () => {
    await notificationsService.sendSyncFinishedNotification({
      userId: READER_ID,
      dataSourceId: "drive-sync",
      state: "error",
    })

    expect(saveNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "sync_finished",
        severity: "error",
        data: { datasourceId: "drive-sync", state: "error" },
      }),
    )
    expect(createDeliveries.mock.calls).toEqual([
      [{ notificationId: NOTIFICATION_ID, userIds: [READER_ID] }],
    ])
  })

  it.each([
    {
      kind: "connection_lost",
      data: { source: "webdav", connectorId: "nas-connector" },
    },
    { kind: "connection_lost", data: { source: "google" } },
    {
      kind: "sync_finished",
      data: { datasourceId: "drive-sync", state: "success" },
    },
  ] as const)(
    "lists a $kind notification with its data: $data",
    async ({ kind, data }) => {
      getUserNotificationRows.mockResolvedValue([toRow(kind, data)])

      await expect(
        notificationsService.getNotificationsForUser({ userId: READER_ID }),
      ).resolves.toEqual([
        expect.objectContaining({
          id: NOTIFICATION_ID,
          kind,
          createdAt: CREATED_AT,
          data,
        }),
      ])
    },
  )

  it.each([
    { reason: "an unknown source", data: { source: "ftp" } },
    { reason: "no connector", data: { source: "webdav" } },
  ])("leaves out a lost connection with $reason", async ({ data }) => {
    vi.spyOn(Logger.prototype, "warn").mockImplementation(() => {})
    getUserNotificationRows.mockResolvedValue([toRow("connection_lost", data)])

    await expect(
      notificationsService.getNotificationsForUser({ userId: READER_ID }),
    ).resolves.toEqual([])
  })
})
