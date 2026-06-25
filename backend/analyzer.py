import os
import re

def normalize_path(path):
    return path.replace("\\", "/")

PARSEABLE_EXTENSIONS = (".py", ".c", ".cpp", ".h", ".js", ".jsx", ".ts", ".tsx")
SKIP_DIRS = ['venv', '__pycache__', '.git', 'node_modules', '.venv', 'env', 'dist', 'build', '.next']

def analyze_directory(path, display_name=None):
    nodes = []
    edges = []
    edge_counter = 0
    file_data = []  # ALL files, any extension

    for root, dirs, files in os.walk(path):
        dirs[:] = [d for d in dirs if d not in SKIP_DIRS]
        for file in files:
            full_path = os.path.join(root, file)
            relative_path = normalize_path(os.path.relpath(full_path, path))
            file_data.append((relative_path, full_path, file))

    root_name = display_name or (os.path.basename(os.path.normpath(path)) or "root")

    all_folders = {}
    folder_parent = {}
    folder_children = {}  # folder_id -> list of child folder ids

    for relative_path, _, _ in file_data:
        parts = relative_path.split("/")
        if len(parts) > 1:
            for depth in range(1, len(parts)):
                fp = "/".join(parts[:depth])
                if fp not in all_folders:
                    parent = "/".join(parts[:depth - 1]) if depth > 1 else root_name
                    folder_parent[fp] = parent
                    all_folders[fp] = 0
                    folder_children.setdefault(parent, []).append(fp)

    direct_child_count = {root_name: 0}
    direct_file_count = {}  # folder_id -> count of FILES directly inside (not subfolders)
    for folder_id, parent in folder_parent.items():
        direct_child_count[parent] = direct_child_count.get(parent, 0) + 1
    for relative_path, _, _ in file_data:
        parts = relative_path.split("/")
        key = "/".join(parts[:-1]) if len(parts) > 1 else root_name
        direct_child_count[key] = direct_child_count.get(key, 0) + 1
        direct_file_count[key] = direct_file_count.get(key, 0) + 1

    # --- (b) Folder chain clubbing ---
    # A folder is "absorbed" if it has exactly one child folder, no files
    # directly inside it, and isn't the root. Absorbed folders don't get
    # their own node; they're merged into the label of the first
    # non-absorbed descendant in their chain (e.g. src/media/ instead of
    # src/ -> media/ as two separate boxes).
    def is_absorbed(folder_id):
        if folder_id == root_name:
            return False
        children = folder_children.get(folder_id, [])
        return len(children) == 1 and direct_file_count.get(folder_id, 0) == 0

    def folder_name(folder_id):
        return folder_id.split("/")[-1]

    # surviving_folders: folder_id -> (combined_label, new_parent_id)
    surviving_folders = {}
    for folder_id in all_folders:
        if is_absorbed(folder_id):
            continue  # merged away, no node of its own

        ancestors = []
        current_parent = folder_parent.get(folder_id)
        while current_parent in all_folders and is_absorbed(current_parent):
            ancestors.append(current_parent)
            current_parent = folder_parent.get(current_parent)

        combined_label = "/".join([folder_name(a) for a in reversed(ancestors)] + [folder_name(folder_id)])
        new_parent = current_parent if current_parent else root_name
        surviving_folders[folder_id] = (combined_label, new_parent)

    root_count = direct_child_count.get(root_name, 0)
    root_rows = (root_count + 1) // 2
    nodes.append({
        "id": root_name,
        "data": {"label": root_name + "/", "loc": 0, "path": root_name, "isFolder": True},
        "position": {"x": 0, "y": 0},
        "style": {"width": 900, "height": max(400, 100 + root_rows * 160)},
        "type": "folderNode"
    })

    for folder_id in sorted(surviving_folders.keys(), key=lambda f: f.count("/")):
        combined_label, new_parent = surviving_folders[folder_id]
        count = direct_child_count.get(folder_id, 0)
        rows = (count + 1) // 2

        nodes.append({
            "id": folder_id,
            "data": {"label": combined_label + "/", "loc": 0, "path": folder_id, "isFolder": True},
            "position": {"x": 0, "y": 0},
            "style": {"width": 560, "height": max(300, 100 + rows * 160)},
            "type": "folderNode",
            "parentId": new_parent,
            "extent": "parent"
        })

    # --- (a) Single read per file: reuse `lines` for LOC + import scanning ---
    file_lines_cache = {}  # relative_path -> list of lines (kept only for parseable files)

    for relative_path, full_path, file in file_data:
        try:
            with open(full_path, "r", encoding="utf-8", errors="ignore") as f:
                lines = f.readlines()
        except Exception:
            lines = []

        loc = len(lines)
        if file.endswith(PARSEABLE_EXTENSIONS):
            file_lines_cache[relative_path] = lines  # reused below, no 2nd read

        parts = relative_path.split("/")
        parent = "/".join(parts[:-1]) if len(parts) > 1 else root_name
        nodes.append({
            "id": relative_path,
            "data": {"label": file, "loc": loc, "path": relative_path},
            "position": {"x": 0, "y": 0},
            "parentId": parent,
            "extent": "parent"
        })

    # --- Edges: only built from parseable code files ---
    parseable_files = [(rp, fp, f) for rp, fp, f in file_data if f.endswith(PARSEABLE_EXTENSIONS)]

    # module_name -> list of relative_paths (no overwrite on name collision)
    known_modules = {}

    def add_module(name, relative_path):
        known_modules.setdefault(name, []).append(relative_path)

    for relative_path, _, file in parseable_files:
        module_name = re.sub(r'\.(py|c|cpp|h|js|jsx|ts|tsx)$', '', file)
        add_module(module_name, relative_path)
        dotted = normalize_path(relative_path).replace("/", ".")
        dotted = re.sub(r'\.(py|js|jsx|ts|tsx)$', '', dotted)
        add_module(dotted, relative_path)

    def resolve_module(module_name, importer_relative_path):
        """Pick the best candidate when multiple files share a module name,
        by choosing the one whose path shares the longest prefix with the importer."""
        candidates = known_modules.get(module_name)
        if not candidates:
            return None
        if len(candidates) == 1:
            return candidates[0]
        importer_parts = importer_relative_path.split("/")[:-1]
        best, best_score = None, -1
        for cand in candidates:
            cand_parts = cand.split("/")[:-1]
            score = 0
            for a, b in zip(importer_parts, cand_parts):
                if a == b:
                    score += 1
                else:
                    break
            if score > best_score:
                best_score, best = score, cand
        return best

    known_paths = {normalize_path(rp) for rp, _, _ in file_data}
    seen_edges = set()

    for relative_path, full_path, _ in parseable_files:
        lines = file_lines_cache.get(relative_path, [])  # reused, no 2nd file read

        for line in lines:
            line = line.strip()
            target_path = None

            if line.startswith("import "):
                parts = line.split()
                if len(parts) > 1:
                    module = parts[1].split(",")[0]
                    target_path = resolve_module(module, relative_path)

            elif line.startswith("from "):
                parts = line.split()
                if len(parts) > 1:
                    module = parts[1].lstrip(".")
                    target_path = resolve_module(module, relative_path)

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

            elif re.search(r'import\s*\(', line):
                # dynamic import: import('./utils') or await import('../foo')
                match = re.search(r'import\s*\(\s*[\'"](\.{1,2}/[^\'"]+)[\'"]', line)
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
                    if included in known_paths:
                        target_path = included
                    else:
                        suffix_matches = [kp for kp in known_paths if kp.endswith("/" + included) or kp == included]
                        if len(suffix_matches) == 1:
                            target_path = suffix_matches[0]
                        elif len(suffix_matches) > 1:
                            base_dir = "/".join(relative_path.split("/")[:-1])
                            target_path = min(
                                suffix_matches,
                                key=lambda kp: abs(len(kp.split("/")) - len(base_dir.split("/")))
                            )

            if target_path and target_path != relative_path and target_path in known_paths:
                key = (relative_path, target_path)
                if key not in seen_edges:
                    seen_edges.add(key)
                    edge_counter += 1
                    edges.append({"id": f"e{edge_counter}", "source": relative_path, "target": target_path})

    return {"nodes": nodes, "edges": edges}