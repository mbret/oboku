import { ApiProperty } from "@nestjs/swagger"
import {
  CONNECTABLE_CONNECTOR_TYPES,
  type ConnectionLostNotificationData,
  type NotificationSeverity,
} from "@oboku/shared"
import { IsIn, IsOptional, IsString, MinLength } from "class-validator"
import { AudienceDto } from "../admin/audience.dto.js"

export class SyncFinishedNotificationDataDto {
  datasourceId!: string
  state!: "success" | "error"
}

export class ConnectionLostNotificationDataDto {
  @ApiProperty({ enum: ["google", ...CONNECTABLE_CONNECTOR_TYPES] })
  source!: ConnectionLostNotificationData["source"]

  /** The connector that was disconnected. None for a Google account. */
  connectorId?: string
}

class BaseUserNotificationDto {
  id!: number
  createdAt!: string
  severity!: NotificationSeverity
  title!: string
  body!: string | null
  seenAt!: string | null
  archivedAt!: string | null
}

export class AdminBroadcastNotificationDto extends BaseUserNotificationDto {
  kind!: "admin_broadcast"

  @ApiProperty({ type: "null" })
  data!: null
}

export class SyncFinishedNotificationDto extends BaseUserNotificationDto {
  kind!: "sync_finished"
  data!: SyncFinishedNotificationDataDto
}

export class ConnectionLostNotificationDto extends BaseUserNotificationDto {
  kind!: "connection_lost"
  data!: ConnectionLostNotificationDataDto
}

export type UserNotificationDto =
  | AdminBroadcastNotificationDto
  | SyncFinishedNotificationDto
  | ConnectionLostNotificationDto

export class UnreadNotificationsCountResponseDto {
  count!: number
}

export class CreateAdminNotificationDto extends AudienceDto {
  @IsString()
  @MinLength(1)
  title!: string

  @IsString()
  @IsOptional()
  body?: string

  @IsString()
  @IsIn(["info", "success", "warning", "error"])
  @IsOptional()
  severity?: NotificationSeverity
}

export class AdminNotificationSummaryDto {
  id!: number
  createdAt!: string
  kind!: "admin_broadcast"
  severity!: NotificationSeverity
  title!: string
  body!: string | null

  @ApiProperty({ type: "null" })
  data!: null

  deliveredCount!: number
}
