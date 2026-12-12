import { Module } from "@nestjs/common"
import { SynologyDriveIntegrationModule } from "../synology-drive/synology-drive-integration.module.js"
import { WebdavIntegrationModule } from "../webdav/webdav-integration.module.js"

@Module({
  imports: [WebdavIntegrationModule, SynologyDriveIntegrationModule],
})
export class IntegrationsModule {}
