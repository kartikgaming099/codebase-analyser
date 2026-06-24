const NODE_WIDTH = 190
const NODE_HEIGHT = 90
const H_GAP = 30
const V_GAP = 40
const HEADER_OFFSET = 50
const FOLDER_PADDING = 30
const FOLDERS_PER_ROW = 3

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

    const positioned = {}

    function layoutChildren(parentId) {
        const children = childrenOf[parentId] || []
        if (children.length === 0) return { width: 320, height: 180 }

        const subfolders = children.filter(c => c.data?.isFolder)
        const files = children.filter(c => !c.data?.isFolder)

        const COLS = getColsForCount(files.length)
        const SUBFOLDER_COLS = Math.ceil(Math.sqrt(subfolders.length)) || 1

        // layout subfolders in a grid (not just vertical stack)
        let subCursorX = FOLDER_PADDING
        let subCursorY = HEADER_OFFSET + FOLDER_PADDING
        let subRowMaxHeight = 0
        let subColIndex = 0
        let subBlockWidth = 0
        let subBlockHeight = 0

        subfolders.forEach(folder => {
            const size = layoutChildren(folder.id)

            if (subColIndex >= SUBFOLDER_COLS) {
                subCursorX = FOLDER_PADDING
                subCursorY += subRowMaxHeight + V_GAP
                subBlockHeight += subRowMaxHeight + V_GAP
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

        if (subfolders.length > 0) {
            subBlockHeight += subRowMaxHeight + V_GAP
        }

        // files grid below subfolders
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

        // count cross-folder connections between root folders
    function getRootFolder(nodeId) {
        const node = nodes.find(n => n.id === nodeId)
        if (!node) return nodeId
        if (!node.parentId) return node.id
        // walk up to find the root-level folder
        let current = node
        while (current.parentId) {
            current = nodes.find(n => n.id === current.parentId) || current
            if (!current.parentId) return current.id
        }
        return current.id
    }

    const connectionCount = {}
    edges.forEach(edge => {
        const srcRoot = getRootFolder(edge.source)
        const tgtRoot = getRootFolder(edge.target)
        if (srcRoot !== tgtRoot) {
            const key = [srcRoot, tgtRoot].sort().join('--')
            connectionCount[key] = (connectionCount[key] || 0) + 1
        }
    })

    // sort root folders so highly connected ones end up adjacent
    // simple approach: sort by total connections descending
    const folderConnectionTotals = {}
    rootFolders.forEach(f => {
        folderConnectionTotals[f.id] = Object.entries(connectionCount)
            .filter(([key]) => key.includes(f.id))
            .reduce((sum, [, count]) => sum + count, 0)
    })

    const sortedRootFolders = [...rootFolders].sort(
        (a, b) => (folderConnectionTotals[b.id] || 0) - (folderConnectionTotals[a.id] || 0)
    )


    // size every root folder first (recursive, innermost out)
    const rootSizes = {}
    sortedRootFolders.forEach(folder => {
        rootSizes[folder.id] = layoutChildren(folder.id)
    })

    // treat root FILES as small fixed-size "items" alongside folders
    const ROOT_FILE_SIZE = { width: NODE_WIDTH * 1.5, height: NODE_HEIGHT }

    // combine folders + files into one list, folders first then files
    // (or interleave however you like — folders-first looks cleaner)
    const rootItems = [
        ...rootFolders.map(f => ({ node: f, size: rootSizes[f.id], isFolder: true })),
        ...rootFiles.map(f => ({ node: f, size: ROOT_FILE_SIZE, isFolder: false })),
    ]

    // place them together in ONE wrapping grid, files align to folder top edge
    const MAX_ROW_WIDTH = 2400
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