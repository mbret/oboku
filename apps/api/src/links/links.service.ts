import { BadRequestException, Injectable } from "@nestjs/common"
import { ObokuErrorCode, ObokuSharedError } from "@oboku/shared"
import type { ConnectorCredentialsDto } from "../integrations/plugins/connector-login.dto.js"
import { CouchService } from "../couch/couch.service.js"
import { findOne } from "../couch/dbHelpers.js"
import { getPlugin } from "../integrations/plugins/plugins.js"
import { throwSourceError } from "../integrations/plugins/toSourceErrorCode.js"
import type { ProxiedFile } from "../quotas/proxied-download-quota.service.js"

@Injectable()
export class LinksService {
  constructor(private readonly couchService: CouchService) {}

  /**
   * Streams the file of a link in the library of the user `email` names,
   * through the `streamProxiedFile` member of its source's plugin.
   *
   * @throws a `BadRequestException` for a link of a source without
   * `streamProxiedFile`, and the ones that `streamProxiedFile` throws.
   * @throws an `ObokuSharedError` with `ERROR_RESOURCE_NOT_FOUND` when the
   * library has no such link.
   * @throws an `ObokuSharedError` with the code `toSourceErrorCode` gives when
   * the user's settings hold no connector for the link, or when the request to
   * the server fails.
   */
  async streamLinkFile({
    email,
    linkId,
    providerCredentials,
  }: {
    email: string
    linkId: string
    providerCredentials: ConnectorCredentialsDto | undefined
  }): Promise<ProxiedFile> {
    const db = await this.couchService.createNanoInstanceForUser({ email })
    const link = await findOne("link", { selector: { _id: linkId } }, { db })

    if (!link) {
      throw new ObokuSharedError(ObokuErrorCode.ERROR_RESOURCE_NOT_FOUND)
    }

    const streamProxiedFile = getPlugin(link.type)?.streamProxiedFile

    if (!streamProxiedFile) throw new BadRequestException()

    return streamProxiedFile({ link, providerCredentials, db }).catch(
      throwSourceError(link.type),
    )
  }
}
