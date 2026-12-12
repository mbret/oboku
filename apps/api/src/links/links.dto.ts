import { Type } from "class-transformer"
import { IsObject, IsOptional, IsString, ValidateNested } from "class-validator"
import { ConnectorCredentialsDto } from "../integrations/plugins/connector-login.dto.js"

export class DownloadLinkDto {
  @IsString()
  linkId!: string

  /** The connector's password, for a WebDAV or OPDS link. */
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => ConnectorCredentialsDto)
  providerCredentials?: ConnectorCredentialsDto
}
