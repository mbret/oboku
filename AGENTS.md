# AGENTS.md

## Engineering principles in this repository

- When implementing changes in this codebase, prioritize consistency and consolidation over novelty.

### Vocabulary

Use one word for each concept, in code, in the UI and in the docs. Stored names keep their old words: CouchDB collections and fields, Postgres tables and columns, request fields such as `providerCredentials` and `linkId`, and API HTTP paths.

| Word              | Meaning                                                                                                                                                                    |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| integration       | Anything oboku connects to: the sources, KOReader progress sync, and the catalogs oboku serves to reading apps.                                                            |
| source            | A kind of place books come from: Google Drive, Dropbox, OneDrive, WebDAV, Synology Drive, an OPDS catalog, oboku's server, a web address or the device.                    |
| source plugin     | The code of one source, behind the contract every source implements. Only code uses this word.                                                                             |
| connector         | A saved server login: a URL, a username and an encrypted password.                                                                                                         |
| library sync      | One source, one or more of its locations, and options, which oboku keeps in sync with the library. Inside the Sync screen, "sync" alone is enough. Stored as `datasource`. |
| location          | One place that a library sync covers: a folder, a whole account or server, or a catalog.                                                                                   |
| source connection | The credentials oboku's server keeps for a source: a Google Drive refresh token, or a connector's password.                                                                |
| book file         | A book's reference to its file at its source. The code and the stored data call it `link`.                                                                                 |
| shelf             | A group of books that the user makes in the app, or that a library sync makes from a folder. Stored as `obokucollection`, and a book lists its shelves in `collections`.   |
| metadata provider | Where a book's metadata comes from: the book's file, its source, or a service such as Google Books.                                                                        |

"Provider" only means a sign-in provider (OAuth), a metadata provider, an email provider or a React context provider. "Plugin" never appears in the UI.

### Code comments

- **Default to no comments.** Code, names, and types are the documentation. Add a comment only when a future reader cannot recover the intent from the code itself.
- **Never restate what the code does.** If the comment paraphrases the next line, delete it.
- **Never explain a change you are making.** Comments are about the resulting code, not about the diff or the review that produced it.
- **Never narrate trivial mechanics** ("seed the form", "fall back to default", "guard for unmount", "cleanup on success", "preserves siblings", etc.). If the function/variable name doesn't already say that, rename instead of commenting.
- **No "why" boilerplate.** Don't write comments like "we do X so that Y" unless Y is genuinely surprising and not visible from reading the function. A two-word identifier (`safeFallback`, `corsHeaders`, …) usually beats a three-line comment.
- **Allowed comments** (rare, deliberate):
  - Workarounds for third-party bugs, with a link or version reference.
  - Non-obvious invariants or ordering constraints that aren't enforced by the type system.
  - Explanations _required_ by another rule in this file (e.g. the `as` rule, the MUI polymorphic-strip cast rule).
  - Spec citations when the code implements a non-trivial part of an external spec.
- **JSDoc on exported APIs is fine** when it documents the _contract_ (parameters, return shape, edge cases) — not when it restates the implementation.
- **Delete stale comments aggressively.** A comment that lies is worse than no comment.

### Self-explanatory code over comments

- **Make naming carry the intent a comment would have carried.** Before writing a comment, try to encode the same information in a name. Prefer renaming over annotating.
- **Name boolean conditions and predicates.** Extract a condition into a named variable or small predicate (`isWakeLockSupported()`, `isDocumentVisible()`, `wasUnmountedWhileRequesting`) whenever its purpose is not obvious from the expression, however short that expression is. The trigger is the reader asking "why are we comparing these?", not the size of the comparison: `if (user.couchName !== couchUser.name)` says what is compared, `const isCouchNameRecorded = user.couchName === couchUser.name` says what the comparison decides. Name the state the condition establishes, in the positive form, negate at the branch (`if (!isCouchNameRecorded)`), and declare it right above the branch that uses it.
- **Name every function expression, including callbacks.** Pass named functions to `useEffect`, its cleanup return, event handlers, timers, and promise callbacks (e.g. `useEffect(function keepScreenAwakeWhileMounted() { ... }, [])`, `return function releaseWakeLockOnUnmount() { ... }`, `onWakeLockReleasedByOs`). Named functions document purpose at the call site and show up by name in stack traces and DevTools. Anonymous arrows are fine for `describe`/`it` bodies in tests (the string argument already names them) and for trivial one-line array callbacks like `.map((tag) => tag._id)`.
- **Name intermediate values** rather than commenting what a literal or expression means. A descriptive `const` is preferable to an inline value plus a comment.
- **The goal:** a reader should understand _what_ and _why_ from identifiers and structure alone. Comments remain reserved for the rare cases listed under "Code comments" above (third-party workarounds, non-obvious invariants, spec citations).

