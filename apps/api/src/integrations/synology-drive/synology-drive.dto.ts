import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger"
import {
  SYNOLOGY_DRIVE_FOLDER_NODE_ID_PATTERN,
  type SynologyDriveBrowseItem,
  type SynologyDriveBrowseNodeId,
} from "@oboku/synology"
import { IsNotEmpty, IsOptional, IsString, Matches } from "class-validator"
import { SynologySessionDto } from "../synology/synology.dto.js"

const SYNOLOGY_DRIVE_BROWSE_ITEM_TYPES = ["file", "folder"] as const

export class ListSynologyDriveFilesDto extends SynologySessionDto {
  /**
   * The folder to list: `root:my-drive`, `root:team-folders` or
   * `folder:<file id>`. Without it, the route lists the roots.
   */
  @ApiPropertyOptional({
    type: String,
    pattern: SYNOLOGY_DRIVE_FOLDER_NODE_ID_PATTERN.source,
  })
  @IsOptional()
  @Matches(SYNOLOGY_DRIVE_FOLDER_NODE_ID_PATTERN)
  nodeId?: SynologyDriveBrowseNodeId
}

export class SynologyDriveFileDto extends SynologySessionDto {
  @IsString()
  @IsNotEmpty()
  fileId!: string
}

export class SynologyDriveBrowseItemDto {
  fileId?: string
  hasChildren!: boolean
  /** `root:<name>`, `folder:<file id>` or `file:<file id>`. */
  @ApiProperty({ type: String })
  id!: SynologyDriveBrowseNodeId
  name!: string
  /** The item's path on the NAS, like `/mydrive/Books/Book.epub`. */
  path?: string
  @ApiProperty({ enum: SYNOLOGY_DRIVE_BROWSE_ITEM_TYPES })
  type!: SynologyDriveBrowseItem["type"]
}

export class SynologyDriveFilesResponseDto {
  items!: SynologyDriveBrowseItemDto[]
}
