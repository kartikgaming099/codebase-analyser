const NODE_WIDTH = 170
const NODE_HEIGHT = 90
const H_GAP = 30
const V_GAP = 40
const HEADER_OFFSET = 50
const FOLDER_PADDING = 30
const MAX_ROW_WIDTH = 1600

function getColsForCount(count) {
  if (count <= 4) return 2
  if (count <= 12) return 3
  return 4
}

export function applyLayout(nodes, edges) {
  const childrenOf = {}
  nodes.forEach(n => {
    const key = n.parentId || '__root__'
    if (!childrenOf[key]) childrenOf[key] = []
    childrenOf[key].push(n)
  })

  const nodeById = {}
  nodes.forEach(n => { nodeById[n.id] = n })

  const positioned = {}

  // find which direct child folder of parentId contains nodeId
  function getDirectChildFolder(parentId, nodeId) {
    let current = nodeById[nodeId]
    if (!current) return null
    while (current.parentId && current.parentId !== parentId) {
      current = nodeById[current.parentId]
      if (!current) return null
    }
    return current.parentId === parentId && current.data?.isFolder ? current.id : null
  }

  // build adjacency between direct child folders of a given parent
  function buildChildFolderAdjacency(parentId, subfolders) {
    const adj = {}
    subfolders.forEach(f => { adj[f.id] = {} })

    edges.forEach(edge => {
      const srcChild = getDirectChildFolder(parentId, edge.source)
      const tgtChild = getDirectChildFolder(parentId, edge.target)
      if (srcChild && tgtChild && srcChild !== tgtChild) {
        adj[srcChild][tgtChild] = (adj[srcChild][tgtChild] || 0) + 1
        adj[tgtChild][srcChild] = (adj[tgtChild][srcChild] || 0) + 1
      }
    })
    return adj
  }

  // BFS ordering for a set of folders given their adjacency
  function bfsOrder(folders, adjacency) {
    if (folders.length === 0) return folders

    const totalConn = {}
    folders.forEach(f => {
      totalConn[f.id] = Object.values(adjacency[f.id] || {}).reduce((a, b) => a + b, 0)
    })

    const start = [...folders].sort(
      (a, b) => (totalConn[b.id] || 0) - (totalConn[a.id] || 0)
    )[0]

    const visited = new Set()
    const queue = [start]
    const ordered = []
    visited.add(start.id)

    while (queue.length > 0) {
      const current = queue.shift()
      ordered.push(current)

      const neighbors = Object.entries(adjacency[current.id] || {})
        .filter(([id]) => !visited.has(id))
        .sort(([, a], [, b]) => b - a)
        .map(([id]) => folders.find(f => f.id === id))
        .filter(Boolean)

      neighbors.forEach(n => {
        if (!visited.has(n.id)) {
          visited.add(n.id)
          queue.push(n)
        }
      })
    }

    // add unvisited (disconnected) folders at end
    folders.forEach(f => {
      if (!visited.has(f.id)) ordered.push(f)
    })

    return ordered
  }

  function layoutChildren(parentId) {
    const children = childrenOf[parentId] || []
    if (children.length === 0) return { width: 320, height: 180 }

    const subfolders = children.filter(c => c.data?.isFolder)
    const files = children.filter(c => !c.data?.isFolder)

    const COLS = getColsForCount(files.length)
    const SUBFOLDER_COLS = Math.ceil(Math.sqrt(subfolders.length)) || 1

    // sort subfolders by connection strength using BFS
    const subfoldersAdj = buildChildFolderAdjacency(parentId, subfolders)
    const orderedSubfolders = bfsOrder(subfolders, subfoldersAdj)

    let subCursorX = FOLDER_PADDING
    let subCursorY = HEADER_OFFSET + FOLDER_PADDING
    let subRowMaxHeight = 0
    let subColIndex = 0
    let subBlockWidth = 0

    orderedSubfolders.forEach(folder => {
      const size = layoutChildren(folder.id)

      if (subColIndex >= SUBFOLDER_COLS) {
        subCursorX = FOLDER_PADDING
        subCursorY += subRowMaxHeight + V_GAP
        subRowMaxHeight = 0
        subColIndex = 0
      }

      positioned[folder.id] = {
        ...folder,
        position: { x: subCursorX, y: subCursorY },
        style: { ...folder.style, width: size.width, height: size.height },
      }

      subCursorX += size.width + H_GAP
      subBlockWidth = Math.max(subBlockWidth, subCursorX)
      subRowMaxHeight = Math.max(subRowMaxHeight, size.height)
      subColIndex++
    })

    const fileStartY = subCursorY + subRowMaxHeight + (subfolders.length > 0 ? V_GAP : 0)

    files.forEach((file, i) => {
      const col = i % COLS
      const row = Math.floor(i / COLS)
      positioned[file.id] = {
        ...file,
        position: {
          x: FOLDER_PADDING + col * (NODE_WIDTH + H_GAP),
          y: fileStartY + row * (NODE_HEIGHT + V_GAP),
        }
      }
    })

    const fileRows = Math.ceil(files.length / COLS)
    const fileBlockHeight = fileRows > 0 ? fileRows * (NODE_HEIGHT + V_GAP) : 0
    const fileBlockWidth = COLS * (NODE_WIDTH + H_GAP) + FOLDER_PADDING * 2

    return {
      width: Math.max(subBlockWidth + FOLDER_PADDING, fileBlockWidth, 320),
      height: Math.max(fileStartY + fileBlockHeight + FOLDER_PADDING, 200),
    }
  }

  const rootNodes = childrenOf['__root__'] || []
  const rootFolders = rootNodes.filter(n => n.data?.isFolder)
  const rootFiles = rootNodes.filter(n => !n.data?.isFolder)

  // build root folder adjacency and BFS order
  const rootAdj = {}
  rootFolders.forEach(f => { rootAdj[f.id] = {} })

  edges.forEach(edge => {
    function getRootFor(nodeId) {
      let current = nodeById[nodeId]
      if (!current) return null
      while (current.parentId) {
        const parent = nodeById[current.parentId]
        if (!parent) break
        current = parent
      }
      return rootFolders.find(f => f.id === current.id) ? current.id : null
    }

    const srcRoot = getRootFor(edge.source)
    const tgtRoot = getRootFor(edge.target)
    if (srcRoot && tgtRoot && srcRoot !== tgtRoot) {
      rootAdj[srcRoot][tgtRoot] = (rootAdj[srcRoot][tgtRoot] || 0) + 1
      rootAdj[tgtRoot][srcRoot] = (rootAdj[tgtRoot][srcRoot] || 0) + 1
    }
  })

  const finalFolderOrder = bfsOrder(rootFolders, rootAdj)

  const rootSizes = {}
  finalFolderOrder.forEach(folder => {
    rootSizes[folder.id] = layoutChildren(folder.id)
  })

  const ROOT_FILE_SIZE = { width: NODE_WIDTH * 1.5, height: NODE_HEIGHT }

  const rootItems = [
    ...finalFolderOrder.map(f => ({ node: f, size: rootSizes[f.id], isFolder: true })),
    ...rootFiles.map(f => ({ node: f, size: ROOT_FILE_SIZE, isFolder: false })),
  ]

  let cursorX = 0
  let cursorY = 0
  let rowMaxHeight = 0

  rootItems.forEach(({ node, size, isFolder }) => {
    if (cursorX > 0 && cursorX + size.width > MAX_ROW_WIDTH) {
      cursorX = 0
      cursorY += rowMaxHeight + 80
      rowMaxHeight = 0
    }

    positioned[node.id] = {
      ...node,
      position: { x: cursorX, y: cursorY },
      ...(isFolder ? { style: { ...node.style, width: size.width, height: size.height } } : {}),
    }

    cursorX += size.width + 80
    rowMaxHeight = Math.max(rowMaxHeight, size.height)
  })

  return nodes.map(n => positioned[n.id] || n)
}