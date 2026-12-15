import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger"
import type { SynologyFileStationBrowseItem } from "@oboku/synology"
import { IsOptional, IsString, Matches } from "class-validator"
import { SynologySessionDto } from "../synology/synology.dto.js"

const SYNOLOGY_FILE_STATION_PATH_PATTERN = /^\/.+/

const SYNOLOGY_FILE_STATION_BROWSE_ITEM_TYPES = ["file", "folder"] as const

export class ListSynologyFileStationFilesDto extends SynologySessionDto {
  /**
   * The path of the folder to list, from its shared folder, like `/books`.
   * Without it, the route lists the shared folders.
   */
  @ApiPropertyOptional({
    type: String,
    pattern: SYNOLOGY_FILE_STATION_PATH_PATTERN.source,
  })
  @IsOptional()
  @IsString()
  @Matches(SYNOLOGY_FILE_STATION_PATH_PATTERN)
  folderPath?: string
}

export class SynologyFileStationFileDto extends SynologySessionDto {
  /** The path of the item, from its shared folder, like `/books/Dune.epub`. */
  @ApiProperty({
    type: String,
    pattern: SYNOLOGY_FILE_STATION_PATH_PATTERN.source,
  })
  @IsString()
  @Matches(SYNOLOGY_FILE_STATION_PATH_PATTERN)
  path!: string
}

export class SynologyFileStationBrowseItemDto {
  hasChildren!: boolean
  name!: string
  /** The path of the item, from its shared folder, like `/books/Dune.epub`. */
  path!: string
  @ApiProperty({ enum: SYNOLOGY_FILE_STATION_BROWSE_ITEM_TYPES })
  type!: SynologyFileStationBrowseItem["type"]
}

export class SynologyFileStationFilesResponseDto {
  items!: SynologyFileStationBrowseItemDto[]
}
