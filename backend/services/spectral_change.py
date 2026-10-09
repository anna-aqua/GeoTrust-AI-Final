import json
from pathlib import Path
import cv2
import numpy as np
import rasterio

def calculate_scl_valid_mask(scl_path: str):
    """
    Create a valid-pixel mask from Sentinel-2 SCL.

    Excluded classes:
        0  No data
        1  Saturated / defective
        2  Dark / shadow
        3  Cloud shadow
        7  Unclassified
        8  Medium probability cloud
        9  High probability cloud
        10 Thin cirrus
        11 Snow / ice

    Retained classes:
        4 Vegetation
        5 Bare soil / non-vegetated
        6 Water
    """

    with rasterio.open(scl_path) as src:
        scl = src.read(1)

    accepted_classes = [
        4,
        5,
        6
    ]

    return np.isin(
        scl,
        accepted_classes
    )

def calculate_ndvi(multispectral_path: str):
    """
    Calculate NDVI from an aligned Sentinel-2 image.

    Band 1 = Red B04
    Band 4 = NIR B08

    NDVI = (NIR - Red) / (NIR + Red)
    """

    with rasterio.open(multispectral_path) as src:

        red = src.read(1).astype(np.float32)
        nir = src.read(4).astype(np.float32)

        valid = (
            (red > 0)
            &
            (nir > 0)
        )

        denominator = nir + red

        valid &= denominator != 0

        ndvi = np.full(
            red.shape,
            np.nan,
            dtype=np.float32
        )

        ndvi[valid] = (
            nir[valid] - red[valid]
        ) / denominator[valid]


    return ndvi


def summarize_ndvi(ndvi):
    """
    Return basic statistics for valid NDVI pixels.
    """

    values = ndvi[
        np.isfinite(ndvi)
    ]

    if values.size == 0:
        raise ValueError(
            "No valid NDVI pixels found."
        )

    return {
        "mean": float(np.mean(values)),
        "median": float(np.median(values)),
        "p05": float(np.percentile(values, 5)),
        "p25": float(np.percentile(values, 25)),
        "p75": float(np.percentile(values, 75)),
        "p95": float(np.percentile(values, 95)),
        "min": float(np.min(values)),
        "max": float(np.max(values))
    }


def compare_ndvi(reference_ndvi, comparison_ndvi):
    """
    Compare NDVI between two aligned dates.

    Positive delta:
        vegetation index increased

    Negative delta:
        vegetation index decreased
    """

    valid = (
        np.isfinite(reference_ndvi)
        &
        np.isfinite(comparison_ndvi)
    )

    delta = np.full(
        reference_ndvi.shape,
        np.nan,
        dtype=np.float32
    )

    delta[valid] = (
        comparison_ndvi[valid]
        -
        reference_ndvi[valid]
    )


    values = delta[
        np.isfinite(delta)
    ]


    absolute_values = np.abs(
        values
    )


    return {
        "delta": delta,

        "statistics": {
            "mean_delta":
                float(np.mean(values)),

            "median_delta":
                float(np.median(values)),

            "mean_absolute_delta":
                float(np.mean(absolute_values)),

            "abs_p50":
                float(
                    np.percentile(
                        absolute_values,
                        50
                    )
                ),

            "abs_p75":
                float(
                    np.percentile(
                        absolute_values,
                        75
                    )
                ),

            "abs_p90":
                float(
                    np.percentile(
                        absolute_values,
                        90
                    )
                ),

            "abs_p95":
                float(
                    np.percentile(
                        absolute_values,
                        95
                    )
                ),

            "abs_p99":
                float(
                    np.percentile(
                        absolute_values,
                        99
                    )
                ),
            "p01":
                float(
                    np.percentile(
                        values,
                        1
                    )
                ),

            "p05":
                float(
                    np.percentile(
                        values,
                        5
                    )
                ),

            "p10":
                float(
                    np.percentile(
                        values,
                        10
                    )
                ),

            "p90":
                float(
                    np.percentile(
                        values,
                        90
                    )
                ),

            "p95":
                float(
                    np.percentile(
                        values,
                        95
                    )
                ),

            "p99":
                float(
                    np.percentile(
                        values,
                        99
                    )
                ),

            "loss_over_0_2_percent":
                float(
                    np.mean(
                        values <= -0.20
                    ) * 100
                ),

            "loss_over_0_3_percent":
                float(
                    np.mean(
                        values <= -0.30
                    ) * 100
                ),

            "gain_over_0_2_percent":
                float(
                    np.mean(
                        values >= 0.20
                    ) * 100
                ),

            "gain_over_0_3_percent":
                float(
                    np.mean(
                        values >= 0.30
                    ) * 100
                ),
        }
    }