### Values flow through the code, they aren't written aside

- **A value a later step needs reaches it as a value**: returned, mapped, or part of what the stream emits. Never assign an outer variable from one callback for another callback to read, like a `let` set inside an RxDB modifier and read in a `tap` once the write resolves. What it holds then depends on which callbacks ran, how many times and in what order (a retry, a resubscription, RxDB running a modifier again on a conflict), and none of that shows in the code.
- **Derive state rather than writing it from several places.** In RxJS, rework these rather than extend them:
  - a variable or holder set mid-stream and read downstream;
  - a subject used as a state container and updated from `tap`s (`state.next(update(state.getValue()))`);
  - a `tap` that writes state where a `map`, a `scan`, or an operator that keeps the latest value (`switchMap`, `debounceTime`, `groupBy`) could carry it.
- **When an API hands a value only to its callback, change what flows instead of capturing it.** Decide the input up front and pass it in, or use what the call resolves with. `useSyncBookProgress` gives each save's time to its patches, then finds a bookmark move in the book the write resolves with.
- **Tests too**: observe a stream or a callback with a `vi.fn()` and assert on its calls, and hold a promise open with `Promise.withResolvers()`.
- Imperative code is sometimes clearer, and readability counts: a `scan` nobody can follow is no improvement. Derive where you can, and say why when you deliberately don't. The `rxjs-like-a-pro` skill in `.agents/skills/` goes deeper.

### Reuse before creating

- Always look for existing components, hooks, utilities, routes, and data-access patterns before adding new ones.
- Extend or compose existing abstractions when possible instead of introducing parallel implementations.
- If a near match exists, adapt it to support the new use case rather than duplicating logic.

### TypeScript `as` usage

- Avoid using TypeScript's `as` type assertions unless absolutely necessary.
- Only use `as` when there is no safer or more idiomatic alternative (for example, when interfacing with third-party or legacy data you cannot control).
- When you need to use `as`, always add a code comment explaining why it is required in that context.
- Prefer type guards, runtime validation, and stricter data structures to ensure type safety and clarity instead of using type assertions.
- Rationale: Overuse of `as` can hide bugs, undermine type safety, and reduce code maintainability and refactorability.

### New feature implementation

- New features should follow established naming, folder structure, API shape, and UI conventions already used in neighboring code.
- Keep behavior and architecture aligned with existing patterns unless there is a clear technical reason not to.
- If divergence is necessary, keep it minimal and document the reason in the PR/commit notes.
- Prefer using existing mutation/query status and returned data to drive UI state before introducing extra local component state. When a hook already exposes the success, error, pending, or data needed for rendering or navigation, derive from that first.

### Refactoring and cleanup expectations

- During feature work, opportunistically consolidate duplicated code paths into existing shared patterns where safe.
- Prefer small, incremental refactors that reduce pattern drift without broad unrelated rewrites.
- Do not introduce new abstractions unless they are reused or clearly expected to be reused.

### Browser support: no fallbacks, no shims

