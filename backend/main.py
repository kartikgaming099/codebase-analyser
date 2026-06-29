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

class ChatMessage(BaseModel):
    role: str
    content: str

class ChatRequest(BaseModel):
    question: str
    codebase_path: str
    selected_file: str | None = None
    history: list[ChatMessage] = []
    related_files: list[str] = []   # paths of files directly connected via graph edges
    is_isolated: bool = False        # true if selected_file has zero edges in the graph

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


def get_lightweight_tree(root_path: str, max_entries: int = 300) -> str:
    """Just file paths, no content — gives the model project-shape awareness
    (for dependency/context questions) without the token cost of full content."""
    SKIP_DIRS = {'venv', '__pycache__', '.git', 'node_modules',
                 '.venv', 'env', 'dist', 'build', '.next'}
    entries = []
    for root, dirs, files in os.walk(root_path):
        dirs[:] = [d for d in dirs if d not in SKIP_DIRS]
        for file in files:
            rel = os.path.relpath(os.path.join(root, file), root_path)
            entries.append(rel.replace("\\", "/"))
            if len(entries) >= max_entries:
                return "\n".join(entries) + "\n[... truncated ...]"
    return "\n".join(entries)


def is_probably_binary(content: str) -> bool:
    """Detect garbled/binary content that slipped through utf-8 decode-with-ignore."""
    if not content:
        return False
    sample = content[:2000]
    if "\x00" in sample:
        return True
    non_printable = sum(1 for c in sample if ord(c) < 9 or (13 < ord(c) < 32))
    return (non_printable / max(len(sample), 1)) > 0.05


MAX_RELATED_FILES = 5
MAX_ON_DEMAND_FILES = 2
MAX_RELATED_FILE_CHARS = 4000  # cap each related file's content to keep tokens sane


import difflib


def find_named_file_in_tree(question: str, tree_paths: list[str], near_path: str = "") -> list[str]:
    """Finds files the user is likely referring to by name in their question —
    even with typos (fuzzy match) and even if multiple files share the same
    basename (disambiguates by picking the one closest to near_path's folder)."""
    basename_to_paths = {}
    for path in tree_paths:
        basename = path.split("/")[-1]
        basename_to_paths.setdefault(basename.lower(), []).append(path)

    all_basenames = list(basename_to_paths.keys())

    # extract filename-looking tokens from the question (has a dot, reasonable length)
    raw_tokens = re.findall(r'[A-Za-z0-9_\-./]{3,}', question)
    candidate_tokens = [t.strip(".,!?'\"()[]").lower() for t in raw_tokens if "." in t]

    matched_basenames = set()
    for token in candidate_tokens:
        # exact match first
        if token in basename_to_paths:
            matched_basenames.add(token)
            continue
        # fuzzy match for typos (e.g. "ecample.js" -> "example.js")
        close = difflib.get_close_matches(token, all_basenames, n=1, cutoff=0.7)
        if close:
            matched_basenames.add(close[0])

    near_parts = near_path.split("/")[:-1] if near_path else []

    resolved = []
    for basename in matched_basenames:
        candidates = basename_to_paths[basename]
        if len(candidates) == 1:
            resolved.append(candidates[0])
            continue
        # disambiguate: prefer the candidate sharing the longest folder-path
        # prefix with the currently selected file (same heuristic as analyzer.py)
        best, best_score = candidates[0], -1
        for cand in candidates:
            cand_parts = cand.split("/")[:-1]
            score = 0
            for a, b in zip(near_parts, cand_parts):
                if a == b:
                    score += 1
                else:
                    break
            if score > best_score:
                best_score, best = score, cand
        resolved.append(best)

    return resolved[:MAX_ON_DEMAND_FILES]


