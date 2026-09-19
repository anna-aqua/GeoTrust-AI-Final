import json
import os
import shutil
import uuid

import cv2

from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from temporal.run_timeline import run_geotrust_analysis


# -----------------------------------------
# Image validation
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

    # Use T1 as reference dimensions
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


# -----------------------------------------
# FastAPI application
# -----------------------------------------

app = FastAPI(
    title="GeoTrust AI API",
    version="1.0"
)


# -----------------------------------------
# Directories
# -----------------------------------------

UPLOAD_DIR = "uploads"
RESULTS_DIR = "results"

os.makedirs(
    UPLOAD_DIR,
    exist_ok=True
)

os.makedirs(
    RESULTS_DIR,
    exist_ok=True
)


# -----------------------------------------
# Serve uploaded images
# -----------------------------------------

app.mount(
    "/uploads",
    StaticFiles(directory=UPLOAD_DIR),
    name="uploads"
)


# -----------------------------------------
# Serve ChangeFormer results
# -----------------------------------------

app.mount(
    "/results",
    StaticFiles(directory=RESULTS_DIR),
    name="results"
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
# Run new GeoTrust analysis
# -----------------------------------------

@app.post("/analysis")
def analyze_images(
    t1: UploadFile = File(...),
    t2: UploadFile = File(...),
    t3: UploadFile = File(...),
    t4: UploadFile = File(...)
):

    # -------------------------------------
    # Create unique analysis ID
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
                detail=(
                    f"{label.upper()} must be PNG or JPEG"
                )
            )

        path = os.path.join(
            analysis_dir,
            f"{label}{extension}"
        )

        with open(
            path,
            "wb"
        ) as buffer:

            shutil.copyfileobj(
                uploaded_file.file,
                buffer
            )

        saved_paths[label] = path
        extensions[label] = extension

    # -------------------------------------
    # Validate uploaded imagery
    # -------------------------------------

    validate_images(
        saved_paths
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
        "t1": (
            f"/uploads/{analysis_id}/"
            f"t1{extensions['t1']}"
        ),
        "t2": (
            f"/uploads/{analysis_id}/"
            f"t2{extensions['t2']}"
        ),
        "t3": (
            f"/uploads/{analysis_id}/"
            f"t3{extensions['t3']}"
        ),
        "t4": (
            f"/uploads/{analysis_id}/"
            f"t4{extensions['t4']}"
        )
    }

    # -------------------------------------
    # Browser-accessible AI masks
    # -------------------------------------

    result["mask_urls"] = {
        "t1": (
            f"/results/{analysis_id}/"
            "t1_mask.png"
        ),
        "t2": (
            f"/results/{analysis_id}/"
            "t2_mask.png"
        ),
        "t3": (
            f"/results/{analysis_id}/"
            "t3_mask.png"
        ),
        "t4": (
            f"/results/{analysis_id}/"
            "t4_mask.png"
        )
    }

    result["overlay_urls"] = {
        "t2": f"/results/{analysis_id}/t2_overlay.png",
        "t3": f"/results/{analysis_id}/t3_overlay.png",
        "t4": f"/results/{analysis_id}/t4_overlay.png"
 }

    # -------------------------------------
    # Save analysis result
    # -------------------------------------

    result_dir = os.path.join(
        RESULTS_DIR,
        analysis_id
    )

    os.makedirs(
        result_dir,
        exist_ok=True
    )

    result_file = os.path.join(
        result_dir,
        "result.json"
    )

    with open(
        result_file,
        "w",
        encoding="utf-8"
    ) as file:

        json.dump(
            result,
            file,
            indent=4
        )

    return result

# -----------------------------------------
# List all saved GeoTrust analyses
# -----------------------------------------

@app.get("/analyses")
def list_analyses():

    analyses = []

    if not os.path.exists(RESULTS_DIR):
        return {
            "count": 0,
            "analyses": []
        }

    for analysis_id in os.listdir(RESULTS_DIR):

        analysis_dir = os.path.join(
            RESULTS_DIR,
            analysis_id
        )

        result_file = os.path.join(
            analysis_dir,
            "result.json"
        )

        if not os.path.isfile(result_file):
            continue

        try:
            with open(
                result_file,
                "r",
                encoding="utf-8"
            ) as file:
                result = json.load(file)

            analyses.append({
                "analysis_id": result.get(
                    "analysis_id",
                    analysis_id
                ),
                "geotrust_score": result.get(
                    "geotrust_score"
                ),
                "status": result.get(
                    "status"
                ),
                "first_appearance": result.get(
                    "first_appearance"
                ),
                "persistence": result.get(
                    "persistence"
                ),
                "model_confidence": result.get(
                    "model_confidence"
                ),
                "image_quality": result.get(
                    "image_quality"
                ),
                "spatial_consistency": result.get(
                    "spatial_consistency"
                )
            })

        except (OSError, json.JSONDecodeError):
            continue

    # Newest analysis first
    analyses.sort(
        key=lambda item: os.path.getmtime(
            os.path.join(
                RESULTS_DIR,
                item["analysis_id"],
                "result.json"
            )
        ),
        reverse=True
    )

    return {
        "count": len(analyses),
        "analyses": analyses
    }

# -----------------------------------------
# Retrieve previous GeoTrust analysis
# -----------------------------------------

@app.get("/analysis/{analysis_id}")
def get_analysis(
    analysis_id: str
):

    result_file = os.path.join(
        RESULTS_DIR,
        analysis_id,
        "result.json"
    )

    # -------------------------------------
    # Check whether analysis exists
    # -------------------------------------

    if not os.path.exists(
        result_file
    ):
        raise HTTPException(
            status_code=404,
            detail="Analysis not found"
        )

    # -------------------------------------
    # Load stored analysis
    # -------------------------------------

    try:

        with open(
            result_file,
            "r",
            encoding="utf-8"
        ) as file:

            result = json.load(
                file
            )

    except (OSError, json.JSONDecodeError):

        raise HTTPException(
            status_code=500,
            detail="Could not read saved analysis"
        )

    return result