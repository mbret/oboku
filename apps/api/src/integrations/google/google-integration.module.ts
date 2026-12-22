import { Module } from "@nestjs/common"
import { InstanceConfigModule } from "../../admin/instance-config/instance-config.module.js"
import { NotificationsModule } from "../../notifications/notifications.module.js"
import { SourceConnectionsModule } from "../../source-connections/source-connections.module.js"
import { GoogleConnectionController } from "./google-connection.controller.js"
import { GoogleConnectionService } from "./google-connection.service.js"
import { GoogleDriveFilesService } from "./google-drive-files.service.js"

@Module({
  imports: [InstanceConfigModule, NotificationsModule, SourceConnectionsModule],
  controllers: [GoogleConnectionController],
  providers: [GoogleConnectionService, GoogleDriveFilesService],
  exports: [GoogleConnectionService, GoogleDriveFilesService],
})
export class GoogleIntegrationModule {}
