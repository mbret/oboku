import { Module } from "@nestjs/common"
import { AtRestCipher } from "../crypto/at-rest-cipher.js"
import { PostgresModule } from "../features/postgres/postgres.module.js"
import { SourceConnectionsService } from "./source-connections.service.js"

@Module({
  imports: [PostgresModule],
  providers: [SourceConnectionsService, AtRestCipher],
  exports: [SourceConnectionsService],
})
export class SourceConnectionsModule {}