- **Assume an up-to-date browser.** Keeping the browser current is a product requirement, not something the code compensates for. Write simple, next-gen code.
- **Do not add fallbacks, shims, polyfills, or graceful degradation** for an API that is baseline across all major browsers (desktop _and_ mobile). If such an API is missing at runtime, letting the process crash is the correct behaviour — a fallback path doubles the code, doubles the states to reason about, and is the path least likely to be exercised or tested.
- **Prefer crashing over silently degrading.** A capability check that quietly switches to a worse implementation hides the failure and makes the resulting bug much harder to find than an exception would have been.
- **Do flag an API that is _not_ baseline everywhere.** If support is genuinely uneven across major desktop/mobile browsers, say so and let the user decide rather than silently working around it.
- **Ask before reaching for a very recent API.** When something is baseline but only recently (roughly within the last year or two), confirm with the user first instead of assuming — and do not silently downgrade to an older API to avoid asking.
- Rationale: the amount of code that exists purely to serve browsers nobody uses is a permanent tax on readability and correctness. `packages/archive-metadata`'s OPFS staging is the reference example — it requires OPFS and Web Locks outright and has no in-memory fallback path.

### Shared package (@oboku/shared)

- No user-facing content strings (error messages, labels, placeholders, etc.) should live in the shared package.
- Keep content strings colocated in the consuming app (e.g. web) so they can be localized and adjusted per product without touching shared code.
- The shared package may define error codes, types, and structure; the app defines the human-readable messages.

### API types are generated

- The request and response types for API routes are generated from the API's controllers and DTO classes. After changing a route, run `pnpm generate:api-types` and commit `packages/shared/src/api-types/generated/`. Never edit those files by hand, and never hand-write a request or response type, or a zod schema for one, for a route the document covers.
- Declare DTOs in `*.dto.ts` files and return a class from every route. The `@nestjs/swagger` plugin ignores classes declared in controller files and cannot read `type` aliases.
- Call an API route through its generated function, with the app's client: `notificationsList({ client: httpClientApi.sdkClient })` in the web app, `adminListUsers({ client: apiClient })` in the admin app. A request that cannot use the functions, like the web app's token refresh, types its request and response with the route's generated types (`AuthRefreshTokenResponse`), so it follows the route when its DTOs change.
- `apps/docs/src/content/docs/development/api-types.md` covers the workflow and the decorators a route needs when the plugin cannot infer its schema.

### API: one process

- The API runs as one process, never as replicas. The self-hosting docs require it ("Run the API as a single instance" in `apps/docs/src/content/docs/self-hosting/installation.md`).
- Several of its parts keep state in that process's memory: the key that encrypts a refresh token's successor (`RefreshTokensService`), the refresh proofs already seen (`RefreshProofService`), and the task queues (`InMemoryTaskQueueService`).
- Design for one process. Keep in memory the state that a restart may lose, with no shared store, and put the state that must survive a restart in Postgres or CouchDB. Never list "another API process" as a gap, a risk or a case to handle.

### API: files from users

- The API never runs code from a user's file. Whatever opens or downloads such a file sets a limit on the size it reads.
- Read a file of an archive through `limitArchiveFileSize`: a small archive can expand to gigabytes.
- Give sharp an explicit `limitInputPixels` and `failOn` for every image, as `apps/api/src/covers/covers.service.ts` does.

### Web app routes

- `ROUTES` in `apps/web/src/navigation/routes.ts` holds the pattern of every route the web app defines. A new route gets its entry there.
- Build a URL with react-router's `generatePath(ROUTES.BOOK_DETAILS, { id })`: it types the params from the pattern, encodes their values and throws when one is missing. A screen reads its params with `useParams<PathParam<typeof ROUTES.BOOK_DETAILS>>()`.
- Never fill a pattern with `.replace` or a template string, and never hand-write a params type: both drift from the pattern without a type error.
- A route whose path changes gets no redirect from its old path.

### Web app history: one queue, on the Navigation API

