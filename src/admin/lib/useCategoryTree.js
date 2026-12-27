import { useApi } from '../api/useApi'
import { buildTree, flatten, isWithin } from './categoryTree'
import { truthyStatus, withIds } from './format'

/**
 * The categories of a kind (BOOKS_TREE, VIDEOS_TREE): the rows kept for it plus every category already on an item.
 * source 'shared' (books only): the store's own categories.
 *   tree   nodes, see buildTree     flat  the same nodes as a list, parents first
 *   names  paths to offer in pick lists: without the ones switched off (or under one that is)
 *   rows   path -> row of the category list
 */
export function useCategoryTree(kind, { source, enabled = true } = {}) {
  const managed = useApi(enabled ? '/api/admin/misc/category/' : null, { category_type: kind.type })
  const used = useApi(enabled ? `${kind.api}/categories` : null, { source })
  const counts = used.stale?.counts ?? {}
  const rows = Object.fromEntries((source !== 'shared' ? withIds(managed.stale?.results) : []).map((r) => [String(r.title || '').trim(), r]).filter(([path]) => path))
  const off = Object.keys(rows).filter((p) => !truthyStatus(rows[p].status))
  const flat = flatten(buildTree([...Object.keys(rows), ...Object.keys(counts)], counts))
  const names = flat.filter((n) => n.count > 0 || !off.some((p) => isWithin(n.path, p))).map((n) => n.path)
  return {
    names,
    tree: buildTree(names, counts),
    flat,
    rows,
    ready: !!managed.stale && !!used.stale,
    res: managed,
    reload: () => {
      managed.reload()
      used.reload()
    },
  }
}
