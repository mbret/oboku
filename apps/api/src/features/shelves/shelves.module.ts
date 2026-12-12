import { Module } from "@nestjs/common"
import { CouchModule } from "../../couch/couch.module.js"
import { CoversModule } from "../../covers/covers.module.js"
import { PluginsModule } from "../../integrations/plugins/plugins.module.js"
import { ShelfMetadataService } from "./ShelfMetadataService.js"
import { ShelvesController } from "./shelves.controller.js"

@Module({
  imports: [CouchModule, CoversModule, PluginsModule],
  providers: [ShelfMetadataService],
  controllers: [ShelvesController],
})
export class ShelvesModule {}