def detect_persistent_vegetation_loss(
    t1_path: str,
    t2_path: str,
    t3_path: str,
    t4_path: str,
    output_path: str,

    t1_scl_path: str = None,
    t2_scl_path: str = None,
    t3_scl_path: str = None,
    t4_scl_path: str = None,

    baseline_ndvi_threshold: float = 0.30,
    loss_threshold: float = 0.20
):
    """
    Detect persistent vegetation-loss candidates.

    Rules:
    1. Pixel was vegetated in T1.
    2. T4 shows NDVI loss relative to T1.
    3. At least T2 or T3 also shows similar loss.

    This is a spectral change candidate mask,
    not ground-truth land-cover classification.
    """

    t1 = calculate_ndvi(t1_path)
    t2 = calculate_ndvi(t2_path)
    t3 = calculate_ndvi(t3_path)
    t4 = calculate_ndvi(t4_path)


    valid = (
        np.isfinite(t1)
        &
        np.isfinite(t2)
        &
        np.isfinite(t3)
        &
        np.isfinite(t4)
    )

        # -----------------------------------------
    # SCL QUALITY FILTER
    # -----------------------------------------

    scl_paths = [
        t1_scl_path,
        t2_scl_path,
        t3_scl_path,
        t4_scl_path
    ]

    if all(scl_paths):

        scl_valid = (
            calculate_scl_valid_mask(
                t1_scl_path
            )
            &
            calculate_scl_valid_mask(
                t2_scl_path
            )
            &
            calculate_scl_valid_mask(
                t3_scl_path
            )
            &
            calculate_scl_valid_mask(
                t4_scl_path
            )
        )

        valid &= scl_valid

    delta_t2 = t2 - t1
    delta_t3 = t3 - t1
    delta_t4 = t4 - t1


    # Vegetated baseline
    baseline_vegetation = (
        t1 >= baseline_ndvi_threshold
    )


    # Significant vegetation loss
    loss_t2 = (
        delta_t2 <= -loss_threshold
    )

    loss_t3 = (
        delta_t3 <= -loss_threshold
    )

    loss_t4 = (
        delta_t4 <= -loss_threshold
    )


    # T4 must confirm the loss.
    # At least one earlier observation must also
    # contain the same directional change.
    persistent_loss = (
        valid
        &
        baseline_vegetation
        &
        loss_t4
        &
        (
            loss_t2
            |
            loss_t3
        )
    )


    mask = (
        persistent_loss.astype(
            np.uint8
        ) * 255
    )


    changed_pixels = int(
        persistent_loss.sum()
    )

    valid_pixels = int(
        valid.sum()
    )


    percentage = (
        changed_pixels
        / valid_pixels
        * 100
        if valid_pixels
        else 0
    )


    # Use T1 georeferencing for output
    with rasterio.open(
        t1_path
    ) as src:

        profile = src.profile.copy()


    profile.update(
        driver="GTiff",
        count=1,
        dtype="uint8",
        nodata=0,
        compress="deflate"
    )


    output = Path(
        output_path
    )

    output.parent.mkdir(
        parents=True,
        exist_ok=True
    )


    with rasterio.open(
        output,
        "w",
        **profile
    ) as dst:

        dst.write(
            mask,
            1
        )


    return {
        "output": str(output),

        "changed_pixels":
            changed_pixels,

        "valid_pixels":
            valid_pixels,

        "persistent_loss_percent":
            round(
                float(percentage),
                4
            ),

        "baseline_ndvi_threshold":
            baseline_ndvi_threshold,

        "loss_threshold":
            loss_threshold,

        "rule":
            "T1 NDVI >= baseline threshold AND T4 loss AND (T2 loss OR T3 loss)"
    }

