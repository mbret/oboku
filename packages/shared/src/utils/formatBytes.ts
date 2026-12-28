const decimalByteUnits = [
  { unit: "gigabyte", bytesPerUnit: 1000 ** 3 },
  { unit: "megabyte", bytesPerUnit: 1000 ** 2 },
  { unit: "kilobyte", bytesPerUnit: 1000 },
]

/**
 * Format a byte count as a short human-readable string in `locales`, such as
 * "1.4 MB" in English and "1,4 Mo" in French.
 *
 * Accepts a `number` or a `string` because storage providers disagree on
 * the wire shape (Google Drive returns size as text, MS Graph / Synology
 * / Node `fs.Stats` return numbers — see {@link BookMetadata.size}).
 * Returns `undefined` for nullish, empty, non-numeric or negative inputs
 * so callers can render a fallback.
 *
 * Uses decimal units (1000-based) to match the conventions of the
 * surfaces oboku users see elsewhere: macOS Finder, iOS / Android
 * Storage screens, Google Drive, OneDrive, Dropbox, and the byte
 * counts reported by `navigator.storage.estimate()` and the cloud
 * providers we ingest metadata from. Use IEC units (KiB / MiB / GiB)
 * if a binary representation is ever needed.
 */
export function formatBytes(
  bytes: number | string | null | undefined,
  locales: string | string[],
): string | undefined {
  if (bytes === null || bytes === undefined || bytes === "") return undefined

  const value = typeof bytes === "string" ? Number(bytes) : bytes
  if (!Number.isFinite(value) || value < 0) return undefined

  const largestUnit = decimalByteUnits.find(
    ({ bytesPerUnit }) => value >= bytesPerUnit,
  )

  if (!largestUnit) {
    return new Intl.NumberFormat(locales, {
      style: "unit",
      unit: "byte",
      unitDisplay: "long",
    }).format(value)
  }

  return new Intl.NumberFormat(locales, {
    style: "unit",
    unit: largestUnit.unit,
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(value / largestUnit.bytesPerUnit)
}
