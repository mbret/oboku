import { Module } from "@nestjs/common"
import { InstanceConfigModule } from "../../admin/instance-config/instance-config.module.js"
import { SourceConnectionsModule } from "../../source-connections/source-connections.module.js"
import { GoogleConnectionController } from "./google-connection.controller.js"
import { GoogleConnectionService } from "./google-connection.service.js"

@Module({
  imports: [InstanceConfigModule, SourceConnectionsModule],
  controllers: [GoogleConnectionController],
  providers: [GoogleConnectionService],
  exports: [GoogleConnectionService],
})
export class GoogleIntegrationModule {}
