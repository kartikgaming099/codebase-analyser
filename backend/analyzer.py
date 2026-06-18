import os
import re

def normalize_path(path):
    return path.replace("\\", "/")

CODE_EXTENSIONS = (".py", ".c", ".cpp", ".h", ".js", ".jsx", ".ts", ".tsx", ".css", ".html", ".json")

def analyze_directory(path):
    nodes = []
    edges = []
    edge_counter = 0
    file_data = []

    for root, dirs, files in os.walk(path):
        dirs[:] = [d for d in dirs if d not in [
            'venv', '__pycache__', '.git', 'node_modules',
            '.venv', 'env', 'dist', 'build', '.next'
        ]]
        for file in files:
            if file.endswith(CODE_EXTENSIONS):
                full_path = os.path.join(root, file)
                relative_path = normalize_path(os.path.relpath(full_path, path))
                file_data.append((relative_path, full_path, file))

    root_name = os.path.basename(os.path.normpath(path)) or "root"

    # --- Build full folder tree (every intermediate directory) ---
    all_folders = {}
    folder_parent = {}

    for relative_path, _, _ in file_data:
        parts = relative_path.split("/")
        if len(parts) > 1:
            for depth in range(1, len(parts)):
                fp = "/".join(parts[:depth])
                if fp not in all_folders:
                    parent = "/".join(parts[:depth - 1]) if depth > 1 else root_name
                    folder_parent[fp] = parent
                    all_folders[fp] = 0

    # --- Count direct children (files + subfolders) per folder, for sizing ---
    direct_child_count = {root_name: 0}
    for folder_id, parent in folder_parent.items():
        direct_child_count[parent] = direct_child_count.get(parent, 0) + 1
    for relative_path, _, _ in file_data:
        parts = relative_path.split("/")
        key = "/".join(parts[:-1]) if len(parts) > 1 else root_name
        direct_child_count[key] = direct_child_count.get(key, 0) + 1

    # --- Root folder node (the synthetic outer cover) ---
    root_count = direct_child_count.get(root_name, 0)
    root_rows = (root_count + 1) // 2
    nodes.append({
        "id": root_name,
        "data": {"label": root_name + "/", "loc": 0, "path": root_name, "isFolder": True},
        "position": {"x": 0, "y": 0},
        "style": {"width": 900, "height": max(400, 100 + root_rows * 160)},
        "type": "folderNode"
    })

    # --- Folder nodes (sorted so parents are created before children) ---
    for folder_id in sorted(all_folders.keys(), key=lambda f: f.count("/")):
        count = direct_child_count.get(folder_id, 0)
        rows = (count + 1) // 2
        label = folder_id.split("/")[-1] + "/"
        parent = folder_parent.get(folder_id, root_name)

        nodes.append({
            "id": folder_id,
            "data": {"label": label, "loc": 0, "path": folder_id, "isFolder": True},
            "position": {"x": 0, "y": 0},
            "style": {"width": 560, "height": max(300, 100 + rows * 160)},
            "type": "folderNode",
            "parentId": parent,
            "extent": "parent"
        })

    # --- File nodes ---
    for relative_path, full_path, file in file_data:
        try:
            with open(full_path, "r", encoding="utf-8", errors="ignore") as f:
                loc = len(f.readlines())
        except Exception:
            loc = 0

        parts = relative_path.split("/")
        parent = "/".join(parts[:-1]) if len(parts) > 1 else root_name
        nodes.append({
            "id": relative_path,
            "data": {"label": file, "loc": loc, "path": relative_path},
            "position": {"x": 0, "y": 0},
            "parentId": parent,
            "extent": "parent"
        })

    # --- Build module lookup for import resolution ---
    known_modules = {}
    for relative_path, _, file in file_data:
        module_name = re.sub(r'\.(py|c|cpp|h|js|jsx|ts|tsx)$', '', file)
        known_modules[module_name] = relative_path
        dotted = normalize_path(relative_path).replace("/", ".")
        dotted = re.sub(r'\.(py|js|jsx|ts|tsx)$', '', dotted)
        known_modules[dotted] = relative_path

    known_paths = {normalize_path(rp) for rp, _, _ in file_data}
    seen_edges = set()

    # --- Parse imports / includes and build edges ---
    for relative_path, full_path, _ in file_data:
        try:
            with open(full_path, "r", encoding="utf-8", errors="ignore") as f:
                lines = f.readlines()
        except Exception:
            continue

        for line in lines:
            line = line.strip()
            target_path = None

            if line.startswith("import "):
                parts = line.split()
                if len(parts) > 1:
                    module = parts[1].split(",")[0]
                    target_path = known_modules.get(module)

            elif line.startswith("from "):
                parts = line.split()
                if len(parts) > 1:
                    module = parts[1].lstrip(".")
                    target_path = known_modules.get(module)

            elif "import" in line and "from" in line:
                match = re.search(r'from\s+[\'"](\.{1,2}/[^\'"]+)[\'"]', line)
                if match:
                    imported = match.group(1)
                    base_dir = "/".join(relative_path.split("/")[:-1])
                    resolved = normalize_path(os.path.normpath(os.path.join(base_dir, imported)))
                    for ext in ("", ".js", ".jsx", ".ts", ".tsx"):
                        candidate = resolved + ext
                        if candidate in known_paths:
                            target_path = candidate
                            break

            elif line.startswith("#include"):
                match = re.search(r'#include\s+"([^"]+)"', line)
                if match:
                    included = normalize_path(match.group(1))
                    for kp in known_paths:
                        if kp.endswith(included):
                            target_path = kp
                            break

            if target_path and target_path != relative_path and target_path in known_paths:
                key = (relative_path, target_path)
                if key not in seen_edges:
                    seen_edges.add(key)
                    edge_counter += 1
                    edges.append({"id": f"e{edge_counter}", "source": relative_path, "target": target_path})

    return {"nodes": nodes, "edges": edges}