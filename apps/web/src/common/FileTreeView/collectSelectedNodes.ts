import type { TreeNode } from "./types"

/** The loaded nodes whose id is in `selectedIds`, in the order of the tree. */
export function collectSelectedNodes(
  items: TreeNode[],
  selectedIds: ReadonlyArray<string>,
): TreeNode[] {
  const set = new Set(selectedIds)
  const out: TreeNode[] = []
  for (const item of items) {
    if (set.has(item.id)) out.push(item)
    if (item.children?.length) {
      out.push(...collectSelectedNodes(item.children, selectedIds))
    }
  }
  return out
}
