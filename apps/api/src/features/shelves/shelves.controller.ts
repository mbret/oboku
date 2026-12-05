import { Body, Controller, Logger, OnModuleInit, Post } from "@nestjs/common"
import { OnEvent } from "@nestjs/event-emitter"
import { ShelfMetadataRefreshEvent, Events } from "../../events.js"
import { ShelfMetadataService } from "./ShelfMetadataService.js"
import { InMemoryTaskQueueService } from "../../queue/in-memory-task-queue.service.js"
import { AppConfigService } from "../../config/AppConfigService.js"
import { WithAuthUser, type AuthUser } from "../../auth/auth.guard.js"
import { EmptyResponseDto } from "../../openapi/empty-response.dto.js"
import { RefreshShelfMetadataDto } from "./shelves.dto.js"

@Controller("collections")
export class ShelvesController implements OnModuleInit {
  private logger = new Logger(ShelvesController.name)
  private QUEUE_NAME = "shelves.metadata.refresh"

  constructor(
    private shelfMetadataService: ShelfMetadataService,
    private readonly taskQueueService: InMemoryTaskQueueService,
    private readonly appConfig: AppConfigService,
  ) {}

  onModuleInit() {
    this.taskQueueService.createQueue({
      name: this.QUEUE_NAME,
      maxConcurrent:
        this.appConfig.QUEUE_SHELVES_METADATA_REFRESH_MAX_CONCURRENT,
      deduplicate: true,
    })
  }

  @Post("metadata/refresh")
  async refreshMetadata(
    @Body()
    {
      collectionId: shelfId,
      providerCredentials,
      soft,
    }: RefreshShelfMetadataDto,
    @WithAuthUser() user: AuthUser,
  ): Promise<EmptyResponseDto> {
    this.logger.log(`metadataRefresh ${shelfId}`)

    this.queueMetadataRefresh({
      shelfId,
      providerCredentials,
      soft,
      email: user.email,
    })

    return {}
  }

  @OnEvent(Events.SHELF_METADATA_REFRESH)
  async handleMetadataRefresh(event: ShelfMetadataRefreshEvent) {
    this.logger.log(`handleMetadataRefresh ${event.data.shelfId}`)

    return this.queueMetadataRefresh(event.data)
  }

  private queueMetadataRefresh(
    refresh: Parameters<ShelfMetadataService["refreshMetadata"]>[0],
  ) {
    const refreshMetadata = () =>
      this.shelfMetadataService.refreshMetadata(refresh)

    return this.taskQueueService.enqueue(this.QUEUE_NAME, refreshMetadata, {
      id: refresh.shelfId,
      sequentialKey: refresh.shelfId,
    })
  }
}
