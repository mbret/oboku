import * as Sentry from "@sentry/nestjs"

type SentryIntegrations = NonNullable<
  Parameters<typeof Sentry.init>[0]
>["integrations"]

const integrations: Exclude<SentryIntegrations, undefined> = []

try {
  // `@sentry/profiling-node` loads a native binding when imported and only
  // ships prebuilt binaries for a subset of Node ABIs (none for Node 25 /
  // ABI 141 as of v10.55.0). Guard the load so a missing binary disables
  // profiling instead of crashing API startup.
  const { nodeProfilingIntegration } = await import("@sentry/profiling-node")

  integrations.push(nodeProfilingIntegration())
} catch (error) {
  console.warn(
    "[sentry] CPU profiling disabled: no native module for this Node runtime",
    error,
  )
}

// Loaded with `node --import`, before the application's modules.
Sentry.init({
  dsn: process.env.SENTRY_DSN,
  integrations,

  // Request bodies hold passwords and access tokens, and Sentry collects them
  // by default.
  dataCollection: { httpBodies: [] },

  // Add Tracing by setting tracesSampleRate
  // We recommend adjusting this value in production
  tracesSampleRate: 1.0,

  profileSessionSampleRate: 1.0,
  profileLifecycle: "trace",
})
