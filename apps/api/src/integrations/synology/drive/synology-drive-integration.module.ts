import { Module } from "@nestjs/common"
import { QuotasModule } from "../../../quotas/quotas.module.js"
import { SynologyDriveController } from "./synology-drive.controller.js"

@Module({
  imports: [QuotasModule],
  controllers: [SynologyDriveController],
})
export class SynologyDriveIntegrationModule {}
