import { ApiProperty } from "@nestjs/swagger"
import { IsString } from "class-validator"
import { ConnectorLoginDto } from "../plugins/connector-login.dto.js"

export const WEBDAV_DIRECTORY_ITEM_TYPES = ["file", "directory"] as const

export type WebdavDirectoryItemType =
  (typeof WEBDAV_DIRECTORY_ITEM_TYPES)[number]

export class ListWebdavDirectoryDto extends ConnectorLoginDto {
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