def refine_persistent_loss_mask(
    input_path: str,
    output_path: str,
    min_component_pixels: int = 20
):
    """
    Remove very small disconnected candidate regions.

    This is a spatial coherence filter.
    The minimum component size is a tunable
    prototype parameter, not a universal threshold.
    """

    with rasterio.open(input_path) as src:

        mask = src.read(1)

        profile = src.profile.copy()

        pixel_width = abs(
            src.transform.a
        )

        pixel_height = abs(
            src.transform.e
        )


    binary = (
        mask > 0
    ).astype(np.uint8)


    num_labels, labels, stats, _ = (
        cv2.connectedComponentsWithStats(
            binary,
            connectivity=8
        )
    )


    refined = np.zeros_like(
        binary,
        dtype=np.uint8
    )


    kept_components = 0
    removed_components = 0


    for label in range(
        1,
        num_labels
    ):

        area = stats[
            label,
            cv2.CC_STAT_AREA
        ]


        if area >= min_component_pixels:

            refined[
                labels == label
            ] = 1

            kept_components += 1

        else:

            removed_components += 1


    changed_pixels = int(
        refined.sum()
    )


    total_pixels = int(
        binary.size
    )


    changed_percent = (
        changed_pixels
        / total_pixels
        * 100
    )


    pixel_area_m2 = (
        pixel_width
        *
        pixel_height
    )


    changed_area_ha = (
        changed_pixels
        *
        pixel_area_m2
        /
        10000
    )


    output_mask = (
        refined * 255
    ).astype(np.uint8)


    output = Path(
        output_path
    )

    output.parent.mkdir(
        parents=True,
        exist_ok=True
    )


    profile.update(
        driver="GTiff",
        count=1,
        dtype="uint8",
        nodata=0,
        compress="deflate"
    )


    with rasterio.open(
        output,
        "w",
        **profile
    ) as dst:

        dst.write(
            output_mask,
            1
        )


    return {
        "output":
            str(output),

        "min_component_pixels":
            min_component_pixels,

        "kept_components":
            kept_components,

        "removed_components":
            removed_components,

        "changed_pixels":
            changed_pixels,

        "changed_percent":
            round(
                float(changed_percent),
                4
            ),

        "changed_area_ha":
            round(
                float(changed_area_ha),
                2
            )
    }

