import { Module } from "@nestjs/common"
import { QuotasModule } from "../quotas/quotas.module.js"
import { ConnectorsController } from "./connectors.controller.js"
import { ConnectorsService } from "./connectors.service.js"

@Module({
  imports: [QuotasModule],
  providers: [ConnectorsService],
  controllers: [ConnectorsController],
})
export class ConnectorsModule {}
