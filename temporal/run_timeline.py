import sys
import os
import uuid
import cv2
import numpy as np

sys.path.append(
    os.path.dirname(
        os.path.dirname(os.path.abspath(__file__))
    )
)

from ai.change_detector import detect_change
from temporal.persistence import analyze_timeline
from temporal.trust_score import (
    calculate_trust_score,
    calculate_spatial_consistency,
    calculate_image_quality
)


# -----------------------------------------
# Create visual change overlay
# -----------------------------------------

def create_change_overlay(
    image_path,
    mask_path,
    output_path
):
    """
    Highlight ChangeFormer-detected regions
    on top of the original satellite image.
    """

    image = cv2.imread(image_path)

    mask = cv2.imread(
        mask_path,
        cv2.IMREAD_GRAYSCALE
    )

    if image is None:
        raise FileNotFoundError(
            f"Could not read image: {image_path}"
        )

    if mask is None:
        raise FileNotFoundError(
            f"Could not read mask: {mask_path}"
        )

    # Ensure mask and image have matching dimensions
    if mask.shape[:2] != image.shape[:2]:
        mask = cv2.resize(
            mask,
            (image.shape[1], image.shape[0]),
            interpolation=cv2.INTER_NEAREST
        )

    # ChangeFormer change pixels
    changed = mask > 127

    # Copy original image
    overlay = image.copy()

    # Highlight detected regions in red
    # OpenCV uses BGR, so red = (0, 0, 255)
    overlay[changed] = (0, 0, 255)

    # Blend original image and highlight
    result = cv2.addWeighted(
        image,
        0.65,
        overlay,
        0.35,
        0
    )

    success = cv2.imwrite(
        output_path,
        result
    )

    if not success:
        raise RuntimeError(
            f"Could not save overlay: {output_path}"
        )

    return output_path


# -----------------------------------------
# Main GeoTrust analysis
# -----------------------------------------

