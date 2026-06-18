import os
import hashlib
import subprocess
import shutil
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from analyzer import analyze_directory
from pydantic import BaseModel
from groq import Groq
from dotenv import load_dotenv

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

CACHE_DIR = os.path.join(os.path.dirname(__file__), ".repo_cache")
os.makedirs(CACHE_DIR, exist_ok=True)


class PathRequest(BaseModel):
    path: str

class ChatRequest(BaseModel):
    question: str
    codebase_path: str
    selected_file: str | None = None


def is_git_url(path: str) -> bool:
    return path.startswith("http://") or path.startswith("https://") or path.endswith(".git")


def get_cached_repo_path(git_url: str) -> str:
    repo_hash = hashlib.sha256(git_url.encode()).hexdigest()[:16]
    cache_path = os.path.join(CACHE_DIR, repo_hash)

    if os.path.exists(cache_path):
        try:
            subprocess.run(
                ["git", "-C", cache_path, "pull", "--ff-only"],
                check=True, capture_output=True, timeout=30
            )
        except Exception:
            shutil.rmtree(cache_path, ignore_errors=True)

    if not os.path.exists(cache_path):
        subprocess.run(
            ["git", "clone", "--depth", "1", git_url, cache_path],
            check=True, capture_output=True, timeout=60
        )

    return cache_path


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
    truncated = False

    for root, dirs, files in os.walk(root_path):
        if truncated:
            break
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
                truncated = True
                break
            collected.append(entry)
            total_chars += len(entry)

    return "".join(collected) if collected else "[No code files found]"


@app.post("/api/graph")
def get_graph(request: PathRequest):
    target_path = request.path

    if is_git_url(target_path):
        try:
            target_path = get_cached_repo_path(target_path)
        except subprocess.CalledProcessError as e:
            raise HTTPException(status_code=400, detail=f"Failed to clone repo: {e.stderr.decode() if e.stderr else str(e)}")
        except subprocess.TimeoutExpired:
            raise HTTPException(status_code=408, detail="Repo clone/pull timed out")

    result = analyze_directory(target_path)
    return result


@app.post("/api/chat")
def chat(request: ChatRequest):
    codebase_path = request.codebase_path
    if is_git_url(codebase_path):
        try:
            codebase_path = get_cached_repo_path(codebase_path)
        except subprocess.CalledProcessError as e:
            raise HTTPException(status_code=400, detail=f"Failed to clone repo: {e.stderr.decode() if e.stderr else str(e)}")
        except subprocess.TimeoutExpired:
            raise HTTPException(status_code=408, detail="Repo clone/pull timed out")

    codebase_context = collect_codebase(codebase_path)

    selected_file_context = ""
    if request.selected_file and os.path.exists(request.selected_file):
        content = read_file_safe(request.selected_file)
        selected_file_context = f"""
The user currently has this file selected/open:
### Selected File: {os.path.basename(request.selected_file)}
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
class SummariseRequest(BaseModel):
    filepath: str


@app.post("/api/summarise")
def summarise(request: SummariseRequest):
    filepath = request.filepath

    if not os.path.exists(filepath):
        raise HTTPException(status_code=404, detail="File not found")

    content = read_file_safe(filepath)

    prompt = f"""You are an expert code assistant. Summarize what this file does in 3-5 concise sentences.
Focus on its purpose, key functions/classes, and how it likely fits into a larger codebase.

### File: {os.path.basename(filepath)}
"""

    try:
        response = client.chat.completions.create(
            model="llama-3.3-70b-versatile",
            messages=[
                {"role": "system", "content": "You are an expert code assistant."},
                {"role": "user", "content": prompt}
            ],
            max_tokens=400,
        )
        return {"summary": response.choices[0].message.content}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Groq API error: {e}")