import { z } from "zod"
import { CONNECTABLE_CONNECTOR_TYPES } from "../connectorConnections"

export type NotificationSeverity = "info" | "success" | "warning" | "error"

export const syncFinishedNotificationDataSchema = z.object({
  datasourceId: z.string(),
  state: z.enum(["success", "error"]),
})

export type SyncFinishedNotificationData = z.infer<
  typeof syncFinishedNotificationDataSchema
>

export const connectionLostNotificationDataSchema = z.union([
  z.object({ source: z.literal("google") }),
  z.object({
    source: z.enum(CONNECTABLE_CONNECTOR_TYPES),
    connectorId: z.string(),
  }),
])

export type ConnectionLostNotificationData = z.infer<
  typeof connectionLostNotificationDataSchema
>

export type NotificationKind =
  | "admin_broadcast"
  | "sync_finished"
  | "connection_lost"
