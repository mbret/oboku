import type { SettingsConnectorType, SourceType } from "@oboku/shared"
import { plugins } from "./plugins.js"
import {
  listErrorCodes,
  throwWithErrorCode,
  toSignInErrorCodes,
} from "./sourceErrorCodes.js"
import type { SourcePlugin } from "./types.js"

/**
 * The codes that `throwSourceError` gives the failure of a request to a
 * source of one of `sourceTypes`. A code that a plugin throws itself, such as
 * `findConnector`'s, is not in the list.
 */
export const listSourceErrorCodes = (...sourceTypes: SourceType[]) =>
  listErrorCodes(
    ...sourceTypes.map((sourceType) => plugins[sourceType].errorCodes),
  )

export const ANY_SOURCE_ERROR_CODES = listErrorCodes(
  ...Object.values(plugins).map((plugin) => plugin.errorCodes),
)

/** The codes that `throwSignInError` gives the failure of a sign-in to a connector of one of `connectorTypes`. */
export const listSignInErrorCodes = (
  ...connectorTypes: SettingsConnectorType[]
) =>
  listErrorCodes(
    ...connectorTypes.map((connectorType) =>
      toSignInErrorCodes(plugins[connectorType].errorCodes),
    ),
  )

/**
 * Throws an `ObokuSharedError` that says why a request to a source of type
 * `sourceType` failed. An error the source did not cause stays as it is.
 */
export const throwSourceError = (sourceType: SourceType) =>
  throwWithErrorCode(plugins[sourceType].errorCodes)

/** `throwSourceError`, for a sign-in to a connector of type `connectorType`. */
export const throwSignInError = (connectorType: SettingsConnectorType) =>
  throwWithErrorCode(toSignInErrorCodes(plugins[connectorType].errorCodes))

const toSourceRequest = <TArgs extends unknown[], TAnswer>(
  sourceType: SourceType,
  request: (...args: TArgs) => Promise<TAnswer>,
) =>
  async function requestSourceWithErrorCode(...args: TArgs) {
    try {
      return await request(...args)
    } catch (error) {
      return throwSourceError(sourceType)(error)
    }
  }

/**
 * `plugin`, with each member that requests the source rejecting with an
 * `ObokuSharedError` that says why the source failed. An error the source did
 * not cause stays as it is. `toLinkIdentity` and `toShelfIdentity` request
 * nothing from the source, so they stay as they are. Every member of
 * `SourcePlugin` is listed, so a new required member does not compile until
 * it is listed.
 */
export const withSourceErrorCodes = <T extends SourceType>(
  sourceType: T,
  plugin: SourcePlugin<T>,
): SourcePlugin<T> => ({
  type: plugin.type,
  errorCodes: plugin.errorCodes,
  integrationModule: plugin.integrationModule,
  toLinkIdentity: plugin.toLinkIdentity,
  toShelfIdentity: plugin.toShelfIdentity,
  getFolderMetadata: toSourceRequest(sourceType, plugin.getFolderMetadata),
  getFileMetadata: toSourceRequest(sourceType, plugin.getFileMetadata),
  download: toSourceRequest(sourceType, plugin.download),
  sync: toSourceRequest(sourceType, plugin.sync),
  findMovedLinks: toSourceRequest(sourceType, plugin.findMovedLinks),
  streamProxiedFile:
    plugin.streamProxiedFile &&
    toSourceRequest(sourceType, plugin.streamProxiedFile),
})
