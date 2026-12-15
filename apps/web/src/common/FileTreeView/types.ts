export type TreeItem = {
  id: string
  parentId?: string
  type?: "file" | "folder"
  label: string
  fileType?: string
  canSelect?: boolean
  /** Its source did not find the item. A locations tree gives it no role. */
  isNotFound?: boolean
  etag?: string
  /** Set by lazy tree when loading children for this node */
  isLoading?: boolean
}

export type TreeNode = TreeItem & {
  children: TreeNode[]
}
