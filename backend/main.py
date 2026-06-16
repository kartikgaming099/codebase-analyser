from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from analyzer import analyze_directory
from pydantic import BaseModel
from groq import Groq
from dotenv import load_dotenv
import os

load_dotenv(dotenv_path=os.path.join(os.path.dirname(__file__), ".env"))

GROQ_API_KEY = os.getenv("GROQ_API_KEY")
if not GROQ_API_KEY:
    raise RuntimeError("GROQ_API_KEY not found in .env file")

client = Groq(api_key=GROQ_API_KEY)

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"]
)


# ── Request Models ────────────────────────────────────────────────────────────

class PathRequest(BaseModel):
    path: str

class ChatRequest(BaseModel):
    question: str
    codebase_path: str
    selected_file: str | None = None


# ── Helpers ───────────────────────────────────────────────────────────────────

def read_file_safe(path: str) -> str:
    try:
        with open(path, "r", encoding="utf-8", errors="ignore") as f:
            return f.read()
    except Exception as e:
        return f"[Could not read file: {e}]"


def collect_codebase(root_path: str, max_chars: int = 30000) -> str:
    SKIP_DIRS = {'venv', '__pycache__', '.git', 'node_modules',
                 '.venv', 'env', 'dist', 'build', '.next'}
    CODE_EXTENSIONS = {'.py', '.js', '.jsx', '.ts', '.tsx', '.c', '.cpp', '.h'}

    collected = []
    total_chars = 0

    for root, dirs, files in os.walk(root_path):
        dirs[:] = [d for d in dirs if d not in SKIP_DIRS]
        for file in files:
            if not any(file.endswith(ext) for ext in CODE_EXTENSIONS):
                continue
            full_path = os.path.join(root, file)
            rel_path = os.path.relpath(full_path, root_path)
            content = read_file_safe(full_path)

            entry = f"\n\n### File: {rel_path}\n```\n{content}\n```"
            if total_chars + len(entry) > max_chars:
                collected.append("\n\n[... remaining files truncated to stay within token limit ...]")
                break
            collected.append(entry)
            total_chars += len(entry)

    return "".join(collected) if collected else "[No code files found]"


# ── Routes ────────────────────────────────────────────────────────────────────

@app.post("/api/graph")
def get_graph(request: PathRequest):
    result = analyze_directory(request.path)
    return result


@app.post("/api/chat")
def chat(request: ChatRequest):
    codebase_context = collect_codebase(request.codebase_path)

    selected_file_context = ""
    if request.selected_file and os.path.exists(request.selected_file):
        content = read_file_safe(request.selected_file)
        selected_file_context = f"""
The user currently has this file selected/open:
### Selected File: {os.path.basename(request.selected_file)}
```
{content[:5000]}
```
"""

    prompt = f"""You are an expert code assistant helping a developer understand their codebase.

{selected_file_context}

Here is the full codebase:
{codebase_context}

User's question: {request.question}

Answer clearly and concisely. Reference specific file names and line numbers where relevant.
"""

    try:
        response = client.chat.completions.create(
            model="llama-3.3-70b-versatile",
            messages=[
                {"role": "system", "content": "You are an expert code assistant."},
                {"role": "user", "content": prompt}
            ],
            max_tokens=1024,
        )
        return {"reply": response.choices[0].message.content}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Groq API error: {e}")


@app.get("/api/health")
def health():
    return {"status": "ok", "provider": "groq"}