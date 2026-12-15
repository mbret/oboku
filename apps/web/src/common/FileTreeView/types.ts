export type TreeItem = {
  id: string
  parentId?: string
  type?: "file" | "folder"
  label: string
  fileType?: string
  canSelect?: boolean
  /** Its source did not find the item. A locations tree gives it no role. */
  isNotFound?: boolean
  /**
   * It only groups items of its source, such as My Drive. It cannot be picked.
   * A locations tree gives it no role, and its children are at the top of the
   * library.
   */
  isGroup?: boolean
  etag?: string
  /** Set by lazy tree when loading children for this node */
  isLoading?: boolean
}

export type TreeNode = TreeItem & {
  children: TreeNode[]
}
