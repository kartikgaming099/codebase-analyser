# Codebase Analyser

An interactive tool that visualizes the structure of a codebase — files, folders, and the dependencies between them — as a draggable node graph, with an AI assistant that can explain individual files and answer questions about how they relate to the rest of the project.

Built as a GDSC project. Backend (Python/FastAPI) by Kartik Garg(EE), frontend (React/Vite) by Devansh Panjwani(EE).

---

## Features

- **Visualize any repo** — paste a public GitHub URL, or upload a local folder directly from your machine (via the browser's folder picker — nothing is read from your disk by the server).
- **Dependency graph** — files are shown as nodes, with edges drawn between files that import/depend on each other (Python, C/C++, JS/TS, including relative and **dynamic** `import()` statements).
- **Folder-aware layout** — folders are nested visually, with single-child folder chains automatically collapsed (e.g. `src/media/` instead of two separate nested boxes), and connected folders positioned closer together based on edge density.
- **AI chat per file** — click any file node to get an instant 3-sentence summary, then keep chatting about that specific file. The AI is scoped to the project: it can discuss the selected file, any file directly connected to it via the dependency graph, or any other file you mention by name (even with typos).
- **Token-conscious by design** — file content is only sent to the AI once per conversation thread; follow-up questions reuse conversation history instead of re-sending the file. Per-file chat is cached (and persisted across page reloads) so revisiting a file costs nothing.
- **Draggable canvas** — undo/redo node positions, lock/unlock dragging, toggle edge visibility, minimap with file-type color coding.

---

## Tech Stack

**Backend:** Python, FastAPI, Groq API (Llama 3.3 70B) for chat/summaries, `git` CLI for repo cloning.

**Frontend:** React, Vite, React Flow (graph rendering), custom force/BFS-based layout engine.

---

## Project Structure

```
codebase-analyser/
├── backend/
│   ├── main.py           # FastAPI app — routes, repo cloning/caching, AI chat & summary endpoints
│   ├── analyzer.py        # Walks a directory, builds the node/edge graph, parses imports
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── App.jsx                    # Main app shell, graph styling, edge toggle, undo/redo wiring
│   │   ├── components/
│   │   │   ├── FileNode.jsx           # File node rendering (extension icons, LOC badges)
│   │   │   ├── FolderNode.jsx         # Folder node rendering
│   │   │   ├── SidePanel.jsx          # AI chat panel (resizable, per-file threads)
│   │   │   ├── SearchBar.jsx          # GitHub URL input
│   │   │   ├── LocalFolderButton.jsx  # Local folder upload (webkitdirectory picker)
│   │   │   └── WelcomeScreen.jsx      # Shows Welcome screen
│   │   ├── hooks/
│   │   │   ├── useGraphData.js   # Fetches graph data, handles session persistence
│   │   │   └── useChat.js        # Per-file chat state, caching, sessionStorage persistence
│   │   └── utils/
│   │       └── layoutGraph.js    # Recursive folder layout + BFS-based connection clustering
│   └── vite.config.js
└── README.md
```

---

## How It Works

### 1. Loading a repo

**Git URL:** the backend clones the repo (shallow, depth 1) into a server-managed temp cache directory. Re-submitting the same URL pulls latest changes instead of re-cloning. Only one repo is cached at a time — loading a new one clears the previous cache.

**Local folder:** the frontend reads files directly from the user's machine via the browser's folder picker (`<input webkitdirectory>`), filters out irrelevant folders (`node_modules`, `.git`, `dist`, etc.) before upload, then sends the remaining files to `/api/upload-folder`. The backend saves them into its own server-generated session folder — it never accepts or scans an arbitrary path supplied by the client, which closes off local file disclosure as an attack surface.

### 2. Building the graph

`analyzer.py` walks the resolved directory once. Every file becomes a node (any extension — images, configs, anything). Edges are only built between recognized source files (`.py`, `.c`, `.cpp`, `.h`, `.js`, `.jsx`, `.ts`, `.tsx`), by scanning for `import`, `from`, `#include`, and dynamic `import()` statements and resolving them to other files in the same scan. Folder nodes are generated from the file paths, with single-child folder chains merged into one combined label.

### 3. Visualizing

The frontend lays out folders and files in a nested grid (`layoutGraph.js`), clustering sibling folders by how many edges connect them (closer together if more interlinked), then renders everything via React Flow with hover-based edge highlighting and drag/undo support.

### 4. Chatting with a file

Clicking a node opens (or restores, if cached) a conversation scoped to that file. The first message includes the file's full content, the content of any directly-connected files (via the graph's edges), and a lightweight file-path tree of the rest of the project for context. Every message after that reuses prior conversation history instead of resending file content, keeping token usage low. If you ask about a file by name — even one not directly connected, even with a typo — the backend fuzzy-matches it against the project tree and fetches it on demand.

---

## Running Locally

### Backend
```bash
cd backend
pip install -r requirements.txt
# create a .env file with: GROQ_API_KEY=your_key_here
uvicorn main:app --reload
```

### Frontend
```bash
cd frontend
npm install
npm run dev
```

The backend runs on `http://127.0.0.1:8000`, frontend on Vite's default dev port 'http://localhost:5173'. CORS is open (`*`) for local development.

---

## Security Notes

- Local path scanning is restricted to paths the server itself created (via clone or upload) — arbitrary client-supplied filesystem paths are rejected (`403`), preventing local file disclosure.
- Uploaded files are sanitized against path traversal (`..` segments stripped) and capped by count/size to prevent abuse.
- The AI chat endpoint validates that any requested file path stays within the resolved codebase root before reading it.

---

## Known Limitations

- Import resolution only handles relative imports (`./`, `../`) for JS/TS — bare/aliased imports (e.g. `@/components/x`) aren't tracked.
- Local-folder upload currently targets Chromium-based browsers (`webkitdirectory`); no fallback yet for browsers without directory-picker support.
- GitHub `tree/branch/subpath` URLs (e.g. linking to a specific subfolder) aren't yet parsed — only full repo URLs are supported.
