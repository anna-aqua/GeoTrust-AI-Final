import json
import math
import os
import shutil
import uuid
from typing import Optional

import cv2

from fastapi import (
    FastAPI,
    UploadFile,
    File,
    Form,
    HTTPException
)
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from temporal.run_timeline import run_geotrust_analysis
from pydantic import BaseModel

from backend.services.stac_service import (
    search_sentinel2,
    get_sentinel2_scene_assets
)
from backend.services.sentinel_pipeline import (
    run_sentinel_geotrust_pipeline
)
from ai.semantic_retrieval import (
    rank_scenes_semantically
)
from datetime import datetime
from pydantic import BaseModel

# =====================================================
# CONFIGURATION
# =====================================================

UPLOAD_DIR = "uploads"
RESULTS_DIR = "results"

os.makedirs(UPLOAD_DIR, exist_ok=True)
os.makedirs(RESULTS_DIR, exist_ok=True)


# =====================================================
# SENSOR CONFIGURATION
# =====================================================

SENSOR_CONFIG = {

    "sentinel-2": {
        "name": "Sentinel-2",
        "platform": "Copernicus Sentinel-2",
        "modality": "Optical",
        "provider": "ESA / Copernicus",
        "pipeline": "ChangeFormer",
        "ai_compatible": True,
        "status": "SUPPORTED",
        "description":
            "Multispectral optical Earth observation imagery."
    },

    "landsat-c2": {
        "name": "Landsat Collection 2",
        "platform": "Landsat",
        "modality": "Optical",
        "provider": "USGS / NASA",
        "pipeline": "ChangeFormer",
        "ai_compatible": True,
        "status": "SUPPORTED",
        "description":
            "Landsat Collection 2 optical Earth observation imagery."
    },

    "bhuvan": {
        "name": "ISRO Bhuvan",
        "platform": "Bhuvan",
        "modality": "Optical / Geospatial Imagery",
        "provider": "ISRO / NRSC",
        "pipeline": "ChangeFormer",
        "ai_compatible": True,
        "status": "SUPPORTED",
        "description":
            "Optical imagery exported from supported Bhuvan datasets."
    },

    "sentinel-1": {
        "name": "Sentinel-1 SAR",
        "platform": "Copernicus Sentinel-1",
        "modality": "Synthetic Aperture Radar",
        "provider": "ESA / Copernicus",
        "pipeline": "SAR pipeline required",
        "ai_compatible": False,
        "status": "EXPERIMENTAL",
        "description":
            "Radar imagery requiring SAR-specific preprocessing "
            "and a compatible change-detection model."
    }
}


# =====================================================
# GEOREFERENCE CONSTANTS
# =====================================================

GEOREFERENCE_USER_PROVIDED = "USER_PROVIDED"
GEOREFERENCE_UNAVAILABLE = "UNAVAILABLE"

VALID_GEOREFERENCE_STATUSES = {
    GEOREFERENCE_USER_PROVIDED,
    GEOREFERENCE_UNAVAILABLE
}

GEOREFERENCE_METHOD_MAP = "MAP"
GEOREFERENCE_METHOD_MANUAL = "MANUAL"
GEOREFERENCE_METHOD_UNKNOWN = "UNKNOWN"

VALID_GEOREFERENCE_METHODS = {
    GEOREFERENCE_METHOD_MAP,
    GEOREFERENCE_METHOD_MANUAL,
    GEOREFERENCE_METHOD_UNKNOWN
}



# =====================================================
# IMAGE VALIDATION
# =====================================================

# =====================================================
# IMAGE VALIDATION + PREPROCESSING
# =====================================================

TARGET_WIDTH = 256
TARGET_HEIGHT = 256


