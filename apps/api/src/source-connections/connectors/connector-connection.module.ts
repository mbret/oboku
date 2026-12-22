import { Module } from "@nestjs/common"
import { CouchModule } from "../../couch/couch.module.js"
import { NotificationsModule } from "../../notifications/notifications.module.js"
import { SourceConnectionsModule } from "../source-connections.module.js"
import { ConnectorConnectionController } from "./connector-connection.controller.js"
import { ConnectorConnectionService } from "./connector-connection.service.js"

@Module({
  imports: [CouchModule, NotificationsModule, SourceConnectionsModule],
  controllers: [ConnectorConnectionController],
  providers: [ConnectorConnectionService],
  exports: [ConnectorConnectionService],
})
export class ConnectorConnectionModule {}
