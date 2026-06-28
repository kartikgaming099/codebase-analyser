import os
import re
import time
import uuid
import shutil
import hashlib
import tempfile
import threading
import subprocess
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from groq import Groq
from dotenv import load_dotenv

from analyzer import analyze_directory

load_dotenv(dotenv_path=os.path.join(os.path.dirname(__file__), ".env"))

GROQ_API_KEY = os.getenv("GROQ_API_KEY")
if not GROQ_API_KEY:
    raise RuntimeError("GROQ_API_KEY not found in .env file")

client = Groq(api_key=GROQ_API_KEY)

CACHE_DIR = os.path.join(tempfile.gettempdir(), "codebase_analyser_repo_cache")
UPLOAD_DIR = os.path.join(CACHE_DIR, "uploads")
os.makedirs(CACHE_DIR, exist_ok=True)
os.makedirs(UPLOAD_DIR, exist_ok=True)

_cache_lock = threading.Lock()
_repo_path_map = {}        # repo_hash -> cloned/uploaded folder path (single active repo at a time)
_last_loaded_root = {"path": None}   # tracks last resolved root, used by /api/summarise

MAX_UPLOAD_FILES = 5000
MAX_UPLOAD_FILE_SIZE = 5 * 1024 * 1024   # 5MB per file
MAX_UPLOAD_TOTAL_SIZE = 200 * 1024 * 1024  # 200MB total per upload
SKIP_DIR_NAMES = {'venv', '__pycache__', '.git', 'node_modules', '.venv', 'env', 'dist', 'build', '.next'}


def safe_rmtree(path: str, retries: int = 3, delay: float = 0.4):
    for _ in range(retries):
        try:
            shutil.rmtree(path, ignore_errors=False)
            return
        except Exception:
            time.sleep(delay)
    shutil.rmtree(path, ignore_errors=True)


def clear_all_cache():
    _repo_path_map.clear()
    _last_loaded_root["path"] = None
    if os.path.exists(CACHE_DIR):
        for entry in os.listdir(CACHE_DIR):
            entry_path = os.path.join(CACHE_DIR, entry)
            if os.path.isdir(entry_path):
                safe_rmtree(entry_path)
    os.makedirs(CACHE_DIR, exist_ok=True)
    os.makedirs(UPLOAD_DIR, exist_ok=True)
    print("[CACHE] All cached repos cleared")


@asynccontextmanager
async def lifespan(app: FastAPI):
    clear_all_cache()   # fresh state on every server start
    yield
    clear_all_cache()   # clean up when the server process stops


app = FastAPI(lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"]
)


class PathRequest(BaseModel):
    path: str

class ChatRequest(BaseModel):
    question: str
    codebase_path: str
    selected_file: str | None = None

class SummariseRequest(BaseModel):
    filepath: str

class ClearCacheRequest(BaseModel):
    path: str | None = None


def is_git_url(path: str) -> bool:
    return path.startswith("http://") or path.startswith("https://") or path.endswith(".git")


def get_repo_name_from_url(git_url: str) -> str:
    name = git_url.rstrip("/").split("/")[-1]
    if name.endswith(".git"):
        name = name[:-4]
    return name


def get_repo_hash(git_url: str) -> str:
    return hashlib.sha256(git_url.encode()).hexdigest()[:16]


def run_git(args, cwd=None, timeout=60):
    return subprocess.run(["git"] + args, cwd=cwd, check=True, capture_output=True, timeout=timeout)


def clone_with_retry(git_url: str, retries: int = 2) -> str:
    last_error = None
    for attempt in range(retries + 1):
        unique_path = os.path.join(CACHE_DIR, uuid.uuid4().hex[:16])
        try:
            print(f"[CACHE] Cloning fresh (attempt {attempt + 1}): {git_url} -> {unique_path}")
            subprocess.run(
                ["git", "-c", "core.longpaths=true", "clone", "--depth", "1", git_url, unique_path],
                check=True, capture_output=True, timeout=90
            )
            return unique_path
        except subprocess.CalledProcessError as e:
            last_error = e
            stderr_text = e.stderr.decode(errors="ignore") if e.stderr else str(e)
            print(f"[CACHE] Clone attempt {attempt + 1} failed: {stderr_text}")
            safe_rmtree(unique_path)
            time.sleep(1)
    raise last_error


