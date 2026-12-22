import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
} from "@nestjs/common"
import { ApiQuery } from "@nestjs/swagger"
import { type AuthUser, WithAuthUser } from "../auth/auth.guard.js"
import { NotificationPostgresService } from "../features/postgres/notification-postgres.service.js"
import { OkResponseDto } from "../openapi/ok-response.dto.js"
import {
  UnreadNotificationsCountResponseDto,
  UserNotificationsPageResponseDto,
} from "./notifications.dto.js"
import { NotificationsService } from "./notifications.service.js"

@Controller("notifications")
export class NotificationsController {
  constructor(
    private readonly notificationService: NotificationsService,
    private readonly notificationPostgresService: NotificationPostgresService,
  ) {}

  @Get("inbox")
  @ApiQuery({
    name: "cursor",
    required: false,
    description:
      "The `nextCursor` of the previous page. Without it, the route returns the newest notifications.",
  })
  async list(
    @WithAuthUser() user: AuthUser,
    @Query("cursor", new ParseIntPipe({ optional: true })) cursor?: number,
  ): Promise<UserNotificationsPageResponseDto> {
    return this.notificationService.getNotificationsForUser({
      userId: user.userId,
      cursor,
    })
  }

  @Get("unread-count")
  async unreadCount(
    @WithAuthUser() user: AuthUser,
  ): Promise<UnreadNotificationsCountResponseDto> {
    const count = await this.notificationService.getUnreadCountForUser({
      userId: user.userId,
    })

    return { count }
  }

  @Post("seen")
  async markAllAsSeen(@WithAuthUser() user: AuthUser): Promise<OkResponseDto> {
    await this.notificationPostgresService.markAllNotificationsAsSeen({
      userId: user.userId,
    })

    return { ok: true }
  }

  @Post(":id/seen")
  async markAsSeen(
    @Param("id", ParseIntPipe) id: number,
    @WithAuthUser() user: AuthUser,
  ): Promise<OkResponseDto> {
    await this.notificationPostgresService.markNotificationAsSeen({
      notificationId: id,
      userId: user.userId,
    })

    return { ok: true }
  }

  @Post(":id/archive")
  async archive(
    @Param("id", ParseIntPipe) id: number,
    @WithAuthUser() user: AuthUser,
  ): Promise<OkResponseDto> {
    await this.notificationPostgresService.archiveNotification({
      notificationId: id,
      userId: user.userId,
    })

    return { ok: true }
  }
}
