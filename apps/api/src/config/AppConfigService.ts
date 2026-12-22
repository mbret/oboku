import { Injectable } from "@nestjs/common"
import { ConfigService } from "@nestjs/config"
import { EnvironmentVariables } from "./types.js"
import path from "node:path"

@Injectable()
export class AppConfigService {
  constructor(public config: ConfigService<EnvironmentVariables>) {}

  get POSTGRES_MAX_REPORTS_PER_USER(): number {
    return 10
  }

  get COUCH_DB_URL(): string {
    return this.config.getOrThrow("COUCH_DB_URL", { infer: true })
  }

  get POSTGRES_HOST() {
    return this.config.getOrThrow("POSTGRES_HOST", { infer: true })
  }

  get POSTGRES_USER() {
    return this.config.getOrThrow("POSTGRES_USER", { infer: true })
  }

  get POSTGRES_PASSWORD() {
    return this.config.getOrThrow("POSTGRES_PASSWORD", { infer: true })
  }

  get POSTGRES_DB() {
    return this.config.get("POSTGRES_DB", { infer: true })
  }

  /** Read only to migrate the instance config to version 2, which took it over. */
  get GOOGLE_CLIENT_ID(): string | undefined {
    return this.config.get("GOOGLE_CLIENT_ID", { infer: true })
  }

  get GOOGLE_CALLBACK_URL(): string | undefined {
    return "http://localhost:3000/auth/google/callback"
  }

  /** Read only to migrate the instance config to version 2, which took it over. */
  get GOOGLE_API_KEY() {
    return this.config.get("GOOGLE_API_KEY", { infer: true })
  }

  get GOOGLE_BOOK_API_URL() {
    return this.config.getOrThrow("GOOGLE_BOOK_API_URL", { infer: true })
  }

  get DROPBOX_CLIENT_ID() {
    return this.config.get("DROPBOX_CLIENT_ID", { infer: true })
  }

  get COMICVINE_API_KEY() {
    return this.config.get("COMICVINE_API_KEY", { infer: true })
  }

  get JWT_PRIVATE_KEY_FILE() {
    return this.config.get("JWT_PRIVATE_KEY_FILE", { infer: true })
  }

  get JWT_PRIVATE_KEY() {
    return this.config.get("JWT_PRIVATE_KEY", { infer: true })
  }

  get JWT_PUBLIC_KEY_FILE() {
    return this.config.get("JWT_PUBLIC_KEY_FILE", { infer: true })
  }

  get JWT_PUBLIC_KEY() {
    return this.config.get("JWT_PUBLIC_KEY", { infer: true })
  }

  get TMP_DIR() {
    return "/tmp/oboku"
  }

  get TMP_DIR_BOOKS() {
    return path.join(this.TMP_DIR, "books")
  }

  get DATA_DIR() {
    return this.config.getOrThrow("API_DATA_DIR", { infer: true })
  }

  get CONFIG_DIR() {
    return this.config.getOrThrow("API_CONFIG_DIR", { infer: true })
  }

  get CONFIG_FILE() {
    return path.join(this.CONFIG_DIR, "config.json")
  }

  get AWS_ACCESS_KEY_ID() {
    return this.config.get("AWS_ACCESS_KEY_ID", { infer: true })
  }

  get AWS_SECRET_ACCESS_KEY() {
    return this.config.get("AWS_SECRET_ACCESS_KEY", { infer: true })
  }

  get ASSETS_DIR() {
    return path.join(import.meta.dirname, "..", "assets")
  }

  /**
   * ------------------------------------------------------------
   * COVERS
   * ------------------------------------------------------------
   */

  get COVERS_BUCKET_NAME() {
    return this.config.get("COVERS_BUCKET_NAME", { infer: true })
  }

  get COVERS_DIR() {
    return path.join(this.DATA_DIR, "covers")
  }

  get COVERS_MAXIMUM_SIZE_FOR_STORAGE() {
    return { width: 400, height: 600 }
  }

  get COVERS_MAXIMUM_SIZE_FOR_DELIVERY() {
    return { width: 600, height: 600 }
  }

  get COVERS_CLEANUP_GRACE_PERIOD_MS() {
    // Keep dangling covers for 2 days before deleting them.
    return 2 * 24 * 60 * 60 * 1000
  }

  get COVERS_STORAGE_STRATEGY() {
    return this.config.getOrThrow("COVERS_STORAGE_STRATEGY", { infer: true })
  }

  get ADMIN_LOGIN() {
    return this.config.get("ADMIN_LOGIN", { infer: true })
  }

  get ADMIN_PASSWORD() {
    return this.config.get("ADMIN_PASSWORD", { infer: true })
  }

  get NODE_ENV() {
    return this.config.getOrThrow("NODE_ENV", { infer: true })
  }

  get APP_PUBLIC_URL() {
    return this.config.getOrThrow("APP_PUBLIC_URL", { infer: true })
  }

  /**
   * Public URL of the admin panel. Only needed when it is served from a
   * different hostname than the web app, which the stock layout (another port
   * on `APP_PUBLIC_URL`'s hostname) is not.
   */
  get ADMIN_PUBLIC_URL() {
    return this.config.get("ADMIN_PUBLIC_URL", { infer: true })
  }

  get EMAIL_SMTP_HOST() {
    return this.config.get("EMAIL_SMTP_HOST", { infer: true })
  }

  get EMAIL_SMTP_PORT() {
    return this.config.get("EMAIL_SMTP_PORT", { infer: true }) ?? 587
  }