def get_cached_repo_path(git_url: str) -> str:
    with _cache_lock:
        repo_hash = get_repo_hash(git_url)
        print(f"[CACHE] Requested URL: {git_url}")
        print(f"[CACHE] Computed hash: {repo_hash}")

        cached_path = _repo_path_map.get(repo_hash)

        if cached_path and os.path.exists(cached_path):
            print(f"[CACHE] Using existing cached clone: {cached_path}")
            try:
                run_git(["pull", "--ff-only"], cwd=cached_path, timeout=30)
                print(f"[CACHE] Pulled latest changes for {git_url}")
                return cached_path
            except Exception as e:
                print(f"[CACHE] Pull failed ({e}), abandoning old clone and re-cloning fresh.")
                old_path = cached_path
                _repo_path_map.pop(repo_hash, None)
                safe_rmtree(old_path)

        # New/different URL -> only one repo cached at a time, wipe everything else first
        for h, p in list(_repo_path_map.items()):
            if h != repo_hash and os.path.exists(p):
                print(f"[CACHE] Clearing previous repo cache: {p}")
                safe_rmtree(p)
            _repo_path_map.pop(h, None)

        new_path = clone_with_retry(git_url)
        _repo_path_map[repo_hash] = new_path
        return new_path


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


def is_within_cache_dir(path: str) -> bool:
    """Security check: any non-git path we ever scan or read from MUST live
    inside our own CACHE_DIR (i.e. something WE created via clone or upload).
    This blocks arbitrary local-path access to the server's filesystem."""
    real_path = os.path.realpath(path)
    real_cache = os.path.realpath(CACHE_DIR)
    return os.path.commonpath([real_path, real_cache]) == real_cache


def resolve_target_path(raw_path: str):
    target_path = raw_path.strip()

    if not target_path or target_path == ".":
        raise HTTPException(status_code=400, detail="Please provide a valid folder path or git URL")

    if is_git_url(target_path):
        display_name = get_repo_name_from_url(target_path)
        try:
            resolved = get_cached_repo_path(target_path)
        except subprocess.CalledProcessError as e:
            stderr_text = e.stderr.decode(errors="ignore") if e.stderr else str(e)
            print(f"[GRAPH] Clone/pull git error: {stderr_text}")
            raise HTTPException(status_code=400, detail=f"Failed to clone repo: {stderr_text}")
        except subprocess.TimeoutExpired:
            raise HTTPException(status_code=408, detail="Repo clone/pull timed out")
        return resolved, display_name

    # Non-git path: this must be a path WE generated (upload session),
    # never a raw path supplied directly by a client. Reject anything else.
    if not os.path.isabs(target_path) or not is_within_cache_dir(target_path):
        raise HTTPException(
            status_code=403,
            detail="Invalid path. Use a git URL or upload a folder via /api/upload-folder."
        )

    if not os.path.exists(target_path):
        raise HTTPException(status_code=404, detail="Uploaded session not found or expired")

    return target_path, None