- The web app renders `NavigationRouter` from `@oboku/react-router-navigation` (`packages/react-router-navigation`): React Router's `<Router>`, fed by a history on the Navigation API. It requires the Navigation API and has no fallback. The package knows nothing of oboku: it imports no app code.
- Every history change runs in one queue, in order: React Router's `navigate()` and `<Link>`, and the changes a feature queues with `queueHistoryChange`. A change reads the history through its writer, never through `window.history` or a render's location, so it builds on the changes before it.
- The history stores each entry's state in the Navigation API, with the count of app entries before it. Read the state as `location.state` in render or `writer.shownState` in a change, never through `getState()` or `window.history.state`.

### Web app overlays: their state is their history entry

- A drawer, a dialog or a selection that back closes keeps its state in its history entry. Declare it with `defineHistoryOverlay(key, schema)` from `apps/web/src/navigation/historyOverlays`, and use it through `useHistoryOverlay`, or `useHistorySelection` for a selection. No React state or signal decides whether it is open.
- Change an overlay only through `useHistoryOverlay`. Each change is a change in the app history queue, and acts on the entry that the browser shows when it runs. A change that builds on the value uses `update`, never the value of the last render.
- An overlay's value lives in the entry that opened it. A change to an overlay closes the overlays opened after it first.
- Its value is plain JSON: the ids and flags the overlay reads its data with. Never a secret: the browser keeps the history through a reload and when it restores a closed tab.
- An overlay whose document is removed closes itself with `useCloseWhenRemoved`. A screen whose document is removed goes back with `useGoBackWhenRemoved`.
- Leaving a screen ends its overlays: every push or replace to another screen, such as a `navigate()` or a `<Link>`, goes back over their entries first. Back from the destination shows the screen without them.

### Integrations: one folder each

- Adding, changing or removing an integration only adds or removes its entry in the lists that enumerate integrations. Generic code changes only to fix, improve or consolidate it.
- An integration's code lives in its own folders: `apps/api/src/integrations/<source>/` (its source plugin, and the Nest module and routes that only it uses) and `apps/web/src/integrations/<source>/`. Code that several integrations share lives in `integrations/plugins/`.
- When a vendor has several sources, its folder holds one folder per source and a `common/` folder for the code that only its sources share: `integrations/synology/drive/`, `integrations/synology/file-station/` and `integrations/synology/common/`.
- Generic code reads a fact about a source from its plugin, through the registry, never from its own table, `switch` or route.

### Web source plugins: members named `use*` are hooks

- A member named `use*` of `SourcePlugin` in `apps/web/src/integrations/plugins/types.ts` (`useLinkInfo`, `useLibrarySyncInfo`, `useSignOut`, `useSynchronize`, `useRefreshMetadata`) is a hook on purpose, even when no plugin calls a React hook in it and it returns a plain value. A hook can use any React context, so the plugin API stays open to a future plugin.
- Never turn such a member into a plain function. Hooks cannot run in a loop, so generic code calls each plugin's hook by name, or runs it in a component made for the plugin's type.

### Data migrations: RxDB is local, CouchDB is the data