def create_persistent_loss_overlay(
    base_multispectral_path: str,
    mask_path: str,
    normalization_path: str,
    output_path: str,
    alpha: float = 0.55
):
    """
    Create a visual RGB overlay of the refined
    persistent vegetation-loss candidate mask.

    Red areas = persistent spectral-loss candidates.
    """

    # -----------------------------------------
    # READ RGB FROM SENTINEL-2
    # -----------------------------------------

    with rasterio.open(
        base_multispectral_path
    ) as src:

        rgb_data = src.read(
            [1, 2, 3]
        ).astype(np.float32)


    # -----------------------------------------
    # LOAD SHARED TEMPORAL NORMALIZATION
    # -----------------------------------------

    with open(
        normalization_path,
        "r",
        encoding="utf-8"
    ) as file:

        metadata = json.load(
            file
        )


    lower = np.array(
        [
            metadata["rgb_lower"]["red"],
            metadata["rgb_lower"]["green"],
            metadata["rgb_lower"]["blue"]
        ],
        dtype=np.float32
    )


    upper = np.array(
        [
            metadata["rgb_upper"]["red"],
            metadata["rgb_upper"]["green"],
            metadata["rgb_upper"]["blue"]
        ],
        dtype=np.float32
    )


    height = rgb_data.shape[1]
    width = rgb_data.shape[2]


    rgb = np.zeros(
        (
            height,
            width,
            3
        ),
        dtype=np.uint8
    )


    # -----------------------------------------
    # APPLY SAME NORMALIZATION USED EARLIER
    # -----------------------------------------

    for band_index in range(3):

        denominator = (
            upper[band_index]
            -
            lower[band_index]
        )


        normalized = (
            (
                rgb_data[band_index]
                -
                lower[band_index]
            )
            /
            denominator
        )


        normalized = np.clip(
            normalized,
            0,
            1
        )


        rgb[:, :, band_index] = (
            normalized * 255
        ).astype(np.uint8)


    # -----------------------------------------
    # READ REFINED MASK
    # -----------------------------------------

    with rasterio.open(
        mask_path
    ) as src:

        mask = src.read(1)


    if (
        mask.shape[0] != height
        or
        mask.shape[1] != width
    ):

        raise ValueError(
            "Mask and Sentinel image dimensions do not match."
        )


    changed = (
        mask > 0
    )


    # -----------------------------------------
    # CREATE RED OVERLAY
    # -----------------------------------------

    overlay = rgb.copy()


    red = np.array(
        [255, 0, 0],
        dtype=np.float32
    )


    overlay[
        changed
    ] = (
        (
            overlay[
                changed
            ].astype(np.float32)
            *
            (1.0 - alpha)
        )
        +
        (
            red
            *
            alpha
        )
    ).astype(np.uint8)


    # -----------------------------------------
    # SAVE PNG
    # -----------------------------------------

    output = Path(
        output_path
    )

    output.parent.mkdir(
        parents=True,
        exist_ok=True
    )


    cv2.imwrite(
        str(output),
        cv2.cvtColor(
            overlay,
            cv2.COLOR_RGB2BGR
        )
    )


    return {
        "output":
            str(output),

        "width":
            width,

        "height":
            height,

        "overlay_pixels":
            int(
                changed.sum()
            ),

        "alpha":
            alpha
    }