def validate_images(saved_paths):

    for label, path in saved_paths.items():

        image = cv2.imread(path)

        if image is None:
            raise HTTPException(
                status_code=400,
                detail=f"{label.upper()} is not a valid readable image"
            )

        original_height, original_width = image.shape[:2]

        print(
            f"{label.upper()} original size: "
            f"{original_width}x{original_height}"
        )

        # Choose interpolation depending on resize direction
        if (
            original_width > TARGET_WIDTH
            or original_height > TARGET_HEIGHT
        ):
            interpolation = cv2.INTER_AREA
        else:
            interpolation = cv2.INTER_CUBIC

        resized_image = cv2.resize(
            image,
            (TARGET_WIDTH, TARGET_HEIGHT),
            interpolation=interpolation
        )

        # Overwrite the uploaded image with the normalized version
        success = cv2.imwrite(
            path,
            resized_image
        )

        if not success:
            raise HTTPException(
                status_code=500,
                detail=f"Could not preprocess {label.upper()}"
            )

        print(
            f"{label.upper()} resized to: "
            f"{TARGET_WIDTH}x{TARGET_HEIGHT}"
        )

    return True


# =====================================================
# LOCATION HELPERS / VALIDATION
# =====================================================

def _finite_float(value):

    if value is None:
        return None

    try:
        number = float(value)
    except (TypeError, ValueError):
        return None

    if not math.isfinite(number):
        return None

    return number


def _valid_latitude(value):

    number = _finite_float(value)

    if number is None:
        return None

    if number < -90 or number > 90:
        return None

    return number


def _valid_longitude(value):

    number = _finite_float(value)

    if number is None:
        return None

    if number < -180 or number > 180:
        return None

    return number


def validate_location(latitude, longitude):

    if latitude is None or longitude is None:

        raise HTTPException(
            status_code=400,
            detail=(
                "Latitude and longitude are required for "
                "georeferenced analyses."
            )
        )

    if _valid_latitude(latitude) is None:

        raise HTTPException(
            status_code=400,
            detail="Latitude must be between -90 and 90."
        )

    if _valid_longitude(longitude) is None:

        raise HTTPException(
            status_code=400,
            detail="Longitude must be between -180 and 180."
        )


def build_unknown_location_name(
    location_name: str,
    dataset_name: str,
    sample_name: str
):

    if location_name:
        return location_name

    if dataset_name and sample_name:
        return f"{dataset_name} / {sample_name}"

    if dataset_name:
        return dataset_name

    if sample_name:
        return sample_name

    return "Not Georeferenced"


def normalize_location(result):
    """
    Normalize location metadata when old result.json files are read.

    This function is intentionally read-only: it does not rewrite
    historical result files.

    It supports:
    - current nested result["location"] metadata
    - older flat latitude/longitude/location_name fields
    - old analyses without georeference_status/method
    - benchmark analyses with null coordinates

    Invalid or out-of-range saved coordinates are treated as unavailable.
    No coordinates are fabricated.
    """

    location = result.get("location")

    if not isinstance(location, dict):
        location = {}

    raw_latitude = location.get(
        "latitude",
        result.get("latitude")
    )

    raw_longitude = location.get(
        "longitude",
        result.get("longitude")
    )

    latitude = _valid_latitude(raw_latitude)
    longitude = _valid_longitude(raw_longitude)

    status = (
        location.get("georeference_status") or
        result.get("georeference_status")
    )

    if isinstance(status, str):
        status = status.strip().upper()

    if status not in VALID_GEOREFERENCE_STATUSES:

        status = (
            GEOREFERENCE_USER_PROVIDED
            if latitude is not None and longitude is not None
            else GEOREFERENCE_UNAVAILABLE
        )

    # A USER_PROVIDED record without a valid pair is not safely
    # georeferenced, so expose it as UNAVAILABLE.
    if (
        status == GEOREFERENCE_USER_PROVIDED and
        (latitude is None or longitude is None)
    ):
        status = GEOREFERENCE_UNAVAILABLE

    method = (
        location.get("georeference_method") or
        result.get("georeference_method")
    )

    if isinstance(method, str):
        method = method.strip().upper()

    if status == GEOREFERENCE_UNAVAILABLE:

        latitude = None
        longitude = None
        method = GEOREFERENCE_METHOD_UNKNOWN

    else:

        if method not in {
            GEOREFERENCE_METHOD_MAP,
            GEOREFERENCE_METHOD_MANUAL
        }:
            # Legacy georeferenced analyses did not store whether
            # coordinates came from the map or manual entry.
            method = GEOREFERENCE_METHOD_MANUAL

    dataset_name = (
        location.get("dataset_name") or
        result.get("dataset_name") or
        ""
    )

    sample_name = (
        location.get("sample_name") or
        result.get("sample_name") or
        ""
    )

    name = (
        location.get("name") or
        result.get("location_name") or
        build_unknown_location_name(
            "",
            dataset_name,
            sample_name
        )
    )

    return {
        "name": name,
        "latitude": latitude,
        "longitude": longitude,
        "georeference_status": status,
        "georeference_method": method,
        "dataset_name": dataset_name,
        "sample_name": sample_name
    }