- **An RxDB schema migration only rewrites the device's copy.** `migrationStrategies` rewrite the documents stored locally, keep their `_meta.lwt`, and rewrite RxDB's record of the server copy the same way, so the replication never pushes them. CouchDB keeps the old data, a new device pulls it unmigrated, and the next server-side change to a document overwrites the migrated copy. RxDB "assumes that you run the exact same migration on the servers and the clients" ([docs](https://rxdb.info/migration-schema.html)).
- Use RxDB migrations only as pass-throughs when a field is added (bump the schema version, return the document unchanged), or for data that never leaves the device.
- **To change stored data, migrate CouchDB.** Add a method to the API's `MigrationService` and an admin endpoint in `admin.controller.ts`, following the existing ones: idempotent, one bulk write per user database. Devices receive the result through replication.
- **A planned migration replaces reading old data.** When a field replaces another and a CouchDB migration converts the stored data, new code reads the new field only. Ship the migration with the change, or plan it as the next one. Until it runs, and until older versions of the app update, the app may show blank values: that is acceptable. Breaking the app or losing data is not.

### Package manager

- Use `pnpm` as the package manager for this repository (pinned via the `packageManager` field in the root `package.json`).
- Prefer `pnpm` commands over `npm` or `yarn` unless the user explicitly asks otherwise.
- When installing dependencies, running scripts, or reproducing CI/local workflows, follow the root `pnpm-lock.yaml` as the source of truth.
- Workspace-internal dependencies (`@oboku/*`) use the `workspace:*` protocol.
- The `@prose-reader/*` packages, `gesturx` and `reactjrx` use `catalog:prose-reader`. Their versions live in the `prose-reader` catalog of `pnpm-workspace.yaml`, and they move together.
- pnpm does not hoist, so every package must declare what it imports; do not rely on transitive dependencies being resolvable.
- Dependency build scripts are opt-in via `allowBuilds` in `pnpm-workspace.yaml`; when pnpm reports newly ignored build scripts, add an explicit `true`/`false` entry there.

### prose-reader: read its docs, then confirm in its source

- **prose-reader and oboku have the same maintainer.** prose-reader is not a
  third-party black box: its repository is available, its behaviour is
  changeable, and a gap there is fixable rather than something to work around
  locally.
- **Docs for the overview, source for the facts.** Its guides live in the
  prose-reader repo under `apps/docs/src/content/docs/<package>/` (e.g.
  `apps/docs/src/content/docs/archive-reader/`), published at
  [doc.prose-reader.com](https://doc.prose-reader.com).
  Read them first for the broad picture: what each package owns, what its
  vocabulary means, how it is meant to be used. Then confirm every behaviour you
  rely on in prose-reader's `src/` and its tests, whether writing code against
  it or explaining it: the source is typed, commented, and states intent. The
  guides are hand-written alongside the code and can be stale, wrong, or silent.
- **oboku is prose-reader's first consumer and its debugging ground.** A guide
  that disagrees with the source, or prose-reader behaviour that looks wrong
  from oboku, is a finding, not something to route around. Say so, go with the
  source, and fix it upstream with a prose-reader issue or PR, for the guide or
  the code. When oboku cannot wait for the fix, link the upstream issue from the
  workaround.
- **Never reverse-engineer behaviour from `dist/`.** The published bundles are
  minified: they tell you what the code does and nothing about what it intends.
  Read `src/` in the repository instead — reaching for the built artifact when
  the real source is available is what produced the duplication below.
- **Treat "I am about to reimplement something archive-reader also does" as a
  hard stop.** Identifier schemes and their crosswalks (ONIX, MARC), catalog URL
  forms, container parsing, and metadata resolution all live upstream.
  Duplicating them has been the recurring mistake in this repository.
- **A field the resolved vocabulary omits is usually omitted deliberately.**
  `metadata` is what the resolver believes; `sources` is the verbatim parser
  output — what the book said. Container-specific detail lives in `sources`, so
  check there and in the docs before concluding something is unavailable
  upstream.
- If knowledge genuinely belongs upstream and is not there yet, prefer a
  prose-reader PR over a local copy, then upgrade oboku to the published version
  in its own PR.
- Smell test: if a test file uses a prose-reader helper to verify what the code
  under test computes by hand, the code under test should be using that helper.

### Synology API docs

- For Synology integrations, treat the public DSM Login Web API guide and File Station API guide as generic protocol references only.
- Do not assume the File Station docs define the contract for `SYNO.SynologyDrive.*` endpoints.
- The source of truth for Synology Drive API availability is the target NAS via `SYNO.API.Info`.
- When typing `SYNO.SynologyDrive.*` responses, prefer shapes validated against live NAS responses over guessed or loosely related public documentation.
- For `SYNO.FileStation.*`, the File Station API guide is the contract. Still check its request and answer shapes against a live NAS before code relies on them.

### React-query mutations: global error toast (web)

- The web app's global `MutationCache.onError` (see `QueryClientProvider.tsx`) shows an error toast for every mutation failure unless the mutation sets `meta.suppressGlobalErrorToast`.
- `suppressGlobalErrorToast` is always the **consumer's** decision: only the call site knows whether the mutation is a standalone user-facing action (toast wanted) or is nested inside another mutation / background flow that owns its error handling (toast unwanted).
- Never hard-code `meta: { suppressGlobalErrorToast: true }` inside a reusable mutation hook. Instead, have the hook accept `options?: Pick<UseMutationOptions<...>, "meta">` and spread it into `useMutation` (see `useSignIn`, `useDeleteProfile`), letting each call site opt out of the toast.

### React-query cache keys (web)

- Read and write a query's cache through the key its `queryOptions` returns: `createGoogleConnectionQueryOptions({ httpClientApi, profileId }).queryKey`, `profilesQueryOptions.queryKey`. That key carries the query's data type, so `setQueryData` and `getQueryData` check the value against what the query returns.
- Never pass `setQueryData` or `getQueryData` a key built on its own, as a literal array or by a function that only builds keys: its data is untyped, so any value type-checks. Build the key once, inside the query's `queryOptions`.
- A live query on the local database reads `db` from `useDatabase()` and builds its key with `createRxdbQueryKey(db, ...)`, which adds the token of the database. While there is no database, its query function is `skipToken`. Count such a disabled query as loading, not as unavailable. A database that is created again then gets new queries and never shows the data of the previous one. Never read the database through `getLatestDatabase()` in a query function: its key would not move with the database.

### React Compiler

- React Compiler is enabled in every React app: `apps/web` and `apps/admin` wire `reactCompilerPreset()` into `@rolldown/plugin-babel` alongside `@vitejs/plugin-react`, and `apps/landing` sets `reactCompiler: true` in `next.config.mjs`.
- Do not hand-write `useMemo`, `useCallback`, or `memo` for referential stability alone — the compiler does that. Reach for them only when memoization is load-bearing beyond identity (an expensive computation the compiler cannot see, or a dependency the compiler is not allowed to assume stable).
- The compiler compiles a `use*` function only when it calls another hook. Keep a `useMemo` that is the only hook such a function calls: without it the compiler skips the function, and its value changes on every render. `useCreateReader` is one: a new factory makes `ReactReaderProvider` create a new reader.
- The compiler bails out per function, never per file, so a function it cannot compile keeps its current behaviour. A bailout is either a Rules of React violation (most often a ref read or written during render) or a gap in what the compiler can lower yet; the message tells you which.
- **`vite build` fails when the compiler skips a function that has no `"use no memo"` of its own.** Web and admin set the compiler's `panicThreshold` to `all_errors` for a build. The compiler then stops at the first such function of each file, and the error gives the file, the reason and a code frame. Rolldown counts the errors of all files and prints the first five. `vite dev` and the tests keep `none` and report nothing.
- Web and admin run the compiler 1.0.0, which is built for Babel 7, on `@babel/core` 8. A patch in `pnpm-workspace.yaml` makes it compile functions with a default in an object destructure (react/react#36868). When you upgrade the compiler or Babel, the build fails on each function that the compiler starts to skip. To find the opt-outs that the new version no longer needs, compare the skipped functions before and after with the compiler's `logger` option.
- **Render must be pure.** A value a compiled function reads during render from outside React (`Date.now()`, storage, a module variable, a mutable instance) is treated as a constant: it is computed again only when a prop, state or hook value it is combined with changes, or once per mount when there is none. The compiler does not flag these reads. Read such a value through a hook or state, or opt the function out.
- `"use no memo"` opts one function out. It must be the **first statement inside the function body**. On a function the compiler already bails out of, the directive only keeps the build from failing: validation runs before the opt-out is consulted, so the function stays uncompiled either way. At file level it opts the whole file out only as the file's first statement, above the imports; after them it is a plain string and is silently ignored. A file-level directive does not keep the build from failing on a skipped function.
- Web deliberately opts out two groups, each with a reason and a `TODO` on the directive: every `react-hook-form` component and hook (the compiler treats the library as incompatible but only flags some call sites itself), and every function the compiler currently bails out of. Drop an opt-out when its reason is gone — do not add new ones without one.
- A compiled hook starts with a `_c()` cache call, so it can only run inside a render. Test hooks through `renderHook` from `@testing-library/react`; calling a hook as a plain function no longer works even when all of its own hooks are mocked.
- `packages/react-router-navigation` is the only package with React. It declares `react` and `react-router` as peer dependencies, and the web app compiles it from source. The other `packages/*` hold no React and declare no `react` dependency. The React apps read package sources, not `dist`: web and admin through the `source` export condition, landing through the Turbopack alias for `@oboku/shared` in `next.config.mjs`. Each compiles the package code it pulls in, landing in its client bundles only. Only `apps/api` consumes the built `dist`, which `config/vite.lib.ts` builds without the compiler, so React code added to a package is compiled by every app that renders it.

### Web app tests: a real browser, one page per file

- Every web app test runs in headless Chromium through Vitest browser mode (`apps/web/vitest.config.ts`). Use the browser's own APIs (storage, `crypto`, `ProgressEvent`, workers, popups) instead of stubbing them.
- **A module is evaluated once per test file.** `vi.resetModules()` does nothing in a browser, so module-level state (a singleton client, a run-once promise) is shared by every test in the file. Declare mocks with a hoisted `vi.mock`, set each test's behaviour on `vi.hoisted` spies, and give a test that needs a module in its initial state a file of its own (see `auth.unconfigured.test.ts`).
- **A mock factory must export every name its importers use.** The browser refuses to load a module whose import the mock lacks. Spreading `await importOriginal()` covers that, but deadlocks when the real module's imports lead back to another mocked module: return the full export list instead.
- **Storage can outlive a test file.** localStorage, IndexedDB and OPFS can persist across the test files of a run, so a test clears the stores it relies on.

### Screenshots of the app come from the e2e harness

- **Make every screenshot of the app with the `screenshots` Playwright project** in `apps/e2e`: the web manifest images, the landing images and the Play Store sets for phones, tablets and foldables. Never take one by hand or edit a captured one.
- **To update the screenshots, start the stack and run `pnpm screenshots`, or run the `e2e` workflow by hand**, whose `screenshots` job uploads them as artifacts. Then commit the images that changed, except those whose only change is one the docs list as different on every run. The targets write the committed images in place. The Play Store sets go to `apps/e2e/screenshots`, which is not committed.
- **Save each target in the smallest format its destination takes**: WebP where it is supported, JPEG where only PNG and JPEG are, as on Google Play and in Chrome's install dialog. The docs table lists each target's format.
- **A screenshot that no target captures gets a scene and a target** in `apps/e2e/tests/screenshots/scenes.spec.ts`.
- **Name a scene after what its screenshot shows** (`epub-reader`, `manage-storage`, `library-e-ink`). Each target saves a scene as `<scene>` and the extension of its format in its own folder (`apps/web/public/manifest-screenshots/home.jpg`, `apps/landing/src/features/common/app-screenshots/home.webp`), and whatever uses an image refers to it by that name.
- **Keep the scenes working.** CI runs only the smoke tests, so nothing else shows that a scene broke. When a change alters a screen or a flow that a scene goes through, run `pnpm screenshots` and fix the scene in the same change.
- `apps/docs/src/content/docs/development/end-to-end-tests.md` describes the scenes, the targets, and what keeps the images the same from one run to the next.

### React `memo` components

- Always pass a named function to `memo()` instead of an anonymous arrow function (e.g. `memo(function MyComponent() { ... })` not `memo(() => { ... })`).
- This ensures memoized components are identifiable in React DevTools and error stack traces without needing a separate `displayName` assignment.

### MUI: prefer `styled` over `sx` and keep the underlying component name

- For non-trivial styling, prefer extracting a named `styled(Component)` declaration over inlining `sx={{ ... }}` in JSX. Reserve `sx` for one-off, dynamic, or prop-driven styles where extracting would obscure intent.
- Always include the underlying component's name as a suffix in the styled component's name so the underlying element is obvious at a glance: e.g. `styled(DialogContent)` → `HeaderDialogContent` (not `HeaderContent`), `styled(Stack)` → `ActionsStack` (not `ActionsRow`), `styled(Typography)` → `WarningTypography`.
- Place styled declarations near the top of the file (after imports) so they're easy to scan.
- When `styled(Component)` strips a polymorphic prop (most commonly `Typography`'s `component`), cast the result back to `typeof Component` and add a one-line comment explaining the cast — see the `as` rule above.
- Rationale: named styled components show up as themselves in React DevTools, eliminate repeated inline blocks, and let readers understand the rendered DOM without crawling through `sx` props.

### Landing: `styled` and server components

- `apps/landing` renders static content as server components. `styled()` only runs in client modules there: MUI's `styled` is `"use client"`, and emotion reads the theme from React context.
- Keep a content component on the server and put its styled declarations in a sibling `X.styled.tsx` that starts with `"use client"`. Mark the component itself `"use client"` only when it needs interactivity, or when it only renders its props (`SectionHeading`).
- From a server component, `sx` takes plain values only (no `theme => …` callbacks), and MUI's `component` prop takes `NextLink` from `features/common/NextLink` instead of `next/link`.

### Docs: `apps/docs`

- The user, self-hosting and development docs are the Markdown in `apps/docs/src/content/docs/`, built with Starlight and published to docs.oboku.me. Update them in the same change as the behaviour they document. On a user page, that is only a fact that the page must hold (see below).
- A page's title is its `title` frontmatter, and the body starts at `##`. A new page needs an entry in the `sidebar` of `apps/docs/astro.config.ts`.
- Link another page by its path on the site (`/guides/directives`), not by its file. The build fails on a broken internal link or anchor.
- A page that moves or is renamed gets no redirect from its old path, and a reworded heading needs no `{ #id }` to keep its old anchor. oboku is free, so readers update their own bookmarks.

### Docs: what the reader needs, not how oboku works

The user pages are every page outside `development/` and `self-hosting/`. A good screen explains itself. A user page repeats nothing the screen already shows, and says nothing about how oboku works inside. Text the reader can do nothing with makes the page longer and helps no one.

- **A user page holds what the reader cannot get from the screen**:
  - steps outside oboku, such as making a Koofr app password or allowing CORS on a server;
  - limits that the reader hits with no sign in the app, such as a sync that stops after 30 minutes;
  - results that the reader cannot see, such as which folder becomes a shelf, when a moved file gets a new book, or what oboku's server keeps;
  - how to fix a failure.
- **Leave out the rest**: when a screen loads its data again, the retries and timeouts that the app handles or reports, sessions, caches, the order of internal steps, the labels and states that a screen shows, the reasons behind a design, and how the app handles an error that it already shows.
- **Ask what the reader does differently after reading a line.** If the answer is nothing, delete the line. "An open folder loads its content again when you come back to oboku's tab, and every minute" is such a line: the folder shows its current content, which is what a reader expects.
- **Most behaviour changes need no change to a user page.** Update one only when the change alters one of the facts above.
- **Write a fact on one page and link to it** from the others. Do not copy a paragraph to each source page.
- The PR description, the code and its tests hold how a behaviour works. The `development/` pages explain internals on purpose, and the `self-hosting/` pages explain what an operator configures and secures, so this rule does not apply to them.

### React components: do not use `FC`

- Never use `React.FC`, `FC`, or `FunctionComponent` to type components. Treat that pattern as deprecated and do not add it in new code.
- Prefer explicit props types on the function instead, e.g. `function MyComponent(props: MyProps) { ... }` or `function MyComponent({ a, b }: MyProps) { ... }`, and rely on inferred return types (or annotate the return only when it genuinely helps).
- Rationale: `FC` is discouraged by current React and TypeScript practice (including implicit `children`, weaker inference, and unnecessary indirection).

### Pull requests

- Open a pull request for every branch you push, without waiting to be asked.

### Decision rule

- Default choice: the solution that best matches current repository patterns and reduces long-term fragmentation.
