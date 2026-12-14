import { Inject, Injectable, Logger, OnModuleDestroy } from "@nestjs/common"
import fs from "node:fs"
import path from "node:path"
import bcrypt from "bcrypt"
import Joi from "joi"
import { BehaviorSubject } from "rxjs"
import { AppConfigService } from "../../config/AppConfigService.js"
import { parseAllowedHost } from "../../http/allowedHosts.js"
import {
  PublicServerSource,
  ServerSourcesService,
} from "./server-sources.service.js"
import { toStackWithCauses } from "../../http/stackWithCauses.js"

export type ServerSourceConfig = {
  id: string
  name: string
  path: string
  enabled: boolean
}

/**
 * How each user's monthly proxied download quota is set. One `type` per
 * rule: later rules, such as a fixed amount, join this union.
 */
export type ProxiedDownloadUserQuotaRule = {
  type: "percentage"
  percent: number
}

export type WebDavCredentials = {
  username: string
  password: string
}

export type ServerSyncConfig = {
  enabled: boolean
  credentials: WebDavCredentials | null
  sources: ServerSourceConfig[]
}

export type InstanceConfig = {
  version: 2
  serverSync: ServerSyncConfig
  googleClientId?: string
  googleApiKey?: string
  /** Never leaves the API: the admin routes only say whether it is set. */
  googleClientSecret?: string
  microsoftApplicationClientId?: string
  microsoftApplicationAuthority?: string
  showDisabledPlugins: boolean
  fileDownloadMaxSizeBytes: number
  allowPrivateNetworkRequests: boolean
  privateNetworkAllowedHosts: string[]
  opdsServersMaxPerUser: number
  proxiedDownloadBytesMaxPerMonth: number
  proxiedDownloadUserQuota: ProxiedDownloadUserQuotaRule
}

export const DEFAULT_FILE_DOWNLOAD_MAX_SIZE_BYTES = 500 * 1024 * 1024
const DEFAULT_OPDS_SERVERS_MAX_PER_USER = 10
const BYTES_PER_GIGABYTE = 1000 ** 3
const DEFAULT_PROXIED_DOWNLOAD_BYTES_MAX_PER_MONTH = 500 * BYTES_PER_GIGABYTE
const DEFAULT_PROXIED_DOWNLOAD_USER_QUOTA: ProxiedDownloadUserQuotaRule = {
  type: "percentage",
  percent: 5,
}

const CONFIG_FILE_RELOAD_DEBOUNCE_MS = 100

/** Readable by the API's user alone, since the file holds secrets. */
const CONFIG_FILE_MODE = 0o600

const INSTANCE_CONFIG_VERSION = 2

/** A missing file starts from version 1, so it goes through every migration. */
const MISSING_CONFIG_FILE_CONTENT = { version: 1 }

type EnvironmentGoogleSettings = {
  clientId: string | undefined
  apiKey: string | undefined
}

const isVersion1Config = (
  value: unknown,
): value is { version: 1 } & Record<string, unknown> =>
  typeof value === "object" &&
  value !== null &&
  "version" in value &&
  value.version === 1

/** Version 2 takes Google's settings over from the environment variables. */
const migrateToVersion2 = (
  config: { version: 1 } & Record<string, unknown>,
  environment: EnvironmentGoogleSettings,
) => ({
  ...config,
  version: INSTANCE_CONFIG_VERSION,
  googleClientId: environment.clientId,
  googleApiKey: environment.apiKey,
})

const serverSourceConfigSchema = Joi.object<ServerSourceConfig>({
  id: Joi.string().trim().min(1).required(),
  name: Joi.string().trim().min(1).required(),
  path: Joi.string().trim().min(1).required(),
  enabled: Joi.boolean().required(),
})

const webDavCredentialsSchema = Joi.object<WebDavCredentials>({
  username: Joi.string().trim().min(1).required(),
  password: Joi.string().min(8).required(),
})

