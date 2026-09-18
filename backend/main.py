from fastapi.staticfiles import StaticFiles
import uuid
import os
import shutil
from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from temporal.run_timeline import run_geotrust_analysis


app = FastAPI()

app.mount(
    "/results",
    StaticFiles(directory="results"),
    name="results"
)

app.mount(
    "/uploads",
    StaticFiles(directory="uploads"),
    name="uploads"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


UPLOAD_DIR = "uploads"

os.makedirs(
    UPLOAD_DIR,
    exist_ok=True
)


@app.get("/")
def home():
    return {
        "message": "GeoTrust AI backend is running"
    }


@app.post("/analysis")
def analyze_images(
    t1: UploadFile = File(...),
    t2: UploadFile = File(...),
    t3: UploadFile = File(...),
    t4: UploadFile = File(...)
):
    analysis_id = str(uuid.uuid4())

    analysis_dir = os.path.join(
        UPLOAD_DIR,
        analysis_id
    )

    os.makedirs(
        analysis_dir,
        exist_ok=True
    )
    files = {
        "t1": t1,
        "t2": t2,
        "t3": t3,
        "t4": t4
    }

    saved_paths = {}

    # Save uploaded images
    for label, uploaded_file in files.items():

        extension = os.path.splitext(
            uploaded_file.filename or ""
        )[1].lower()

        if extension not in [
            ".png",
            ".jpg",
            ".jpeg"
        ]:
            raise HTTPException(
                status_code=400,
                detail=f"{label} must be PNG or JPEG"
            )

        path = os.path.join(
            analysis_dir,
            f"{label}{extension}"
        )

        with open(path, "wb") as buffer:
            shutil.copyfileobj(
                uploaded_file.file,
                buffer
            )

        saved_paths[label] = path

    # Run real GeoTrust pipeline
    result = run_geotrust_analysis(
        saved_paths["t1"],
        saved_paths["t2"],
        saved_paths["t3"],
        saved_paths["t4"],
        analysis_id = analysis_id
    )

    

    return result