import { Type } from "class-transformer"
import {
  IsBoolean,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  ValidateNested,
} from "class-validator"

export class ConnectorCredentialsDto {
  @IsString()
  @IsNotEmpty()
  password!: string
}

/** A server login, from a saved connector or from the connector form. */
export class ConnectorLoginDto {
  /** An http or https URL. */
  @IsString()
  @Matches(/^https?:\/\//i)
  url!: string

  @IsString()
  username!: string

  @IsObject()
  @ValidateNested()
  @Type(() => ConnectorCredentialsDto)
  providerCredentials!: ConnectorCredentialsDto

  @IsOptional()
  @IsBoolean()
  allowSelfSigned?: boolean
}
