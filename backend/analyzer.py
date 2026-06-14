import os
import re

def normalize_path(path):
    """Normalize path separators to forward slashes for consistency."""
    return path.replace("\\", "/")

def analyze_directory(path):
    nodes = []
    edges = []
    edge_counter = 0

    # --- PASS 1: Collect all Python files and build node list ---
    file_data = []  # store (relative_path, full_path, filename) for pass 2

    for root, dirs, files in os.walk(path):
        # Skip junk folders
        dirs[:] = [d for d in dirs if d not in [
            'venv', '__pycache__', '.git', 'node_modules',
            '.venv', 'env', 'dist', 'build', '.next'
        ]]

        for file in files:
            if file.endswith(".py") or file.endswith(".c") or file.endswith(".cpp") or file.endswith(".h"):
                full_path = os.path.join(root, file)
                relative_path = normalize_path(os.path.relpath(full_path, path))
                file_data.append((relative_path, full_path, file))

    # Build nodes with grid layout (5 columns)
    for i, (relative_path, full_path, file) in enumerate(file_data):
        try:
            with open(full_path, "r", encoding="utf-8", errors="ignore") as f:
                lines = f.readlines()
            loc = len(lines)
        except Exception:
            lines = []
            loc = 0

        col = i % 5
        row = i // 5

        nodes.append({
            "id": relative_path,
            "data": {
                "label": file,
                "loc": loc,
                "path": relative_path
            },
            "position": {
                "x": col * 280,
                "y": row * 160
            }
        })

    # Build a quick lookup: module name → relative_path
    # e.g. "analyzer" → "backend/analyzer.py"
    known_modules = {}
    for relative_path, full_path, file in file_data:
        # strip extension to get module name
        module_name = file.replace(".py", "").replace(".c", "").replace(".cpp", "").replace(".h", "")
        known_modules[module_name] = relative_path
        # also store full dotted path like "backend.analyzer"
        dotted = normalize_path(relative_path).replace("/", ".").replace(".py", "")
        known_modules[dotted] = relative_path

    known_paths = {normalize_path(rp) for rp, _, _ in file_data}

    # --- PASS 2: Parse imports and only make edges between project files ---
    for relative_path, full_path, file in file_data:
        try:
            with open(full_path, "r", encoding="utf-8", errors="ignore") as f:
                lines = f.readlines()
        except Exception:
            continue

        for line in lines:
            line = line.strip()
            target_path = None

            # Python: "import utils" or "import backend.analyzer"
            if line.startswith("import "):
                parts = line.split()
                if len(parts) > 1:
                    module = parts[1].split(",")[0]  # handle "import os, sys"
                    target_path = known_modules.get(module)

            # Python: "from utils import something" or "from .utils import something"
            elif line.startswith("from "):
                parts = line.split()
                if len(parts) > 1:
                    module = parts[1].lstrip(".")  # strip relative dots
                    target_path = known_modules.get(module)

            # C/C++: '#include "myfile.h"' (only local includes, not <stdio.h>)
            elif line.startswith("#include"):
                match = re.search(r'#include\s+"([^"]+)"', line)
                if match:
                    included = normalize_path(match.group(1))
                    # Try to find it in known paths
                    for kp in known_paths:
                        if kp.endswith(included):
                            target_path = kp
                            break

            # Only add edge if target is actually a file IN this project
            if target_path and target_path != relative_path and target_path in known_paths:
                edge_counter += 1
                edges.append({
                    "id": f"e{edge_counter}",
                    "source": relative_path,
                    "target": target_path
                })

    return {"nodes": nodes, "edges": edges}