const serverSyncConfigSchema = Joi.object<ServerSyncConfig>({
  enabled: Joi.boolean().required(),
  credentials: webDavCredentialsSchema.allow(null).default(null),
  sources: Joi.array().items(serverSourceConfigSchema).required(),
})

const instanceConfigSchema = Joi.object<InstanceConfig>({
  version: Joi.number().valid(INSTANCE_CONFIG_VERSION).required(),
  serverSync: serverSyncConfigSchema.default({
    enabled: false,
    credentials: null,
    sources: [],
  }),
  googleClientId: Joi.string().trim().empty("").optional(),
  googleApiKey: Joi.string().trim().empty("").optional(),
  googleClientSecret: Joi.string().trim().empty("").optional(),
  microsoftApplicationClientId: Joi.string().trim().empty("").optional(),
  microsoftApplicationAuthority: Joi.string().trim().uri().allow("").optional(),
  showDisabledPlugins: Joi.boolean().default(true),
  fileDownloadMaxSizeBytes: Joi.number()
    .integer()
    .min(1)
    .default(DEFAULT_FILE_DOWNLOAD_MAX_SIZE_BYTES),
  allowPrivateNetworkRequests: Joi.boolean().default(false),
  privateNetworkAllowedHosts: Joi.array()
    .items(
      Joi.string().custom(function validateAllowedHost(value: string, helpers) {
        return parseAllowedHost(value) ? value : helpers.error("any.invalid")
      }),
    )
    .default([]),
  opdsServersMaxPerUser: Joi.number()
    .integer()
    .min(1)
    .default(DEFAULT_OPDS_SERVERS_MAX_PER_USER),
  proxiedDownloadBytesMaxPerMonth: Joi.number()
    .integer()
    .min(1)
    .default(DEFAULT_PROXIED_DOWNLOAD_BYTES_MAX_PER_MONTH),
  proxiedDownloadUserQuota: Joi.object<ProxiedDownloadUserQuotaRule>({
    type: Joi.string().valid("percentage").required(),
    percent: Joi.number().integer().min(1).max(100).required(),
  }).default(DEFAULT_PROXIED_DOWNLOAD_USER_QUOTA),
})

const parseInstanceConfig = (value: unknown): InstanceConfig => {
  const validation = instanceConfigSchema.validate(value, {
    abortEarly: false,
  })

  if (validation.error) {
    throw new Error(validation.error.message)
  }

  return validation.value
}

@Injectable()
export class InstanceConfigService implements OnModuleDestroy {
  private readonly logger = new Logger(InstanceConfigService.name)
  private readonly configSubject: BehaviorSubject<InstanceConfig>
  private readonly configFileWatcher: fs.FSWatcher
  private configFileReloadTimeout: NodeJS.Timeout | undefined

  constructor(
    @Inject(AppConfigService)
    private readonly appConfig: Pick<
      AppConfigService,
      "CONFIG_DIR" | "CONFIG_FILE" | "GOOGLE_CLIENT_ID" | "GOOGLE_API_KEY"
    >,
    private readonly serverSourcesService: ServerSourcesService,
  ) {
    this.configSubject = new BehaviorSubject(this.initializeConfigFile())
    this.configFileWatcher = this.watchConfigFile()
  }

  onModuleDestroy() {
    clearTimeout(this.configFileReloadTimeout)
    this.configFileWatcher.close()
    this.configSubject.complete()
  }

  private initializeConfigFile(): InstanceConfig {
    fs.mkdirSync(this.appConfig.CONFIG_DIR, { recursive: true })

    const content = fs.existsSync(this.appConfig.CONFIG_FILE)
      ? this.parseConfigFileJson(
          fs.readFileSync(this.appConfig.CONFIG_FILE, "utf8"),
        )
      : MISSING_CONFIG_FILE_CONTENT
    const { config, isMigrated } = this.toCurrentVersion(content)

    if (isMigrated) {
      this.saveMigratedConfig(config)
    } else {
      this.warnAboutIgnoredEnvironmentVariables(config)
    }

    return config
  }