@app.post("/api/chat")
def chat(request: ChatRequest):
    codebase_path, _ = resolve_target_path(request.codebase_path)

    is_first_message = len(request.history) == 0

    selected_file_context = ""
    if is_first_message and request.selected_file:
        candidate = os.path.realpath(os.path.join(codebase_path, request.selected_file))
        if os.path.commonpath([candidate, os.path.realpath(codebase_path)]) == os.path.realpath(codebase_path) \
                and os.path.exists(candidate):
            content = read_file_safe(candidate)
            if is_probably_binary(content):
                return {"reply": "This appears to be a binary/compiled file, not readable source code — I can't analyze its contents."}
            selected_file_context = f"""
### File: {os.path.basename(candidate)}
```
{content}
```
"""
        if not selected_file_context:
            raise HTTPException(status_code=400, detail="No file selected to chat about")

    file_label = os.path.basename(request.selected_file) if request.selected_file else "the selected file"

    # --- Related files (actual graph edges) — fetch real content, capped ---
    related_context = ""
    if is_first_message and request.related_files:
        for rel_path in request.related_files[:MAX_RELATED_FILES]:
            candidate = os.path.realpath(os.path.join(codebase_path, rel_path))
            if os.path.commonpath([candidate, os.path.realpath(codebase_path)]) != os.path.realpath(codebase_path):
                continue
            if not os.path.exists(candidate):
                continue
            rel_content = read_file_safe(candidate)
            if is_probably_binary(rel_content):
                continue
            if len(rel_content) > MAX_RELATED_FILE_CHARS:
                rel_content = rel_content[:MAX_RELATED_FILE_CHARS] + "\n[... truncated ...]"
            related_context += f"\n\n### Connected file: {rel_path}\n```\n{rel_content}\n```"

    isolation_note = ""
    if is_first_message:
        if request.is_isolated:
            isolation_note = (
                "\nNOTE: This file has ZERO detected connections (no import/edge links) to any other "
                "file in this project's dependency graph. If asked whether this file relates to the "
                "project, say it appears to have no detected connections to other files."
            )
        elif request.related_files:
            isolation_note = (
                f"\nNOTE: This file has {len(request.related_files)} detected connection(s) in the "
                "project's dependency graph. The content of directly connected files is included above "
                "where available, so you CAN answer questions about those specific connected files."
            )

    system_prompt = (
        f"You are a code assistant focused on ONE specific file: {file_label}. "
        "You can answer questions about this file's purpose, functions, classes, logic, "
        "bugs, AND how it relates to or depends on other parts of the project. You have full "
        "content for this file and any directly-connected files provided below. For files NOT "
        "provided to you, you only know their path/name, not their contents — do not guess or "
        "invent what their code does. "
        "You must NOT answer questions unrelated to this project at all (general programming "
        "trivia, unrelated topics, chit-chat). If the question has nothing to do with this "
        "file or this project, you MUST refuse. Do not provide any answer to the unrelated "
        "question, even partially. Simply respond: "
        "\"That's not related to this file or project, so I can't help with it here.\" "
        "Do not soften this into a partial answer afterward. "
        "If the user explicitly asks for the file's raw code, full contents, or to "
        "reproduce/show/print the file, output ONLY a single fenced code block with the "
        "exact content — no bullet points, no commentary, no explanation. "
        "For all other relevant questions, respond using EXACTLY three bullet points — "
        "no more, no less, no introductory sentence, no closing summary. Each bullet should "
        "be concise and reference specific line numbers or file paths where relevant."
    )

    project_tree = get_lightweight_tree(codebase_path)
    tree_paths = [p for p in project_tree.split("\n") if p and not p.startswith("[")]

    # on-demand named-file lookup runs on EVERY message (cheap, targeted),
    # not just the first - otherwise follow-ups and cached/restored threads
    # lose the ability to fetch a newly-mentioned file (typo or not)
    already_included = {request.selected_file} | set(request.related_files)
    named_matches = find_named_file_in_tree(request.question, tree_paths, near_path=request.selected_file or "")

    on_demand_context = ""
    for match_path in named_matches:
        if is_first_message and match_path in already_included:
            continue  # already being sent below in the first-message block
        candidate = os.path.realpath(os.path.join(codebase_path, match_path))
        if os.path.commonpath([candidate, os.path.realpath(codebase_path)]) != os.path.realpath(codebase_path):
            continue
        if not os.path.exists(candidate):
            continue
        named_content = read_file_safe(candidate)
        if is_probably_binary(named_content):
            continue
        if len(named_content) > MAX_RELATED_FILE_CHARS:
            named_content = named_content[:MAX_RELATED_FILE_CHARS] + "\n[... truncated ...]"
        on_demand_context += f"\n\n### Referenced file: {match_path}\n```\n{named_content}\n```"

    messages = [{"role": "system", "content": system_prompt}]

    if is_first_message:
        first_user_content = f"""Here is the file I'm focused on:
{selected_file_context}
{related_context}
{on_demand_context}
{isolation_note}

Here is the file tree of the surrounding project, for context only (no contents,
just paths, except where explicitly provided above):
{project_tree}

My question: {request.question}
"""
        messages.append({"role": "user", "content": first_user_content})
    else:
        # follow-up: file content was already sent earlier in this thread's history,
        # the model has it via conversation context - no need to resend it.
        # But if the user just named a NEW file not seen before, attach it here.
        for h in request.history:
            messages.append({"role": h.role, "content": h.content})

        follow_up_content = request.question
        if on_demand_context:
            follow_up_content = f"{request.question}\n{on_demand_context}"
        messages.append({"role": "user", "content": follow_up_content})

    try:
        response = client.chat.completions.create(
            model="llama-3.3-70b-versatile",
            messages=messages,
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
    if is_probably_binary(content):
        return {"summary": "This is a binary/compiled file, not readable source code — nothing to summarize."}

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