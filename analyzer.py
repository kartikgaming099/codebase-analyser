import os

def analyze_directory(path):
    nodes = []
    edges = []
    edge_counter = 0

    for root, dirs, files in os.walk(path):
        
        # venv folder skip karo
        dirs[:] = [d for d in dirs if d not in ['venv', '__pycache__', '.git', 'node_modules']]
        
        for file in files:
            if file.endswith(".py"):
                full_path = os.path.join(root, file)
                relative_path = os.path.relpath(full_path, path)
                
                with open(full_path, "r", encoding="utf-8", errors="ignore") as f:
                    lines = f.readlines()
                    loc = len(lines)
                
                nodes.append({
                    "id": relative_path,
                    "data": {"label": file, "loc": loc},
                    "position": {
                        "x": len(nodes) * 200,
                        "y": len(nodes) * 100
                    }
                })
                
                for line in lines:
                    line = line.strip()
                    if line.startswith("import ") or line.startswith("from "):
                        parts = line.split()
                        imported = parts[1] if len(parts) > 1 else ""
                        
                        edge_counter += 1
                        edges.append({
                            "id": f"e{edge_counter}",
                            "source": relative_path,
                            "target": imported
                        })

    return {"nodes": nodes, "edges": edges}