@app.post("/api/upload-folder")
async def upload_folder(files: list[UploadFile] = File(...)):
    """
    Accepts files from a browser folder picker (e.g. <input type='file' webkitdirectory>).
    Each UploadFile.filename is expected to carry the relative path
    (browsers set this to 'topfolder/sub/file.ext' for directory uploads).
    Files are saved into a fresh server-generated temp folder under CACHE_DIR —
    never into a client-supplied path.
    """
    if not files:
        raise HTTPException(status_code=400, detail="No files received")
    if len(files) > MAX_UPLOAD_FILES:
        raise HTTPException(status_code=413, detail=f"Too many files (max {MAX_UPLOAD_FILES})")

    session_id = uuid.uuid4().hex[:16]
    session_path = os.path.join(UPLOAD_DIR, session_id)
    os.makedirs(session_path, exist_ok=True)

    total_size = 0
    saved_count = 0

    try:
        for f in files:
            raw_name = f.filename or "unnamed_file"
            rel_path = raw_name.replace("\\", "/").lstrip("/")

            # strip any .. segments to prevent escaping session_path
            safe_parts = [p for p in rel_path.split("/") if p not in ("", ".", "..")]
            if not safe_parts:
                continue
            if any(part in SKIP_DIR_NAMES for part in safe_parts):
                continue  # skip files inside junk/skip directories (safety net, frontend already filters these)
            rel_path = "/".join(safe_parts)

            dest_path = os.path.join(session_path, rel_path)
            dest_real = os.path.realpath(dest_path)
            if os.path.commonpath([dest_real, os.path.realpath(session_path)]) != os.path.realpath(session_path):
                continue  # would escape session folder, skip silently

            os.makedirs(os.path.dirname(dest_path), exist_ok=True)

            contents = await f.read()
            if len(contents) > MAX_UPLOAD_FILE_SIZE:
                continue  # skip oversized individual file
            total_size += len(contents)
            if total_size > MAX_UPLOAD_TOTAL_SIZE:
                raise HTTPException(status_code=413, detail="Upload too large")

            with open(dest_path, "wb") as out:
                out.write(contents)
            saved_count += 1

    except HTTPException:
        safe_rmtree(session_path)
        raise
    except Exception as e:
        safe_rmtree(session_path)
        raise HTTPException(status_code=500, detail=f"Upload failed: {e}")

    if saved_count == 0:
        safe_rmtree(session_path)
        raise HTTPException(status_code=400, detail="No valid files were saved")

    with _cache_lock:
        # treat this like a "repo" entry so clear-cache / single-active-repo logic still applies
        fake_hash = f"upload_{session_id}"
        for h, p in list(_repo_path_map.items()):
            if os.path.exists(p):
                safe_rmtree(p)
            _repo_path_map.pop(h, None)
        _repo_path_map[fake_hash] = session_path

    print(f"[UPLOAD] Saved {saved_count} files to {session_path}")
    return {"path": session_path, "files_saved": saved_count}


@app.post("/api/graph")
def get_graph(request: PathRequest):
    print(f"[GRAPH] Received path/url: '{request.path}'")
    target_path, display_name = resolve_target_path(request.path)
    print(f"[GRAPH] Final resolved path being scanned: {target_path}")

    _last_loaded_root["path"] = target_path  # remember for /api/summarise

    try:
        result = analyze_directory(target_path, display_name=display_name)
    except Exception as e:
        print(f"[GRAPH] analyze_directory CRASHED: {e}")
        raise HTTPException(status_code=400, detail=f"Analysis failed: {e}")

    return result


@app.post("/api/chat")
def chat(request: ChatRequest):
    codebase_path, _ = resolve_target_path(request.codebase_path)
    codebase_context = collect_codebase(codebase_path)

    selected_file_context = ""
    if request.selected_file:
        # selected_file is a relative path within the resolved codebase - resolve it safely
        candidate = os.path.realpath(os.path.join(codebase_path, request.selected_file))
        if os.path.commonpath([candidate, os.path.realpath(codebase_path)]) == os.path.realpath(codebase_path) \
                and os.path.exists(candidate):
            content = read_file_safe(candidate)
            selected_file_context = f"""
The user currently has this file selected/open:
### Selected File: {os.path.basename(candidate)}
```
{content}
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


@app.post("/api/summarise")
def summarise(request: SummariseRequest):
    root_path = _last_loaded_root["path"]
    if not root_path:
        raise HTTPException(status_code=400, detail="No repository has been loaded yet")

    full_path = os.path.realpath(os.path.join(root_path, request.filepath))
    real_root = os.path.realpath(root_path)

    if os.path.commonpath([full_path, real_root]) != real_root:
        raise HTTPException(status_code=403, detail="Invalid file path")

    if not os.path.exists(full_path):
        raise HTTPException(status_code=404, detail=f"File not found: {full_path}")

    content = read_file_safe(full_path)

    prompt = f"""You are an expert code assistant. Summarize what this file does in 3-5 concise sentences.
Focus on its purpose, key functions/classes, and how it likely fits into a larger codebase.

### File: {os.path.basename(full_path)}
```
{content}
```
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


@app.post("/api/clear-cache")
def clear_cache_route(request: ClearCacheRequest):
    with _cache_lock:
        clear_all_cache()
    return {"status": "all_cleared"}


@app.get("/api/health")
def health():
    return {"status": "ok", "provider": "groq"}