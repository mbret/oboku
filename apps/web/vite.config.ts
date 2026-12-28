import { defineConfig } from "vite"
import { VitePWA } from "vite-plugin-pwa"
import react, { reactCompilerPreset } from "@vitejs/plugin-react"
import babel from "@rolldown/plugin-babel"
import { lingui } from "@lingui/vite-plugin"
import svgr from "vite-plugin-svgr"
import { viteStaticCopy } from "vite-plugin-static-copy"
import replace from "@rollup/plugin-replace"
import path from "node:path"
import { readFileSync } from "node:fs"
import { getAuthCallbackRollupInput } from "./src/integrations/plugins/common/authCallbackEntrypoints.shared.ts"

const productVersion = JSON.parse(
  readFileSync(path.resolve(import.meta.dirname, "../../package.json"), "utf8"),
).version

const commitSha = [
  process.env.GITHUB_SHA,
  process.env.VERCEL_GIT_COMMIT_SHA,
].find(function isNonEmptySha(sha) {
  return !!sha
})

const buildId = commitSha?.slice(0, 7) ?? productVersion

const manualChunkGroups = [
  ["dropbox", ["dropbox"]],
  ["zipjs", ["@zip.js/zip.js"]],
  ["xmldoc", ["xmldoc"]],
  ["firebase", ["firebase/app", "firebase/analytics"]],
  ["prosereader", ["@prose-reader/core"]],
  ["prosereadershared", ["@prose-reader/shared"]],
  ["rxjsoperators", ["rxjs/operators"]],
  ["rxjs", ["rxjs"]],
  // used by chakra -> ark
  ["zod", ["zod"]],
  ["dexie", ["dexie"]],
  ["tanstack", ["@tanstack/query-core"]],
] as const

const getManualChunkName = (id: string) => {
  const normalizedId = id.replaceAll("\\", "/")

  for (const [chunkName, packageNames] of manualChunkGroups) {
    for (const packageName of packageNames) {
      if (normalizedId.includes(`/node_modules/${packageName}/`)) {
        return chunkName
      }
    }
  }

  return undefined
}

export default defineConfig(({ command, mode }) => ({
  define: {
    __APP_VERSION__: JSON.stringify(productVersion),
    __BUILD_ID__: JSON.stringify(buildId),
  },
  build: {
    // Keep source maps in production for error logging (stack traces). Excluded from PWA precache via globIgnores.
    sourcemap: true,
    minify: mode !== "development",
    emptyOutDir: true,
    assetsInlineLimit: 0,
    rollupOptions: {
      input: {
        main: "index.html",
        ...getAuthCallbackRollupInput(),
      },
      output: {
        manualChunks(id) {
          return getManualChunkName(id)
        },
      },
    },
  },
  optimizeDeps: {
    /**
     * Vite 8 / rolldown has CJS interop issues where MUI's nested @mui/system
     * (.mjs) imports `prop-types` as a default export, but prop-types is CJS
     * and gets served raw via /@fs/, breaking the default export.
     *
     * See: https://github.com/vitejs/vite/issues/21850
     */
    include: ["prop-types", "react-is", "hoist-non-react-statics"],
    rolldownOptions: {
      transform: {
        // Node.js global to browser globalThis
        // fix sax on browser
        define: {
          global: "globalThis",
        },
      },
    },
  },
  server: {
    proxy: {
      "/api": {
        target: "http://localhost:3001",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ""),
      },
    },
  },
  /**
   * require('events') uses package events which is a web polyfill
   */
  resolve: {
    /**
     * Resolve internal @oboku/* packages to their TypeScript sources (via the
     * "source" export condition) instead of dist. Gives HMR on package edits
     * and removes the need to pre-build them for the web app. The API uses
     * NodeNext resolution and does not request this condition, so it keeps
     * resolving to the compiled dist output.
     *
     * The trailing conditions re-add Vite's defaults, which are otherwise
     * replaced when this option is set.
     */
    conditions: ["source", "module", "browser", "development|production"],
    alias: {
      stream: path.resolve(import.meta.dirname, "./stream-shim.js"),
    },
  },
  plugins: [
    VitePWA({
      base: "/",
      minify: false,
      injectRegister: false,
      strategies: "injectManifest",
      injectManifest: {
        rollupFormat: "iife",
        rollupOptions: {
          onwarn(warning, defaultHandler) {
            /**
             * `@zip.js/zip.js` (2.8.34) reads `import.meta.url` in
             * `lib/zip-core-base.js`, which every entry point of the library
             * loads, to seed the base URI it resolves `workerScripts` against.
             * We configure no `workerScripts` and the read is already wrapped
             * in a `try`/`catch` upstream, so the empty object rolldown
             * substitutes here is correct. Any other module's `import.meta`
             * still gets reported.
             */
            const isZipJsEmptyImportMeta =
              warning.code === "EMPTY_IMPORT_META" &&
              warning.id?.replaceAll("\\", "/").includes("/@zip.js/zip.js/")

            if (isZipJsEmptyImportMeta) return

            defaultHandler(warning)
          },
        },
        // globPatterns: ["**\/*.{js,css,html,js.mem,ico,json}"],
        // we need to pre-cache the entire assets as the app is fully offline
        globPatterns: ["**/*"],
        globIgnores: [
          "**/node_modules/**/*",
          // Exclude source maps from precache (not needed offline; main bundle map is ~21 MB)
          "**/*.js.map",
          "**/*.css.map",
          // The browser fetches them from the network to show an install dialog
          "**/manifest-screenshots/**",
        ],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024, // 4 MiB; includes the AVIF encoder WASM
      },
      srcDir: "src",
      filename: "service-worker.ts",
      ...(mode === "development" && {
        devOptions: {
          enabled: true,
        },
      }),
    }),
    lingui({
      macroTransform: true,
      configPath: path.resolve(import.meta.dirname, "lingui.config.ts"),
    }),
    react({}),
    babel({
      presets: [
        reactCompilerPreset({
          panicThreshold: command === "build" ? "all_errors" : "none",
        }),
      ],
    }),
    svgr({}),
    /**
     * pdf.js decodes the JBIG2, CCITT fax and JPEG 2000 images of scanned
     * PDFs only with the decoders it loads from its `wasmUrl`. They must come
     * from the installed `pdfjs-dist`, whose version they match.
     */
    viteStaticCopy({
      targets: [
        {
          src: "node_modules/pdfjs-dist/wasm/*",
          dest: "pdfjs-dist/wasm",
          rename: { stripBase: true },
        },
      ],
    }),
    replace({
      // fix for util/util.js
      "process.env.NODE_DEBUG": false,
      preventAssignment: true,
    }),
  ],
}))
