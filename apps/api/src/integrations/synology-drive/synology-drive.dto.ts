import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger"
import type {
  SynologyDriveBrowseItem,
  SynologyDriveBrowseNodeId,
} from "@oboku/synology"
import {
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
} from "class-validator"

const SYNOLOGY_DRIVE_FOLDER_NODE_ID_PATTERN =
  /^(root:(my-drive|team-folders)|folder:\S+)$/

const SYNOLOGY_DRIVE_BROWSE_ITEM_TYPES = ["file", "folder"] as const

export class SynologyDriveSignInResponseDto {
  /** The id of the session that the API opened on the NAS. */
  sid!: string
}

/** A session that `POST connectors/synology-drive/sign-in` opened. */
export class SynologyDriveSessionDto {
  /** The http or https URL of the NAS that the session signed in to. */
  @IsString()
  @Matches(/^https?:\/\//i)
  url!: string

  @IsString()
  @IsNotEmpty()
  sid!: string

  @IsOptional()
  @IsBoolean()
  allowSelfSigned?: boolean
}

export class ListSynologyDriveDirectoryDto extends SynologyDriveSessionDto {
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

export class SynologyDriveFileDto extends SynologyDriveSessionDto {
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

export class SynologyDriveDirectoryResponseDto {
  items!: SynologyDriveBrowseItemDto[]
}
