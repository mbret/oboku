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
   * It only groups items of its source, such as My Drive: it is no item, so it
   * cannot be picked and stores no directive. A locations tree shows it as a
   * folder that is not a shelf, which the user cannot change.
   */
  isGroup?: boolean
  etag?: string
  /** Set by lazy tree when loading children for this node */
  isLoading?: boolean
}

export type TreeNode = TreeItem & {
  children: TreeNode[]
}
