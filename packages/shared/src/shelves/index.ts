export * from "./computedMetadata"

export const getShelfCoverKey = (userNameHex: string, shelfId: string) => {
  return `collection-${userNameHex}-${shelfId}`
}
