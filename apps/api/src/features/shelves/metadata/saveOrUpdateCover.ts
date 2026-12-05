import { type ShelfDocType, getShelfCoverKey } from "@oboku/shared"
import { Logger } from "@nestjs/common"
import { CoversService } from "../../../covers/covers.service.js"
import { firstValueFrom } from "rxjs"

const logger = new Logger("saveOrUpdateCover")

export const saveOrUpdateCover = async (
  prevShelf: Pick<ShelfDocType, "_id" | "metadata">,
  currentShelf: Pick<ShelfDocType, "_id" | "metadata">,
  coversService: CoversService,
  userNameHex: string,
) => {
  const existingCover = prevShelf.metadata?.find(
    (metadata) => metadata.cover,
  )?.cover
  const cover = currentShelf.metadata?.find((metadata) => metadata.cover)?.cover

  if (!cover) return

  const coverKey = getShelfCoverKey(userNameHex, currentShelf._id)

  if (
    existingCover &&
    cover.uri === existingCover.uri &&
    (await firstValueFrom(coversService.isCoverExist(coverKey)))
  ) {
    logger.log(`Already have cover ${coverKey} for ${cover.uri}`)

    return
  }

  const saved = await coversService.saveCoverFromUrl(coverKey, cover.uri)

  if (saved) {
    logger.log(`Successfully saved cover ${cover.uri} at ${coverKey}`)
  }
}
