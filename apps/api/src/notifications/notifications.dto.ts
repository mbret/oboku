import { ApiExtraModels, ApiProperty, getSchemaPath } from "@nestjs/swagger"
import type { NotificationSeverity } from "@oboku/shared"
import { IsIn, IsOptional, IsString, MinLength } from "class-validator"
import { AudienceDto } from "../admin/audience.dto.js"

export class SyncFinishedNotificationDataDto {
  datasourceId!: string
  state!: "success" | "error"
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

export type UserNotificationDto =
  | AdminBroadcastNotificationDto
  | SyncFinishedNotificationDto

@ApiExtraModels(AdminBroadcastNotificationDto, SyncFinishedNotificationDto)
export class UserNotificationsPageResponseDto {
  @ApiProperty({
    type: "array",
    items: {
      oneOf: [
        { $ref: getSchemaPath(AdminBroadcastNotificationDto) },
        { $ref: getSchemaPath(SyncFinishedNotificationDto) },
      ],
      discriminator: {
        propertyName: "kind",
        mapping: {
          admin_broadcast: getSchemaPath(AdminBroadcastNotificationDto),
          sync_finished: getSchemaPath(SyncFinishedNotificationDto),
        },
      },
    },
  })
  notifications!: UserNotificationDto[]

  /** The `cursor` that requests the next page, or `null` on the last page. */
  nextCursor!: number | null
}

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
