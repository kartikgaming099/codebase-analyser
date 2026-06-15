from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from analyzer import analyze_directory
from pydantic import BaseModel
from google import genai
from dotenv import load_dotenv
import os
import hashlib
import json

load_dotenv(dotenv_path=os.path.join(os.path.dirname(__file__), ".env"))
print("API KEY:", os.getenv("GEMINI_API_KEY"))

# client = genai.Client(api_key=os.getenv("GEMINI_API_KEY"))

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"]
)

CACHE_FILE = "summary_cache.json"

def load_cache():
    if os.path.exists(CACHE_FILE):
        with open(CACHE_FILE, "r") as f:
            return json.load(f)
    return {}

def save_cache(cache):
    with open(CACHE_FILE, "w") as f:
        json.dump(cache, f, indent=2)

def get_file_hash(content):
    return hashlib.md5(content.encode()).hexdigest()


class PathRequest(BaseModel):
    path: str

class SummaryRequest(BaseModel):
    file_path: str


@app.post("/api/graph")
def get_graph(request: PathRequest):
    result = analyze_directory(request.path)
    return result


# @app.post("/api/summarize")
# def summarize_file(request: SummaryRequest):
#     if not os.path.exists(request.file_path):
#         raise HTTPException(status_code=404, detail="File not found")

#     try:
#         with open(request.file_path, "r", encoding="utf-8", errors="ignore") as f:
#             content = f.read()
#     except Exception as e:
#         raise HTTPException(status_code=500, detail=f"Could not read file: {e}")

#     cache = load_cache()
#     file_hash = get_file_hash(content)

#     if request.file_path in cache:
#         if cache[request.file_path]["hash"] == file_hash:
#             return {"summary": cache[request.file_path]["summary"], "cached": True}

#     prompt = f"""Explain what this code file does in 2-3 simple sentences.
# Be plain and direct, no jargon. Just explain its purpose and main job.

# File: {os.path.basename(request.file_path)}

# Code:
# {content[:3000]}"""

#     try:
#         response = client.models.generate_content(
#             model="gemini-2.0-flash-lite",
#             contents=prompt
#         )
#         summary = response.text
#     except Exception as e:
#         raise HTTPException(status_code=500, detail=f"Gemini API error: {e}")

#     cache[request.file_path] = {
#         "hash": file_hash,
#         "summary": summary
#     }
#     save_cache(cache)

#     return {"summary": summary, "cached": False}

# @app.get("/api/models")
# def list_models():
#     models = client.models.list()
#     return {"models": [m.name for m in models]}