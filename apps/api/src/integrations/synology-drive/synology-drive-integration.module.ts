import { Module } from "@nestjs/common"
import { SynologyDriveController } from "./synology-drive.controller.js"

@Module({
  controllers: [SynologyDriveController],
})
export class SynologyDriveIntegrationModule {}