  /** Every read goes through it, so a version 1 file restored later still loads. */
  private toCurrentVersion(content: unknown) {
    if (!isVersion1Config(content)) {
      return {
        config: this.validateConfigFileContent(content),
        isMigrated: false,
      }
    }

    const environment = {
      clientId: this.appConfig.GOOGLE_CLIENT_ID,
      apiKey: this.appConfig.GOOGLE_API_KEY,
    }

    return {
      config: this.validateConfigFileContent(
        migrateToVersion2(content, environment),
      ),
      isMigrated: true,
    }
  }

  /**
   * A read-only config file keeps the API booting: it migrates the file again
   * at each start until it can write it.
   */
  private saveMigratedConfig(config: InstanceConfig) {
    try {
      this.writeConfigFile(config)
    } catch (error) {
      this.logger.warn(
        `Could not save the instance config migrated to version ${INSTANCE_CONFIG_VERSION} to ${this.appConfig.CONFIG_FILE}: ${
          error instanceof Error ? error.message : "Unknown error"
        }. The API migrates it again at each start until it can write it.`,
      )
    }
  }

  private warnAboutIgnoredEnvironmentVariables(config: InstanceConfig) {
    const ignoredVariables = [
      {
        name: "GOOGLE_CLIENT_ID",
        value: this.appConfig.GOOGLE_CLIENT_ID,
        configValue: config.googleClientId,
      },
      {
        name: "GOOGLE_API_KEY",
        value: this.appConfig.GOOGLE_API_KEY,
        configValue: config.googleApiKey,
      },
    ].filter(
      ({ value, configValue }) => value !== undefined && value !== configValue,
    )

    for (const { name } of ignoredVariables) {
      this.logger.warn(
        `${name} differs from the instance config and is no longer read: set it in the admin panel's Google tab.`,
      )
    }
  }

  private watchConfigFile() {
    const configFileName = path.basename(this.appConfig.CONFIG_FILE)

    const scheduleReloadOnConfigFileEvent = (
      _eventType: fs.WatchEventType,
      filename: string | null,
    ) => {
      if (filename && filename !== configFileName) return

      clearTimeout(this.configFileReloadTimeout)
      this.configFileReloadTimeout = setTimeout(
        this.refreshConfigFromFile,
        CONFIG_FILE_RELOAD_DEBOUNCE_MS,
      )
    }

    const logWatcherError = (error: Error) => {
      this.logger.error(
        "Instance config file watcher error",
        toStackWithCauses(error),
      )
    }

    const watcher = fs.watch(
      this.appConfig.CONFIG_DIR,
      { persistent: false },
      scheduleReloadOnConfigFileEvent,
    )

    watcher.on("error", logWatcherError)

    return watcher
  }

  /**
   * An invalid out-of-band edit keeps the last valid config (and logs)
   * instead of breaking readers.
   */
  private readonly refreshConfigFromFile = () => {
    try {
      const config = this.readConfigFile()

      const configChanged =
        JSON.stringify(config) !== JSON.stringify(this.configSubject.getValue())

      if (configChanged) {
        this.configSubject.next(config)
      }
    } catch (error) {
      this.logger.error(
        "Ignoring instance config file change",
        toStackWithCauses(error),
      )
    }
  }

  getConfig(): BehaviorSubject<InstanceConfig> {
    return this.configSubject
  }

  /** Serializes read-modify-write cycles so a stale read never overwrites a newer write. */
  private updateChain: Promise<unknown> = Promise.resolve()

  async updateConfig(
    updater: (
      config: InstanceConfig,
    ) => InstanceConfig | Promise<InstanceConfig>,
  ): Promise<InstanceConfig> {
    const update = this.updateChain
      .catch(function ignorePreviousUpdateFailure() {})
      .then(() => this.applyConfigUpdate(updater))

    this.updateChain = update

    return update
  }

