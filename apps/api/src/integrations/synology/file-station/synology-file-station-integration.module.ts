import { Module } from "@nestjs/common"
import { QuotasModule } from "../../../quotas/quotas.module.js"
import { SynologyFileStationController } from "./synology-file-station.controller.js"

@Module({
  imports: [QuotasModule],
  controllers: [SynologyFileStationController],
})
export class SynologyFileStationIntegrationModule {}