def run_geotrust_analysis(
    t1_path="data/t1.png",
    t2_path="data/t2.png",
    t3_path="data/t3.png",
    t4_path="data/t4.png",
    analysis_id=None
):

    # -----------------------------------------
    # Create analysis ID
    # -----------------------------------------

    if analysis_id is None:
        analysis_id = str(uuid.uuid4())

    # -----------------------------------------
    # Analysis-specific result directory
    # -----------------------------------------

    result_dir = os.path.join(
        "results",
        analysis_id
    )

    os.makedirs(
        result_dir,
        exist_ok=True
    )

    # -----------------------------------------
    # T1 is baseline
    # -----------------------------------------

    baseline = t1_path

    comparisons = [
        ("T2", t2_path, "t2_mask.png"),
        ("T3", t3_path, "t3_mask.png"),
        ("T4", t4_path, "t4_mask.png")
    ]

    results = {}

    # -----------------------------------------
    # Run ChangeFormer
    # -----------------------------------------

    for time_label, image_path, mask_name in comparisons:

        result = detect_change(
            baseline,
            image_path,
            output_name=mask_name,
            output_dir=result_dir
        )

        if not result.get("success"):
            raise RuntimeError(
                f"{time_label} analysis failed: "
                f"{result.get('error', 'Unknown error')}"
            )

        results[time_label] = result

    # -----------------------------------------
    # Mask paths
    # -----------------------------------------

    t1_mask_path = os.path.join(
        result_dir,
        "t1_mask.png"
    )

    t2_mask_path = os.path.join(
        result_dir,
        "t2_mask.png"
    )

    t3_mask_path = os.path.join(
        result_dir,
        "t3_mask.png"
    )

    t4_mask_path = os.path.join(
        result_dir,
        "t4_mask.png"
    )

    # -----------------------------------------
    # Overlay paths
    # -----------------------------------------

    t2_overlay_path = os.path.join(
        result_dir,
        "t2_overlay.png"
    )

    t3_overlay_path = os.path.join(
        result_dir,
        "t3_overlay.png"
    )

    t4_overlay_path = os.path.join(
        result_dir,
        "t4_overlay.png"
    )

    # -----------------------------------------
    # Create T1 baseline mask
    # -----------------------------------------

    sample_mask = cv2.imread(
        t2_mask_path,
        cv2.IMREAD_GRAYSCALE
    )

    if sample_mask is None:
        raise FileNotFoundError(
            f"Could not read mask: {t2_mask_path}"
        )

    t1_mask = np.zeros_like(
        sample_mask
    )

    if not cv2.imwrite(
        t1_mask_path,
        t1_mask
    ):
        raise RuntimeError(
            "Could not save T1 baseline mask"
        )

    # -----------------------------------------
    # Generate visual change overlays
    # -----------------------------------------

    create_change_overlay(
        t2_path,
        t2_mask_path,
        t2_overlay_path
    )

    create_change_overlay(
        t3_path,
        t3_mask_path,
        t3_overlay_path
    )

    create_change_overlay(
        t4_path,
        t4_mask_path,
        t4_overlay_path
    )

    # -----------------------------------------
    # Temporal verification
    # -----------------------------------------

    timeline_result = analyze_timeline([
        t1_mask_path,
        t2_mask_path,
        t3_mask_path,
        t4_mask_path
    ])

    # -----------------------------------------
    # Model confidence
    # -----------------------------------------

    confidence_values = []

    for result in results.values():

        change_percentage = result.get(
            "change_percentage",
            0
        )

        confidence = result.get(
            "confidence"
        )

        # Only use confidence where
        # actual change was detected
        if (
            change_percentage > 0.1
            and confidence is not None
        ):
            confidence_values.append(
                confidence
            )

    if confidence_values:

        confidence_score = round(
            sum(confidence_values)
            / len(confidence_values),
            2
        )

    else:

        confidence_score = 0.0

    # -----------------------------------------
    # Spatial consistency
    # -----------------------------------------

    spatial_score = calculate_spatial_consistency(
        t3_mask_path,
        t4_mask_path
    )

    # -----------------------------------------
    # Image quality
    # -----------------------------------------

    quality_scores = [
        calculate_image_quality(t1_path),
        calculate_image_quality(t2_path),
        calculate_image_quality(t3_path),
        calculate_image_quality(t4_path)
    ]

    quality_score = round(
        sum(quality_scores)
        / len(quality_scores),
        2
    )

    # -----------------------------------------
    # GeoTrust score
    # -----------------------------------------

    trust_result = calculate_trust_score(
        persistence=timeline_result[
            "persistence_score"
        ],
        confidence=confidence_score,
        quality=quality_score,
        spatial_consistency=spatial_score
    )

    # -----------------------------------------
    # Final JSON-ready result
    # -----------------------------------------

    final_result = {

        "analysis_id":
            analysis_id,

        "first_appearance":
            timeline_result[
                "first_detected"
            ],

        "persistence":
            timeline_result[
                "persistence_score"
            ],

        "model_confidence":
            confidence_score,

        "spatial_consistency":
            spatial_score,

        "image_quality":
            quality_score,

        "geotrust_score":
            trust_result[
                "geotrust_score"
            ],

        "status":
            trust_result[
                "status"
            ],

        "timeline":
            timeline_result[
                "timeline"
            ],

        "masks": {
            "t1": t1_mask_path,
            "t2": t2_mask_path,
            "t3": t3_mask_path,
            "t4": t4_mask_path
        },

        "overlays": {
            "t2": t2_overlay_path,
            "t3": t3_overlay_path,
            "t4": t4_overlay_path
        }
    }

    return final_result


# -----------------------------------------
# Manual terminal testing
# -----------------------------------------

if __name__ == "__main__":

    print(
        "\n===== GEOTRUST ANALYSIS ====="
    )

    result = run_geotrust_analysis()

    print(result)