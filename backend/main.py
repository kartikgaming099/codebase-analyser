from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from analyzer import analyze_directory
from pydantic import BaseModel

app = FastAPI()

# Allow frontend to talk to backend
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"]
)

class PathRequest(BaseModel):
    path: str

@app.post("/api/graph")
def get_graph(request: PathRequest):
    result = analyze_directory(request.path)
    return result