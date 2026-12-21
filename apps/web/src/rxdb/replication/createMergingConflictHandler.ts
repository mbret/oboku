import {
  defaultConflictHandler,
  type RxConflictHandler,
  type WithDeleted,
} from "rxdb"
import { deepEqual } from "rxdb/plugins/utils"

export type Versions<Value> = {
  /** What the device last knew of CouchDB's version when it made its edit. */
  base: Value
  server: Value
  device: Value
}

type MergeValues<Value> = (versions: Versions<Value>) => Value

type MergeRules<Doc> = {
  /** How to merge a field that differs, instead of {@link mergeValue}. */
  fields?: {
    [Field in keyof WithDeleted<Doc>]?: MergeValues<WithDeleted<Doc>[Field]>
  }
  /** Merges the fields that only make sense together. */
  group?: (versions: Versions<WithDeleted<Doc>>) => Partial<WithDeleted<Doc>>
}

const takeServer = <Value>({ server }: Versions<Value>) => server

/** @param mergeChanges decides when both versions changed the value. */
export const mergeValue = <Value>(
  versions: Versions<Value>,
  mergeChanges: MergeValues<Value> = takeServer,
): Value => {
  const { base, server, device } = versions

  if (deepEqual(base, device)) return server
  if (deepEqual(base, server)) return device

  return mergeChanges(versions)
}

const keepRemoval = <Item>({ server, device }: Versions<Item | undefined>) =>
  device === undefined ? undefined : server

/**
 * Merges the items that each version added, changed and removed. When both
 * changed an item, a removal wins, then CouchDB's change.
 */
export const mergeListBy =
  <Item>(toKey: (item: Item) => string) =>
  (versions: Versions<ReadonlyArray<Item> | null | undefined>): Item[] => {
    const toItemsByKey = (items: ReadonlyArray<Item> | null | undefined) =>
      new Map((items ?? []).map((item) => [toKey(item), item]))
    const base = toItemsByKey(versions.base)
    const server = toItemsByKey(versions.server)
    const device = toItemsByKey(versions.device)
    const keys = new Set([...server.keys(), ...device.keys()])

    return Array.from(keys).flatMap(function mergeItem(key) {
      const item = mergeValue(
        {
          base: base.get(key),
          server: server.get(key),
          device: device.get(key),
        },
        keepRemoval,
      )

      return item === undefined ? [] : [item]
    })
  }

export const mergeIds = mergeListBy((id: string) => id)

const toTime = (date: string | null | undefined) =>
  date ? new Date(date).getTime() : Number.NEGATIVE_INFINITY

export const isLaterDate = (
  date: string | null | undefined,
  otherDate: string | null | undefined,
) => toTime(date) > toTime(otherDate)

export const takeLaterDate = <Value extends string | null | undefined>({
  server,
  device,
}: Versions<Value>) => (isLaterDate(device, server) ? device : server)

/**
 * The server sets "fetching" itself when it starts a refresh. A device's late
 * "fetching" would mark a refresh that the server has already ended.
 */
export const mergeRefreshStatus = <Status extends string | null | undefined>(
  versions: Versions<Status>,
) => (versions.device === "fetching" ? versions.server : mergeValue(versions))

/**
 * Merges a device's edit with CouchDB's version, field by field. A deletion
 * wins over an edit. Without the version that the device started from,
 * CouchDB's version stays.
 */
export const createMergingConflictHandler = <Doc extends object>({
  fields,
  group,
}: MergeRules<Doc> = {}): RxConflictHandler<Doc> => ({
  isEqual: defaultConflictHandler.isEqual,
  resolve: async function mergeDeviceEdit({
    assumedMasterState: base,
    realMasterState: server,
    newDocumentState: device,
  }) {
    // The push reads a deleted document without its content.
    if (server._deleted) return { ...device, _deleted: true }
    if (!base) return server

    type Version = WithDeleted<Doc>

    const mergeField = <Field extends keyof Version>(field: Field) => {
      const versions = {
        base: base[field],
        server: server[field],
        device: device[field],
      }
      const mergeByRule = fields?.[field]
      const isSameOnBothSides = deepEqual(versions.server, versions.device)

      return mergeByRule && !isSameOnBothSides
        ? mergeByRule(versions)
        : mergeValue(versions)
    }

    const fieldNames = new Set(
      [base, server, device].flatMap(
        // `Object.keys` types the keys as `string`; they are the fields of `Doc`.
        (version) => Object.keys(version) as (keyof Version)[],
      ),
    )
    const mergedFields = Array.from(fieldNames, function toEntry(field) {
      return [field, mergeField(field)] as const
    })
    const merged = {
      ...Object.fromEntries(mergedFields),
      ...group?.({ base, server, device }),
    }
    const definedFields = Object.entries(merged).filter(function isDefined([
      ,
      value,
    ]) {
      return value !== undefined
    })

    // `Object.fromEntries` loses the type of each field. Each value comes from
    // the same field of a version, or from the rule of that field.
    return Object.fromEntries(definedFields) as Version
  },
})