from datetime import datetime
from pydantic import BaseModel


# =====================================================
# SENSOR VALIDATION
# =====================================================

def get_sensor_config(sensor_type):

    sensor_type = sensor_type.strip().lower()

    if sensor_type not in SENSOR_CONFIG:

        raise HTTPException(
            status_code=400,
            detail=(
                "Unsupported sensor. Valid sensors are: "
                "sentinel-2, sentinel-1, landsat-c2, bhuvan."
            )
        )

    return sensor_type, SENSOR_CONFIG[sensor_type]
from typing import List, Optional
# satellite search req model
class SatelliteSearchRequest(BaseModel):
    west: float
    south: float
    east: float
    north: float

    start_date: str
    end_date: str

    max_cloud: float = 20
    max_items: int = 1000

class ArchiveScene(BaseModel):
    id: str
    date: str
    tile: Optional[str] = None
    cloud_cover: Optional[float] = None
    thumbnail: Optional[str] = None
    temporal_label: str


class ArchiveSequenceRequest(BaseModel):
    west: float
    south: float
    east: float
    north: float

    scenes: List[ArchiveScene]

class SemanticSearchRequest(BaseModel):
    query: str
    scenes: list[dict]
    top_k: int = 8
# =====================================================
# APPLICATION
# =====================================================

app = FastAPI(
    title="GeoTrust AI API",
    version="3.2"
)


# =====================================================
# STATIC FILES
# =====================================================




class AnalystReview(BaseModel):
    decision: str
    note: str = ""


@app.post("/analysis/{analysis_id}/review")
def review_analysis(
    analysis_id: str,
    review: AnalystReview
):

    if review.decision not in [
        "CONFIRMED",
        "REJECTED"
    ]:
        raise HTTPException(
            status_code=400,
            detail="Decision must be CONFIRMED or REJECTED"
        )

    safe_analysis_id = os.path.basename(
        analysis_id
    )

    if safe_analysis_id != analysis_id:
        raise HTTPException(
            status_code=400,
            detail="Invalid analysis ID"
        )

    standard_result_file = os.path.join(
    RESULTS_DIR,
    analysis_id,
    "result.json"
)

    live_result_file = os.path.join(
        RESULTS_DIR,
        "live_satellite",
        analysis_id,
        "result.json"
    )

    if os.path.isfile(standard_result_file):

        result_file = standard_result_file

    elif os.path.isfile(live_result_file):

        result_file = live_result_file

    else:

        raise HTTPException(
            status_code=404,
            detail="Analysis not found"
        )

    with open(
        result_file,
        "r",
        encoding="utf-8"
    ) as file:

        result = json.load(file)

    result["analyst_review"] = {
        "decision": review.decision,
        "note": review.note,
        "timestamp": datetime.now().isoformat()
    }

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

    return {
        "success": True,
        "analyst_review":
            result["analyst_review"]
    }

app.mount(
    "/uploads",
    StaticFiles(directory=UPLOAD_DIR),
    name="uploads"
)

app.mount(
    "/results",
    StaticFiles(directory=RESULTS_DIR),
    name="results"
)


# =====================================================
# CORS
# =====================================================

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# =====================================================
# HEALTH CHECK
# =====================================================

@app.get("/")
def home():

    return {
        "message": "GeoTrust AI backend is running",
        "version": "3.2",
        "multi_sensor": True,
        "supports_non_georeferenced": True,
        "supports_georeference_method": True,
        "supports_dataset_metadata": True
    }


# =====================================================
# AVAILABLE SENSORS
# =====================================================

@app.get("/sensors")
def get_sensors():

    sensors = []

    for sensor_id, config in SENSOR_CONFIG.items():

        sensors.append({
            "id": sensor_id,
            **config
        })

    return {
        "count": len(sensors),
        "sensors": sensors
    }

