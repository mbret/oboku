import { Module } from "@nestjs/common"
import { INTEGRATION_MODULES } from "./plugins.js"

@Module({
  imports: INTEGRATION_MODULES,
  exports: INTEGRATION_MODULES,
})
export class IntegrationsModule {}
