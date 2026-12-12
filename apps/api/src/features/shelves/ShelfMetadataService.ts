import { Injectable, Logger } from "@nestjs/common"
import { findOne } from "../../couch/findOne.js"
import { from, tap } from "rxjs"
import { mergeMap, of, switchMap } from "rxjs"
import { markShelfAsError, markShelfAsIdle } from "./metadata/shelves.js"
import { onBeforeError, switchMapCombineOuter } from "./observableOperators.js"
import { processRefreshMetadata } from "./metadata/processRefreshMetadata.js"
import { CouchService, emailToNameHex } from "../../couch/couch.service.js"
import { AppConfigService } from "../../config/AppConfigService.js"
import { CoversService } from "../../covers/covers.service.js"
import { SourceApiCredentials } from "@oboku/shared"
import { SourceType } from "@oboku/shared"
import { PluginsService } from "../../integrations/plugins/plugins.service.js"

@Injectable()
export class ShelfMetadataService {
  private readonly logger = new Logger(ShelfMetadataService.name)

  constructor(
    private appConfigService: AppConfigService,
    private couchService: CouchService,
    private coversService: CoversService,
    private pluginsService: PluginsService,
  ) {}

  refreshMetadata({
    shelfId,
    providerCredentials,
    soft = true,
    email,
  }: {
    shelfId: string
    providerCredentials: SourceApiCredentials<SourceType>
    soft?: boolean
    email: string
  }) {
    this.logger.log(`invoke for ${shelfId}`)

    const db$ = from(
      this.couchService.createNanoInstanceForUser({
        email,
      }),
    )

    return of({
      shelfId,
      providerCredentials,
      soft,
    }).pipe(
      switchMapCombineOuter(() => db$),
      switchMap(([params, db]) =>
        from(
          findOne(
            "obokucollection",
            {
              selector: { _id: shelfId },
            },
            { throwOnNotFound: true, db },
          ),
        ).pipe(
          mergeMap((shelf) => {
            return from(
              processRefreshMetadata(
                shelf,
                {
                  db,
                  ...params,
                  comicVineApiKey: this.appConfigService.COMICVINE_API_KEY,
                  userNameHex: emailToNameHex(email),
                },
                this.coversService,
                this.pluginsService,
              ),
            )
          }),
          mergeMap(() => markShelfAsIdle({ db, shelfId })),
          onBeforeError(() => markShelfAsError({ db, shelfId })),
        ),
      ),
      tap(() => {
        console.info(`lambda executed with success for ${shelfId}`)
      }),
    )
  }
}