@app.post("/satellite/semantic-search")
def semantic_satellite_search(
    request: SemanticSearchRequest
):
    """
    Rank already-retrieved Sentinel-2 observations
    using text-image semantic similarity.

    Semantic ranking is performed on preview imagery
    only. It does not confirm physical land-cover
    change.
    """

    query = request.query.strip()

    if not query:
        raise HTTPException(
            status_code=400,
            detail="Semantic query cannot be empty."
        )

    if not request.scenes:
        raise HTTPException(
            status_code=400,
            detail="No satellite scenes supplied."
        )

    try:

        ranked = rank_scenes_semantically(
            query=query,
            scenes=request.scenes,
            top_k=min(
                request.top_k,
                12
            ),
            max_candidates=24
        )

        return {
            "status": "completed",
            "query": query,
            "candidate_scene_count":
                min(
                    len(request.scenes),
                    24
                ),
            "result_count":
                len(ranked),
            "results":
                ranked,
            "interpretation":
                (
                    "Scenes are ranked using CLIP "
                    "text-image similarity on preview "
                    "imagery. Semantic relevance is "
                    "a retrieval score, not a change "
                    "confirmation or calibrated "
                    "probability."
                )
        }

    except Exception as error:

        print(
            "Semantic retrieval error:",
            error
        )

        raise HTTPException(
            status_code=500,
            detail=str(error)
        )

@app.post("/satellite/sequence")
def accept_satellite_sequence(
    request: ArchiveSequenceRequest
):
    # -----------------------------------------
    # VALIDATE T1-T4
    # -----------------------------------------

    if len(request.scenes) != 4:
        raise HTTPException(
            status_code=400,
            detail="Exactly four scenes are required: T1, T2, T3 and T4."
        )


    expected_labels = [
        "T1",
        "T2",
        "T3",
        "T4"
    ]


    received_labels = [
        scene.temporal_label
        for scene in request.scenes
    ]


    if received_labels != expected_labels:

        raise HTTPException(
            status_code=400,
            detail="Scenes must be ordered as T1, T2, T3, T4."
        )


    dates = [
        scene.date
        for scene in request.scenes
    ]


    if dates != sorted(dates):

        raise HTTPException(
            status_code=400,
            detail="T1–T4 scenes must be chronological."
        )


    # -----------------------------------------
    # CREATE UNIQUE LIVE ANALYSIS
    # -----------------------------------------

    analysis_id = str(
        uuid.uuid4()
    )


    output_dir = (
        f"results/live_satellite/"
        f"{analysis_id}"
    )


    try:

        # Convert Pydantic scene objects
        # into normal dictionaries.
        scenes = [
            scene.model_dump()
            for scene in request.scenes
        ]


        result = run_sentinel_geotrust_pipeline(

            scenes=scenes,

            west=request.west,
            south=request.south,
            east=request.east,
            north=request.north,

            output_dir=output_dir
        )


        return {

            "status":
                "completed",

            "analysis_id":
                analysis_id,

            "message":
                "Live Sentinel-2 spectral analysis completed.",

            "method":
                result["method"],

            "aoi": {
                "west":
                    request.west,

                "south":
                    request.south,

                "east":
                    request.east,

                "north":
                    request.north
            },

            "scenes": [
                scene.model_dump()
                for scene in request.scenes
            ],

            "results": {

                "raw_change_percent":
                    result[
                        "raw_change_percent"
                    ],

                "refined_change_percent":
                    result[
                        "refined_change_percent"
                    ],

                "candidate_area_ha":
                    result[
                        "candidate_area_ha"
                    ],

                "candidate_regions":
                    result[
                        "candidate_regions"
                    ],

                "removed_small_regions":
                    result[
                        "removed_small_regions"
                    ],

                "refined_mask_url":
                    (
                        f"/results/live_satellite/"
                        f"{analysis_id}/spectral/"
                        f"persistent_loss_refined.tif"
                    ),
                "overlay_url":
                    (
                        f"/results/live_satellite/"
                        f"{analysis_id}/spectral/"
                        f"T4_persistent_loss_overlay.png"
                    ),
                "first_appearance":
                    result["first_appearance"],

                "persistence_to_t4_percent":
                    result["persistence_to_t4_percent"],

                "continuous_t2_t4_percent":
                    result["continuous_t2_t4_percent"],

                "temporal_timeline":
                    result["temporal_timeline"],


                "live_geotrust_score":
                    result["live_geotrust_score"],

                "live_geotrust_status":
                    result["live_geotrust_status"],

                "live_score_components":
                    result["live_score_components"],

                "live_score_weights":
                    result["live_score_weights"],

                
            },

            "interpretation":
                (
                    "Persistent vegetation-loss candidate "
                    "screening. Candidate spectral change "
                    "only; not confirmed land-cover change."
                )
        }


    except Exception as error:

        print(
            "Live Sentinel pipeline error:",
            error
        )

        raise HTTPException(
            status_code=500,
            detail=(
                "Live Sentinel analysis failed: "
                f"{str(error)}"
            )
        )

