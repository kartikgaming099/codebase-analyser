from fastapi import FastAPI

app = FastAPI()

@app.get("/hello")
def hello():
    return {"message": "it works for the second time "}