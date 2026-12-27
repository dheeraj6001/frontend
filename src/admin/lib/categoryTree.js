// Book and video categories form a tree. A category is stored as its full path ("Physics > Mechanics"), both in
// the category list and on each item, so the same name can sit under different parents.
// Backend: app/utils/category_tree.py, which uses the same separator.
export const SEP = ' > '

/** What a category tree is for. type: category_type of its rows; api: base of the items' endpoints. */
export const BOOKS_TREE = { type: 'ebooks', api: '/api/admin/ebooks', one: 'book', all: 'All books' }
export const VIDEOS_TREE = { type: 'videos', api: '/api/admin/videos', one: 'video', all: 'All videos' }

export const leafOf = (path) => path.split(SEP).at(-1)
export const parentOf = (path) => path.split(SEP).slice(0, -1).join(SEP)
export const joinPath = (parent, name) => (parent ? parent + SEP + name : name)
/** Is `path` the category `top` itself, or anywhere under it? */
export const isWithin = (path, top) => path === top || path.startsWith(top + SEP)

/** Trimmed name; throws when it can't be used as one level of the tree. */
export function cleanName(name) {
  const v = name.trim().replace(/\s+/g, ' ')
  if (!v) throw new Error('Enter a category name.')
  if (v.includes('>')) throw new Error('A category name can\'t contain ">". Choose a parent category instead.')
  return v
}

/**
 * paths + {path: items directly in it} -> top-level nodes { path, name, depth, count, children }, ready for TreeNav.
 * `count` includes the items of every sub-category. Parents missing from `paths` are filled in.
 */
export function buildTree(paths, counts = {}) {
  const nodes = new Map()
  const roots = []
  const add = (path) => {
    if (nodes.has(path)) return nodes.get(path)
    const parent = parentOf(path) && add(parentOf(path))
    const node = { id: path, path, title: path, fixed: path === 'Other', name: leafOf(path), depth: parent ? parent.depth + 1 : 0, count: 0, children: [] }
    nodes.set(path, node)
    ;(parent ? parent.children : roots).push(node)
    return node
  }
  paths.forEach(add)
  const finish = (list) => {
    // "Other" (no category) goes last.
    list.sort((a, b) => (a.path === 'Other') - (b.path === 'Other') || a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }))
    for (const n of list) {
      finish(n.children)
      n.count = (counts[n.path] || 0) + n.children.reduce((sum, c) => sum + c.count, 0)
    }
    return list
  }
  return finish(roots)
}

/** The tree as a list, each parent followed by its children. `closed`: paths whose children are left out. */
export const flatten = (nodes, closed) => nodes.flatMap((n) => [n, ...(closed?.has(n.path) ? [] : flatten(n.children, closed))])