@app.get("/satellite/scene-assets/{scene_id}")
def satellite_scene_assets(scene_id: str):
    try:
        return get_sentinel2_scene_assets(
            scene_id
        )

    except Exception as error:
        raise HTTPException(
            status_code=500,
            detail=f"Scene asset lookup failed: {str(error)}"
        )

# =====================================================
# LIVE SATELLITE SEARCH
# =====================================================

@app.post("/satellite/search")
def satellite_search(
    request: SatelliteSearchRequest
):

    try:

        result = search_sentinel2(
            west=request.west,
            south=request.south,
            east=request.east,
            north=request.north,
            start_date=request.start_date,
            end_date=request.end_date,
            max_cloud=request.max_cloud,
            max_items=request.max_items
        )

        return result

    except Exception as error:

        raise HTTPException(
            status_code=500,
            detail=f"Satellite search failed: {str(error)}"
        )

# =====================================================
# RUN ANALYSIS
# =====================================================

@app.post("/analysis")
def analyze_images(

    t1: UploadFile = File(...),
    t2: UploadFile = File(...),
    t3: UploadFile = File(...),
    t4: UploadFile = File(...),

    # Backward compatible defaults:
    # older frontends always sent a name + real coordinates.
    location_name: str = Form(""),
    latitude: Optional[float] = Form(None),
    longitude: Optional[float] = Form(None),

    georeference_status: str = Form(
        GEOREFERENCE_USER_PROVIDED
    ),

    georeference_method: str = Form(
        GEOREFERENCE_METHOD_MANUAL
    ),

    dataset_name: str = Form(""),
    sample_name: str = Form(""),

    sensor_type: str = Form("sentinel-2")
):

    # -------------------------------------------------
    # Normalize submitted metadata
    # -------------------------------------------------

    location_name = (location_name or "").strip()
    dataset_name = (dataset_name or "").strip()
    sample_name = (sample_name or "").strip()

    georeference_status = (
        georeference_status or
        GEOREFERENCE_USER_PROVIDED
    ).strip().upper()

    georeference_method = (
        georeference_method or
        GEOREFERENCE_METHOD_MANUAL
    ).strip().upper()

    # -------------------------------------------------
    # Validate georeference status
    # -------------------------------------------------

    if georeference_status not in VALID_GEOREFERENCE_STATUSES:

        raise HTTPException(
            status_code=400,
            detail=(
                "georeference_status must be USER_PROVIDED "
                "or UNAVAILABLE."
            )
        )

    # -------------------------------------------------
    # Validate location according to mode
    # -------------------------------------------------

    if georeference_status == GEOREFERENCE_USER_PROVIDED:

        if georeference_method not in {
            GEOREFERENCE_METHOD_MAP,
            GEOREFERENCE_METHOD_MANUAL
        }:

            raise HTTPException(
                status_code=400,
                detail=(
                    "Georeferenced analyses must use "
                    "georeference_method MAP or MANUAL."
                )
            )

        if not location_name:

            raise HTTPException(
                status_code=400,
                detail=(
                    "Location name is required for "
                    "georeferenced analyses."
                )
            )

        validate_location(
            latitude,
            longitude
        )

        # Canonical values after validation.
        latitude = float(latitude)
        longitude = float(longitude)

        # Dataset/sample metadata only applies to unknown-location
        # benchmark mode.
        dataset_name = ""
        sample_name = ""

    else:

        # Unknown location / benchmark dataset:
        # discard any accidental coordinates sent by a client.
        latitude = None
        longitude = None
        georeference_method = GEOREFERENCE_METHOD_UNKNOWN

        location_name = build_unknown_location_name(
            location_name,
            dataset_name,
            sample_name
        )

    # -------------------------------------------------
    # Validate sensor
    # -------------------------------------------------

    sensor_type, sensor_config = get_sensor_config(
        sensor_type
    )

    # -------------------------------------------------
    # Protect ChangeFormer from unsupported SAR input
    # -------------------------------------------------

    if not sensor_config["ai_compatible"]:

        raise HTTPException(
            status_code=400,
            detail=(
                f"{sensor_config['name']} is registered in GeoTrust, "
                "but the current ChangeFormer pipeline is trained for "
                "optical imagery. Sentinel-1 SAR requires SAR-specific "
                "preprocessing and a compatible model."
            )
        )

    # -------------------------------------------------
    # Analysis ID
    # -------------------------------------------------

    analysis_id = str(
        uuid.uuid4()
    )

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

    # -------------------------------------------------
    # Save images
    # -------------------------------------------------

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
                detail=f"{label.upper()} must be PNG or JPEG"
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

    # -------------------------------------------------
    # Validate imagery
    # -------------------------------------------------

    validate_images(
        saved_paths
    )

    # -------------------------------------------------
    # Run GeoTrust
    #
    # IMPORTANT:
    # Geographic metadata is NOT passed into this function.
    # ChangeFormer and the GeoTrust score remain untouched.
    # -------------------------------------------------

    try:

        result = run_geotrust_analysis(
            saved_paths["t1"],
            saved_paths["t2"],
            saved_paths["t3"],
            saved_paths["t4"],
            analysis_id=analysis_id
        )
        result["analysis_id"] = analysis_id

    except Exception as error:

        raise HTTPException(
            status_code=500,
            detail=f"GeoTrust analysis failed: {str(error)}"
        )

    # -------------------------------------------------
    # Sensor provenance
    # -------------------------------------------------

    result["sensor"] = {

        "id":
            sensor_type,

        "name":
            sensor_config["name"],

        "platform":
            sensor_config["platform"],

        "modality":
            sensor_config["modality"],

        "provider":
            sensor_config["provider"],

        "pipeline":
            sensor_config["pipeline"],

        "status":
            sensor_config["status"],

        "ai_compatible":
            sensor_config["ai_compatible"]
    }

    # -------------------------------------------------
    # Geographic metadata
    # -------------------------------------------------

    result["location"] = {

        "name":
            location_name,

        "latitude":
            latitude,

        "longitude":
            longitude,

        "georeference_status":
            georeference_status,

        "georeference_method":
            georeference_method,

        "dataset_name":
            dataset_name,

        "sample_name":
            sample_name
    }

    # Flat compatibility fields.
    # These make old/new frontend code and old result readers easier
    # to support without changing the AI pipeline.
    result["location_name"] = location_name
    result["latitude"] = latitude
    result["longitude"] = longitude
    result["georeference_status"] = georeference_status
    result["georeference_method"] = georeference_method
    result["dataset_name"] = dataset_name
    result["sample_name"] = sample_name

    # -------------------------------------------------
    # Image URLs
    # -------------------------------------------------

    result["images"] = {

        "t1":
            f"/uploads/{analysis_id}/t1{extensions['t1']}",

        "t2":
            f"/uploads/{analysis_id}/t2{extensions['t2']}",

        "t3":
            f"/uploads/{analysis_id}/t3{extensions['t3']}",

        "t4":
            f"/uploads/{analysis_id}/t4{extensions['t4']}"
    }

    # -------------------------------------------------
    # Mask URLs
    # -------------------------------------------------

    result["mask_urls"] = {

        "t1":
            f"/results/{analysis_id}/t1_mask.png",

        "t2":
            f"/results/{analysis_id}/t2_mask.png",

        "t3":
            f"/results/{analysis_id}/t3_mask.png",

        "t4":
            f"/results/{analysis_id}/t4_mask.png"
    }

    # -------------------------------------------------
    # Overlay URLs
    # -------------------------------------------------

    result["overlay_urls"] = {

        "t2":
            f"/results/{analysis_id}/t2_overlay.png",

        "t3":
            f"/results/{analysis_id}/t3_overlay.png",

        "t4":
            f"/results/{analysis_id}/t4_overlay.png"
    }

    # -------------------------------------------------
    # Save result
    # -------------------------------------------------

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


