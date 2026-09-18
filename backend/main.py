from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from temporal.run_timeline import run_geotrust_analysis


app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/")
def home():
    return {
        "message": "GeoTrust AI backend is running"
    }


@app.get("/analysis")
def get_analysis():
    return run_geotrust_analysis()