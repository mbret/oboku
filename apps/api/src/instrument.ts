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

  // Dedupe drops an error that equals the one before it, even when their tags
  // differ.
  integrations: (defaultIntegrations) => [
    ...defaultIntegrations.filter(({ name }) => name !== "Dedupe"),
    ...integrations,
  ],

  // Request bodies hold passwords and access tokens.
  dataCollection: { httpBodies: [] },

  // Breadcrumbs hold the URL of each outgoing request, and the URL of an OPDS
  // catalog can hold the user's key.
  maxBreadcrumbs: 0,

  // Add Tracing by setting tracesSampleRate
  // We recommend adjusting this value in production
  tracesSampleRate: 1.0,

  profileSessionSampleRate: 1.0,
  profileLifecycle: "trace",
})
