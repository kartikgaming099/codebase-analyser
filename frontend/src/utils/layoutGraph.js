import dagre from '@dagrejs/dagre'

const NODE_WIDTH = 190
const NODE_HEIGHT = 90
const H_GAP = 30
const V_GAP = 40
const HEADER_OFFSET = 50
const COLS = 2

function calcFolderSize(fileCount) {
    const rows = Math.ceil(fileCount / COLS)
    return {
        width: COLS * (NODE_WIDTH + H_GAP) + 30,
        height: HEADER_OFFSET + 20 + rows * (NODE_HEIGHT + V_GAP) + 30,
    }
}

export function applyLayout(nodes, edges) {
    const folders = nodes.filter(n => n.data?.isFolder)
    const fileNodes = nodes.filter(n => !n.data?.isFolder)

    // --- Step 1: group files by folder ---
    const byFolder = {}
    fileNodes.forEach(node => {
        const key = node.parentId || '__root__'
        if (!byFolder[key]) byFolder[key] = []
        byFolder[key].push(node)
    })

    // --- Step 2: use Dagre to position FOLDERS on canvas ---
    const g = new dagre.graphlib.Graph()
    g.setDefaultEdgeLabel(() => ({}))
    g.setGraph({
        rankdir: 'LR',   // left to right — frontend | backend | scripts
        ranksep: 100,
        nodesep: 60,
        marginx: 60,
        marginy: 60,
    })

    folders.forEach(folder => {
        const fileCount = (byFolder[folder.id] || []).length
        const size = calcFolderSize(fileCount)
        g.setNode(folder.id, { width: size.width, height: size.height })
    })

    // add folder-level edges (derived from cross-folder file edges)
    edges.forEach(edge => {
        const sourceFolder = edge.source.split('/')[0]
        const targetFolder = edge.target.split('/')[0]
        if (sourceFolder !== targetFolder &&
            folders.find(f => f.id === sourceFolder) &&
            folders.find(f => f.id === targetFolder)) {
            try {
                g.setEdge(sourceFolder, targetFolder)
            } catch (e) { }
        }
    })

    dagre.layout(g)

    // --- Step 3: apply Dagre positions to folders + recalc their sizes ---
    const updatedFolders = folders.map(folder => {
        const pos = g.node(folder.id)
        const fileCount = (byFolder[folder.id] || []).length
        const size = calcFolderSize(fileCount)
        return {
            ...folder,
            position: {
                x: pos ? pos.x - size.width / 2 : folder.position.x,
                y: pos ? pos.y - size.height / 2 : folder.position.y,
            },
            style: { ...folder.style, width: size.width, height: size.height },
        }
    })

    // --- Step 4: grid layout for files inside each folder ---
    const updatedFiles = []
    Object.entries(byFolder).forEach(([_folderId, children]) => {
        children.forEach((node, i) => {
            const col = i % COLS
            const row = Math.floor(i / COLS)
            updatedFiles.push({
                ...node,
                position: {
                    x: 30 + col * (NODE_WIDTH + H_GAP),
                    y: HEADER_OFFSET + 20 + row * (NODE_HEIGHT + V_GAP),
                }
            })
        })
    })

    const rootFiles = byFolder['__root__'] || []
    const rootStartY = 80  // below the toolbar area
    rootFiles.forEach((node, i) => {
        updatedFiles.push({
            ...node,
            position: {
                x: 60 + i * (NODE_WIDTH + H_GAP),
                y: rootStartY,
            }
        })
    })

    return [...updatedFolders, ...updatedFiles]
}