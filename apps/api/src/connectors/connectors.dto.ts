import { ApiProperty } from "@nestjs/swagger"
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
import { ConnectorCredentialsDto } from "./connector-credentials.dto.js"

export const WEBDAV_DIRECTORY_ITEM_TYPES = ["file", "directory"] as const

export type WebdavDirectoryItemType =
  (typeof WEBDAV_DIRECTORY_ITEM_TYPES)[number]

export class ListWebdavDirectoryDto {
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

  /** Relative to `url`, like `/Books`. */
  @IsString()
  path!: string
}

export class WebdavDirectoryItemDto {
  /** The item's path from the connector's URL. */
  filename!: string
  basename!: string
  @ApiProperty({ enum: WEBDAV_DIRECTORY_ITEM_TYPES })
  type!: WebdavDirectoryItemType
  mime?: string
  etag?: string
}

export class WebdavDirectoryResponseDto {
  items!: WebdavDirectoryItemDto[]
}

export class SignInSynologyDriveDto {
  /** The NAS's http or https URL. */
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

export class SynologyDriveSignInResponseDto {
  /** The id of the session the NAS opened for the API. */
  sid!: string
}

class SynologyDriveSessionRequestDto {
  /** The NAS's http or https URL. */
  @IsString()
  @Matches(/^https?:\/\//i)
  url!: string

  /** The id of a session from `connectors/synology-drive/sign-in`. */
  @IsString()
  @IsNotEmpty()
  sid!: string

  @IsOptional()
  @IsBoolean()
  allowSelfSigned?: boolean
}

export class ListSynologyDriveItemsDto extends SynologyDriveSessionRequestDto {
  /**
   * The node to list: `root:my-drive`, `root:team-folders` or
   * `folder:<file id>`. Without it, the roots.
   */
  @IsOptional()
  @IsString()
  nodeId?: string
}

export class GetSynologyDriveItemDto extends SynologyDriveSessionRequestDto {
  @IsString()
  @IsNotEmpty()
  fileId!: string
}

export const SYNOLOGY_DRIVE_ITEM_TYPES = ["file", "folder"] as const

export type SynologyDriveItemType = (typeof SYNOLOGY_DRIVE_ITEM_TYPES)[number]

export class SynologyDriveItemDto {
  fileId?: string
  hasChildren!: boolean
  /** `root:my-drive`, `root:team-folders`, `folder:<file id>` or `file:<file id>`. */
  id!: string
  name!: string
  path?: string
  @ApiProperty({ enum: SYNOLOGY_DRIVE_ITEM_TYPES })
  type!: SynologyDriveItemType
}

export class SynologyDriveItemsResponseDto {
  items!: SynologyDriveItemDto[]
}