# =====================================================
# LIST SAVED ANALYSES
# =====================================================

@app.get("/analyses")
def list_analyses():

    analyses = []

    if not os.path.exists(
        RESULTS_DIR
    ):

        return {
            "count": 0,
            "analyses": []
        }

    for analysis_id in os.listdir(
        RESULTS_DIR
    ):

        analysis_dir = os.path.join(
            RESULTS_DIR,
            analysis_id
        )

        result_file = os.path.join(
            analysis_dir,
            "result.json"
        )

        if not os.path.isfile(
            result_file
        ):
            continue

        try:

            with open(
                result_file,
                "r",
                encoding="utf-8"
            ) as file:

                result = json.load(
                    file
                )

            normalized_location = normalize_location(
                result
            )

            analyses.append({

                "analysis_id":
                    result.get(
                        "analysis_id",
                        analysis_id
                    ),

                "geotrust_score":
                    result.get(
                        "geotrust_score"
                    ),

                "status":
                    result.get(
                        "status"
                    ),

                "first_appearance":
                    result.get(
                        "first_appearance"
                    ),

                "persistence":
                    result.get(
                        "persistence"
                    ),

                "model_confidence":
                    result.get(
                        "model_confidence"
                    ),

                "image_quality":
                    result.get(
                        "image_quality"
                    ),

                "spatial_consistency":
                    result.get(
                        "spatial_consistency"
                    ),

                "location":
                    normalized_location,

                # Flat compatibility values.
                "location_name":
                    normalized_location["name"],

                "latitude":
                    normalized_location["latitude"],

                "longitude":
                    normalized_location["longitude"],

                "georeference_status":
                    normalized_location["georeference_status"],

                "georeference_method":
                    normalized_location["georeference_method"],

                "dataset_name":
                    normalized_location["dataset_name"],

                "sample_name":
                    normalized_location["sample_name"],

                "sensor":
                    result.get(
                        "sensor"
                    ),

                "images":
                    result.get(
                        "images",
                        {}
                    )
            })

        except (
            OSError,
            json.JSONDecodeError
        ):

            continue

    # -------------------------------------------------
    # Newest first
    # -------------------------------------------------

    def modified_time(item):

        path = os.path.join(
            RESULTS_DIR,
            item["analysis_id"],
            "result.json"
        )

        try:

            return os.path.getmtime(
                path
            )

        except OSError:

            return 0

    analyses.sort(
        key=modified_time,
        reverse=True
    )

    return {
        "count":
            len(analyses),

        "analyses":
            analyses
    }


