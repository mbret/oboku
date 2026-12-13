import { Module } from "@nestjs/common"
import { WebdavController } from "./webdav.controller.js"

@Module({
  controllers: [WebdavController],
})
export class WebdavIntegrationModule {}