  get EMAIL_SMTP_USER() {
    return this.config.get("EMAIL_SMTP_USER", { infer: true })
  }

  get EMAIL_SMTP_PASSWORD() {
    return this.config.get("EMAIL_SMTP_PASSWORD", { infer: true })
  }

  get EMAIL_FROM() {
    return this.config.get("EMAIL_FROM", { infer: true })
  }

  get EMAIL_FROM_NAME() {
    return this.config.get("EMAIL_FROM_NAME", { infer: true }) ?? "oboku"
  }

  get EMAIL_SMTP_MAX_SEND_RATE() {
    return this.config.get("EMAIL_SMTP_MAX_SEND_RATE", { infer: true })
  }

  /**
   * How long the SMTP socket may stay idle. Far under nodemailer's default,
   * so an SMTP host that stops answering fails a send quickly.
   */
  get EMAIL_SMTP_SOCKET_TIMEOUT_MS() {
    return 20_000
  }

  /**
   * The largest book file Send to Kindle emails. An attachment grows by a
   * third inside an email, so 25 MB stays under the 40 MB a message can be on
   * Amazon SES, and under the 50 MB Amazon accepts for a Kindle.
   */
  get SEND_TO_KINDLE_MAX_FILE_SIZE_BYTES() {
    const megabytes =
      this.config.get("SEND_TO_KINDLE_MAX_FILE_SIZE_MB", { infer: true }) ?? 25

    return megabytes * 1000 * 1000
  }

  /** How many books a user can send to a Kindle in one UTC day. */
  get SEND_TO_KINDLE_MAX_SENDS_PER_DAY() {
    return 10
  }

  /**
   * How long a proxied or a metadata download may take in total. Sends to a
   * Kindle have their own limit. A 500 MB file passes at 70 KB/s, the speed of
   * a slow home connection.
   */
  get DOWNLOAD_MAX_DURATION_MS() {
    return 2 * 60 * 60 * 1000
  }

  /** How long a source may take to send the next part of a proxied or a metadata download. */
  get DOWNLOAD_MAX_SOURCE_IDLE_MS() {
    return 60_000
  }

  /**
   * ------------------------------------------------------------
   * QUEUES
   * ------------------------------------------------------------
   */

  get QUEUE_COVERS_DELIVERY_MAX_CONCURRENT() {
    return 3
  }

  get QUEUE_BOOKS_METADATA_REFRESH_MAX_CONCURRENT() {
    return 3
  }

  get QUEUE_SHELVES_METADATA_REFRESH_MAX_CONCURRENT() {
    return 3
  }

  get QUEUE_DATASOURCES_SYNC_MAX_CONCURRENT() {
    return 3
  }

  /**
   * How many books and shelves one library sync syncs at the same time.
   * The API runs up to `QUEUE_DATASOURCES_SYNC_MAX_CONCURRENT` library syncs at
   * the same time, so it holds up to that many times this number in progress.
   */
  get LIBRARY_SYNC_MAX_CONCURRENT_ITEMS() {
    return 20
  }

  /**
   * Each send holds one of the SMTP pool's connections (`EMAIL_MAX_CONNECTIONS`)
   * for as long as its file takes to upload: the others stay free for the
   * sign-in emails.
   */
  get QUEUE_KINDLE_SENDS_MAX_CONCURRENT() {
    return 2
  }

  /**
   * How long a source has to send its whole file once a send starts. One that
   * sends very slowly would otherwise keep one of the places
   * `QUEUE_KINDLE_SENDS_MAX_CONCURRENT` allows.
   */
  get QUEUE_KINDLE_SENDS_MAX_DURATION_MS() {
    return 5 * 60 * 1000
  }

  /**
   * How long a source may take to send the next part of a file. Shorter than
   * the SMTP socket timeout, which would otherwise end the send of a source
   * that stopped as an SMTP failure.
   */
  get QUEUE_KINDLE_SENDS_MAX_SOURCE_IDLE_MS() {
    return this.EMAIL_SMTP_SOCKET_TIMEOUT_MS - 5_000
  }

  /**
   * ------------------------------------------------------------
   * SECURITY
   * ------------------------------------------------------------
   */

  /**
   * Absolute lifetime of a single refresh-token string. Each successful refresh
   * rotates the token and resets this clock, so an active session can slide
   * indefinitely while no individual token outlives ~6 months.
   */
  get SECURITY_REFRESH_TOKEN_TTL_MS() {
    return 6 * 30 * 24 * 60 * 60 * 1000
  }

  /**
   * How long the immediately-previous refresh token stays accepted after a
   * rotation. Within this window a superseded token resolves to its successor
   * (idempotent recovery); past it that one stale token is refused — but the
   * active token in the chain keeps working, so a replay never logs the client
   * out as collateral.
   *
   * Sized to absorb erratic-client and flaky-network replays: lost rotation
   * responses, concurrent refreshes from multiple tabs, and short offline /
   * backgrounded periods. The session access token lives ~5 minutes, so one
   * hour spans ~12 natural refresh cycles — ample slack for a client to recover
   * the successor on a later request without re-authenticating.
   *
   * Keep it modest (hours, not days): since a replay no longer revokes the
   * chain, this window is also the span over which a stolen-but-stale token
   * could still be advanced onto the live chain.
   */
  get SECURITY_REFRESH_TOKEN_ROTATION_GRACE_MS() {
    return 60 * 60 * 1000
  }
}