def analyze_temporal_loss_evidence(
    t1_path: str,
    t2_path: str,
    t3_path: str,
    t4_path: str,

    t1_scl_path: str = None,
    t2_scl_path: str = None,
    t3_scl_path: str = None,
    t4_scl_path: str = None,

    baseline_ndvi_threshold: float = 0.30,
    loss_threshold: float = 0.20
):
    """
    Analyze when spectral vegetation-loss evidence appears
    and whether earlier evidence persists to T4.

    This describes candidate spectral evidence,
    not confirmed land-cover change.
    """

    t1 = calculate_ndvi(t1_path)
    t2 = calculate_ndvi(t2_path)
    t3 = calculate_ndvi(t3_path)
    t4 = calculate_ndvi(t4_path)


    valid = (
        np.isfinite(t1)
        &
        np.isfinite(t2)
        &
        np.isfinite(t3)
        &
        np.isfinite(t4)
    )


    # -----------------------------------------
    # APPLY SCL QUALITY FILTER
    # -----------------------------------------

    scl_paths = [
        t1_scl_path,
        t2_scl_path,
        t3_scl_path,
        t4_scl_path
    ]


    if all(scl_paths):

        valid &= (
            calculate_scl_valid_mask(
                t1_scl_path
            )
            &
            calculate_scl_valid_mask(
                t2_scl_path
            )
            &
            calculate_scl_valid_mask(
                t3_scl_path
            )
            &
            calculate_scl_valid_mask(
                t4_scl_path
            )
        )


    baseline = (
        valid
        &
        (t1 >= baseline_ndvi_threshold)
    )


    delta_t2 = t2 - t1
    delta_t3 = t3 - t1
    delta_t4 = t4 - t1


    loss_t2 = (
        baseline
        &
        (delta_t2 <= -loss_threshold)
    )

    loss_t3 = (
        baseline
        &
        (delta_t3 <= -loss_threshold)
    )

    loss_t4 = (
        baseline
        &
        (delta_t4 <= -loss_threshold)
    )


    baseline_pixels = int(
        baseline.sum()
    )


    def percent(mask):
        if baseline_pixels == 0:
            return 0.0

        return float(
            mask.sum()
            /
            baseline_pixels
            *
            100
        )


    timeline = {
        "T1": {
            "status":
                "BASELINE",

            "loss_percent":
                0.0
        },

        "T2": {
            "status":
                (
                    "LOSS EVIDENCE"
                    if loss_t2.any()
                    else "NO LOSS EVIDENCE"
                ),

            "loss_percent":
                round(
                    percent(loss_t2),
                    4
                )
        },

        "T3": {
            "status":
                (
                    "LOSS EVIDENCE"
                    if loss_t3.any()
                    else "NO LOSS EVIDENCE"
                ),

            "loss_percent":
                round(
                    percent(loss_t3),
                    4
                )
        },

        "T4": {
            "status":
                (
                    "LOSS EVIDENCE"
                    if loss_t4.any()
                    else "NO LOSS EVIDENCE"
                ),

            "loss_percent":
                round(
                    percent(loss_t4),
                    4
                )
        }
    }


    # -----------------------------------------
    # EARLIEST OBSERVATION WITH LOSS EVIDENCE
    # -----------------------------------------

    first_appearance = None

    for label, mask in [
        ("T2", loss_t2),
        ("T3", loss_t3),
        ("T4", loss_t4)
    ]:

        if mask.any():

            first_appearance = label

            break


    # -----------------------------------------
    # PERSISTENCE TO LATEST OBSERVATION
    #
    # Earlier evidence = pixels appearing
    # in T2 or T3.
    #
    # Persistent evidence = those pixels
    # also satisfying the loss rule in T4.
    # -----------------------------------------

    earlier_evidence = (
        loss_t2
        |
        loss_t3
    )


    persistent_to_t4 = (
        earlier_evidence
        &
        loss_t4
    )


    earlier_pixels = int(
        earlier_evidence.sum()
    )


    persistent_pixels = int(
        persistent_to_t4.sum()
    )


    persistence_percent = (
        persistent_pixels
        /
        earlier_pixels
        *
        100

        if earlier_pixels > 0
        else 0.0
    )


    # Strict evidence present at all later dates
    continuous = (
        loss_t2
        &
        loss_t3
        &
        loss_t4
    )


    continuous_percent = (
        int(continuous.sum())
        /
        earlier_pixels
        *
        100

        if earlier_pixels > 0
        else 0.0
    )

    valid_pixel_percent = (
        int(valid.sum())
        /
        valid.size
        *
        100
    )


    return {
        "first_appearance":
            first_appearance,

        "persistence_to_t4_percent":
            round(
                float(persistence_percent),
                2
            ),

        "continuous_t2_t4_percent":
            round(
                float(continuous_percent),
                2
            ),

        "baseline_vegetation_pixels":
            baseline_pixels,

        "earlier_candidate_pixels":
            earlier_pixels,

        "persistent_candidate_pixels":
            persistent_pixels,

        "timeline":
            timeline,

        "valid_pixel_percent":
            round(
                float(valid_pixel_percent),
                2
            ),

        "interpretation":
            (
                "First appearance is the earliest observation "
                "with candidate NDVI-loss evidence. Persistence "
                "measures how much T2/T3 candidate evidence is "
                "still present at T4."
            )
    }

