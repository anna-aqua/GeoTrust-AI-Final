
import os
import shutil
import uuid
import cv2

from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from temporal.run_timeline import run_geotrust_analysis


# -----------------------------------------
# FastAPI application
# -----------------------------------------

def validate_images(saved_paths):

    images = {}

    for label, path in saved_paths.items():

        image = cv2.imread(path)

        if image is None:
            raise HTTPException(
                status_code=400,
                detail=f"{label.upper()} is not a valid readable image"
            )

        images[label] = image

    # Use T1 as reference
    reference_shape = images["t1"].shape[:2]

    for label, image in images.items():

        if image.shape[:2] != reference_shape:
            raise HTTPException(
                status_code=400,
                detail=(
                    f"{label.upper()} dimensions do not match T1. "
                    f"T1={reference_shape}, "
                    f"{label.upper()}={image.shape[:2]}"
                )
            )

    return True

app = FastAPI()


# -----------------------------------------
# Directories
# -----------------------------------------

UPLOAD_DIR = "uploads"
RESULTS_DIR = "results"

os.makedirs(UPLOAD_DIR, exist_ok=True)
os.makedirs(RESULTS_DIR, exist_ok=True)


# -----------------------------------------
# Serve uploaded images and AI masks
# -----------------------------------------

app.mount(
    "/results",
    StaticFiles(directory=RESULTS_DIR),
    name="results"
)

app.mount(
    "/uploads",
    StaticFiles(directory=UPLOAD_DIR),
    name="uploads"
)


# -----------------------------------------
# CORS
# -----------------------------------------

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# -----------------------------------------
# Health check
# -----------------------------------------

@app.get("/")
def home():

    return {
        "message": "GeoTrust AI backend is running"
    }


# -----------------------------------------
# GeoTrust analysis endpoint
# -----------------------------------------

@app.post("/analysis")
def analyze_images(
    t1: UploadFile = File(...),
    t2: UploadFile = File(...),
    t3: UploadFile = File(...),
    t4: UploadFile = File(...)
):

    # -------------------------------------
    # Create unique analysis
    # -------------------------------------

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
    extensions = {}

    # -------------------------------------
    # Save uploaded images
    # -------------------------------------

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
        extensions[label] = extension

        # -------------------------------------
    # Validate uploaded imagery
    # -------------------------------------

    validate_images(saved_paths)

    # -------------------------------------
    # Run GeoTrust AI pipeline
    # -------------------------------------

    result = run_geotrust_analysis(
        saved_paths["t1"],
        saved_paths["t2"],
        saved_paths["t3"],
        saved_paths["t4"],
        analysis_id=analysis_id
    )
    
    # -------------------------------------
    # Run GeoTrust AI pipeline
    # -------------------------------------

    result = run_geotrust_analysis(
        saved_paths["t1"],
        saved_paths["t2"],
        saved_paths["t3"],
        saved_paths["t4"],
        analysis_id=analysis_id
    )

    # -------------------------------------
    # Browser-accessible uploaded images
    # -------------------------------------

    result["images"] = {
        "t1": f"/uploads/{analysis_id}/t1{extensions['t1']}",
        "t2": f"/uploads/{analysis_id}/t2{extensions['t2']}",
        "t3": f"/uploads/{analysis_id}/t3{extensions['t3']}",
        "t4": f"/uploads/{analysis_id}/t4{extensions['t4']}"
    }

    # -------------------------------------
    # Browser-accessible ChangeFormer masks
    # -------------------------------------

    result["mask_urls"] = {
        "t1": f"/results/{analysis_id}/t1_mask.png",
        "t2": f"/results/{analysis_id}/t2_mask.png",
        "t3": f"/results/{analysis_id}/t3_mask.png",
        "t4": f"/results/{analysis_id}/t4_mask.png"
    }

    return result