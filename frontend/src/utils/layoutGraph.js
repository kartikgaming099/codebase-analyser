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
        if (children.length === 0) return { width: 300, height: 150 }

        const subfolders = children.filter(c => c.data?.isFolder)
        const files = children.filter(c => !c.data?.isFolder)

        let cursorY = HEADER_OFFSET + FOLDER_PADDING
        let maxWidth = 0

        subfolders.forEach(folder => {
            const size = layoutChildren(folder.id)
            positioned[folder.id] = {
                ...folder,
                position: { x: FOLDER_PADDING, y: cursorY },
                style: { ...folder.style, width: size.width, height: size.height },
            }
            cursorY += size.height + V_GAP
            maxWidth = Math.max(maxWidth, size.width + FOLDER_PADDING * 2)
        })

        const fileStartY = cursorY
        const COLS = getColsForCount(files.length)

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
        const totalHeight = fileStartY + fileBlockHeight + FOLDER_PADDING
        const fileBlockWidth = COLS * (NODE_WIDTH + H_GAP) + FOLDER_PADDING * 2

        return {
            width: Math.max(maxWidth, fileBlockWidth, 320),
            height: Math.max(totalHeight, 200),
        }
    }

    const rootNodes = childrenOf['__root__'] || []
    const rootFolders = rootNodes.filter(n => n.data?.isFolder)
    const rootFiles = rootNodes.filter(n => !n.data?.isFolder)

    // size every root folder first (recursive, innermost out)
    const rootSizes = {}
    rootFolders.forEach(folder => {
        rootSizes[folder.id] = layoutChildren(folder.id)
    })

    // place root folders in a FIXED-COLUMN grid (side by side, wraps after N per row)
    // place root folders in a wrapping grid based on actual width used, not fixed count
    const MAX_ROW_WIDTH = 2400
    let cursorX = 0
    let cursorY = 0
    let rowMaxHeight = 0

    rootFolders.forEach(folder => {
        const size = rootSizes[folder.id]

        if (cursorX > 0 && cursorX + size.width > MAX_ROW_WIDTH) {
            cursorX = 0
            cursorY += rowMaxHeight + 80
            rowMaxHeight = 0
        }

        positioned[folder.id] = {
            ...folder,
            position: { x: cursorX, y: cursorY },
            style: { ...folder.style, width: size.width, height: size.height },
        }

        cursorX += size.width + 80
        rowMaxHeight = Math.max(rowMaxHeight, size.height)
    })

    // root-level loose files (e.g. README.md) — own row above everything
    const rootFileY = -200
    rootFiles.forEach((file, i) => {
        positioned[file.id] = {
            ...file,
            position: { x: 60 + i * (NODE_WIDTH + H_GAP), y: rootFileY },
        }
    })

    return nodes.map(n => positioned[n.id] || n)
}