  private async applyConfigUpdate(
    updater: (
      config: InstanceConfig,
    ) => InstanceConfig | Promise<InstanceConfig>,
  ): Promise<InstanceConfig> {
    const currentConfig = this.readConfigFile()
    const nextConfig = parseInstanceConfig(await updater(currentConfig))

    this.writeConfigFile(nextConfig)
    this.configSubject.next(nextConfig)

    return nextConfig
  }

  getServerSources(): ServerSourceConfig[] {
    return this.serverSourcesService.list(
      this.configSubject.value.serverSync.sources,
    )
  }

  async setWebDavCredentials(credentials: WebDavCredentials): Promise<void> {
    const hashedPassword = await bcrypt.hash(credentials.password, 10)

    await this.updateConfig((config) => ({
      ...config,
      serverSync: {
        ...config.serverSync,
        credentials: {
          username: credentials.username,
          password: hashedPassword,
        },
      },
    }))
  }

  getEnabledServerSources(): PublicServerSource[] {
    return this.serverSourcesService.listEnabled(
      this.configSubject.value.serverSync.sources,
    )
  }

  async createServerSource(input: {
    name: string
    path: string
    enabled?: boolean
  }): Promise<ServerSourceConfig> {
    let createdSource: ServerSourceConfig | null = null

    await this.updateConfig(async (config) => {
      const result = await this.serverSourcesService.create({
        sources: config.serverSync.sources,
        input,
      })

      createdSource = result.source

      return {
        ...config,
        serverSync: { ...config.serverSync, sources: result.sources },
      }
    })

    if (!createdSource) {
      throw new Error("Server source was not created")
    }

    return createdSource
  }

  async updateServerSource(
    id: string,
    input: {
      name?: string
      path?: string
      enabled?: boolean
    },
  ): Promise<ServerSourceConfig> {
    let updatedSource: ServerSourceConfig | null = null

    await this.updateConfig(async (config) => {
      const result = await this.serverSourcesService.update({
        id,
        input,
        sources: config.serverSync.sources,
      })

      updatedSource = result.source

      return {
        ...config,
        serverSync: { ...config.serverSync, sources: result.sources },
      }
    })

    if (!updatedSource) {
      throw new Error("Server source was not updated")
    }

    return updatedSource
  }

  async deleteServerSource(id: string): Promise<void> {
    await this.updateConfig((config) => ({
      ...config,
      serverSync: {
        ...config.serverSync,
        sources: this.serverSourcesService.remove(
          id,
          config.serverSync.sources,
        ),
      },
    }))
  }

  private readConfigFile(): InstanceConfig {
    return this.toCurrentVersion(
      this.parseConfigFileJson(
        fs.readFileSync(this.appConfig.CONFIG_FILE, "utf8"),
      ),
    ).config
  }

  /** JSON.parse's message quotes the input around the error, which may be a secret. */
  private parseConfigFileJson(rawContent: string): unknown {
    try {
      return JSON.parse(rawContent)
    } catch {
      throw new Error(
        `Invalid JSON in instance config file at ${this.appConfig.CONFIG_FILE}`,
      )
    }
  }

  private validateConfigFileContent(content: unknown): InstanceConfig {
    try {
      return parseInstanceConfig(content)
    } catch (error) {
      throw new Error(
        `Invalid instance config file at ${this.appConfig.CONFIG_FILE}: ${
          error instanceof Error ? error.message : "Unknown error"
        }`,
      )
    }
  }

  private writeConfigFile(config: InstanceConfig) {
    const directory = path.dirname(this.appConfig.CONFIG_FILE)
    const temporaryFile = path.join(
      directory,
      `${path.basename(this.appConfig.CONFIG_FILE)}.tmp`,
    )
    const serialized = JSON.stringify(config, null, 2)

    // `mode` only applies to a file the write creates, not to one a crash left.
    fs.rmSync(temporaryFile, { force: true })
    fs.writeFileSync(temporaryFile, `${serialized}\n`, {
      encoding: "utf8",
      mode: CONFIG_FILE_MODE,
    })
    fs.renameSync(temporaryFile, this.appConfig.CONFIG_FILE)
  }
}