# =====================================================
# GET SAVED ANALYSIS
# =====================================================

@app.get("/analysis/{analysis_id}")
def get_analysis(
    analysis_id: str
):

    # Protect against path traversal

    safe_analysis_id = os.path.basename(
        analysis_id
    )

    if safe_analysis_id != analysis_id:

        raise HTTPException(
            status_code=400,
            detail="Invalid analysis ID"
        )

    result_file = os.path.join(
        RESULTS_DIR,
        analysis_id,
        "result.json"
    )

    if not os.path.isfile(
        result_file
    ):

        raise HTTPException(
            status_code=404,
            detail="Analysis not found"
        )

    try:

        with open(
            result_file,
            "r",
            encoding="utf-8"
        ) as file:

            result = json.load(
                file
            )

    except (
        OSError,
        json.JSONDecodeError
    ):

        raise HTTPException(
            status_code=500,
            detail="Could not read saved analysis"
        )

    # Normalize old location metadata on the way out only.
    # The historical result.json file itself is not modified.
    normalized_location = normalize_location(
        result
    )

    result["location"] = normalized_location

    # Flat compatibility fields.
    result["location_name"] = normalized_location["name"]
    result["latitude"] = normalized_location["latitude"]
    result["longitude"] = normalized_location["longitude"]
    result["georeference_status"] = normalized_location[
        "georeference_status"
    ]
    result["georeference_method"] = normalized_location[
        "georeference_method"
    ]
    result["dataset_name"] = normalized_location["dataset_name"]
    result["sample_name"] = normalized_location["sample_name"]

    return result
