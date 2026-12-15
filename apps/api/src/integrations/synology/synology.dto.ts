import {
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
} from "class-validator"

export class SynologySignInResponseDto {
  /** The id of the session that the API opened on the NAS. */
  sid!: string
}

/** A session that the sign-in route of a Synology source opened. */
export class SynologySessionDto {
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