def calculate_live_geotrust_score(
    persistence_percent: float,
    continuous_percent: float,
    quality_percent: float,
    spatial_coherence_percent: float
):
    """
    Prototype evidence score for the live Sentinel-2 branch.

    Components:
        40% persistence to T4
        25% continuous T2-T4 evidence
        20% SCL-valid image quality
        15% spatial coherence

    The numeric weighted score is preserved.

    Evidence guards can lower the final categorical
    status when temporal or spatial evidence is weak.

    This is an explainable prototype score,
    not a calibrated probability.
    """

    components = {
        "persistence": max(
            0.0,
            min(100.0, float(persistence_percent))
        ),

        "temporal_continuity": max(
            0.0,
            min(100.0, float(continuous_percent))
        ),

        "image_quality": max(
            0.0,
            min(100.0, float(quality_percent))
        ),

        "spatial_coherence": max(
            0.0,
            min(100.0, float(spatial_coherence_percent))
        )
    }


    # =================================================
    # WEIGHTED SCORE
    # =================================================

    score = (
        0.40 * components["persistence"]
        + 0.25 * components["temporal_continuity"]
        + 0.20 * components["image_quality"]
        + 0.15 * components["spatial_coherence"]
    )


    # =================================================
    # BASE SCORE BAND
    # =================================================

    if score >= 85:
        base_status = "VERIFIED EVIDENCE"

    elif score >= 70:
        base_status = "HIGH EVIDENCE"

    elif score >= 40:
        base_status = "REVIEW"

    else:
        base_status = "LOW EVIDENCE"


    status = base_status


    # =================================================
    # TEMPORAL CONSISTENCY GUARD
    # =================================================

    continuity = components["temporal_continuity"]

    temporal_guard_applied = False
    temporal_guard_reason = None


    # Extremely weak continuous evidence:
    # cap at REVIEW.
    if (
        continuity < 5.0
        and status in {
            "HIGH EVIDENCE",
            "VERIFIED EVIDENCE"
        }
    ):
        status = "REVIEW"

        temporal_guard_applied = True

        temporal_guard_reason = (
            "Very low continuous T2-T4 evidence "
            f"({continuity:.2f}%). "
            "Analyst review is required."
        )


    # Limited continuity:
    # VERIFIED is not allowed.
    elif (
        continuity < 20.0
        and status == "VERIFIED EVIDENCE"
    ):
        status = "HIGH EVIDENCE"

        temporal_guard_applied = True

        temporal_guard_reason = (
            "Limited continuous T2-T4 evidence "
            f"({continuity:.2f}%). "
            "Verified classification requires "
            "stronger temporal continuity."
        )


    # =================================================
    # SPATIAL EVIDENCE GUARD
    # =================================================

    spatial_coherence = components["spatial_coherence"]

    spatial_guard_applied = False
    spatial_guard_reason = None


    # If refinement leaves no spatially coherent
    # persistent candidate evidence, force LOW EVIDENCE.
    #
    # Prototype decision rule.
    if spatial_coherence <= 0.0:

        if status != "LOW EVIDENCE":
            status = "LOW EVIDENCE"

        spatial_guard_applied = True

        spatial_guard_reason = (
            "No spatially coherent persistent candidate "
            "region survived refinement. "
            "Raw spectral differences may exist, but "
            "the refined spatial evidence is insufficient."
        )


    # =================================================
    # RETURN
    # =================================================

    return {
        "score": round(
            float(score),
            2
        ),

        "status": status,

        "base_status": base_status,

        "components": {
            key: round(
                float(value),
                2
            )
            for key, value in components.items()
        },

        "weights": {
            "persistence": 0.40,
            "temporal_continuity": 0.25,
            "image_quality": 0.20,
            "spatial_coherence": 0.15
        },

        "temporal_guard": {
            "applied": temporal_guard_applied,
            "reason": temporal_guard_reason,
            "very_low_continuity_threshold": 5.0,
            "verified_continuity_threshold": 20.0
        },

        "spatial_guard": {
            "applied": spatial_guard_applied,
            "reason": spatial_guard_reason
        },

        "note": (
            "Prototype evidence score and evidence-guard "
            "decision rules; not a calibrated probability "
            "or accuracy measure."
        )
    }