import sys
import os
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


def run_geotrust_analysis(
    t1_path="data/t1.png",
    t2_path="data/t2.png",
    t3_path="data/t3.png",
    t4_path="data/t4.png"
 ):

    baseline = t1_path

    comparisons = [
        ("T2", t2_path, "t2_mask.png"),
        ("T3", t3_path, "t3_mask.png"),
        ("T4", t4_path, "t4_mask.png")
        ]

    results = {}

    # -----------------------------
    # Run ChangeFormer
    # -----------------------------

    for time_label, image_path, mask_name in comparisons:

        result = detect_change(
            baseline,
            image_path,
            output_name=mask_name
        )

        results[time_label] = result

    # -----------------------------
    # Create T1 baseline mask
    # -----------------------------

    sample_mask = cv2.imread(
        "results/t2_mask.png",
        cv2.IMREAD_GRAYSCALE
    )

    if sample_mask is None:
        raise FileNotFoundError(
            "Could not read results/t2_mask.png"
        )

    t1_mask = np.zeros_like(sample_mask)

    cv2.imwrite(
        "results/t1_mask.png",
        t1_mask
    )

    # -----------------------------
    # Temporal Verification
    # -----------------------------

    timeline_result = analyze_timeline([
        "results/t1_mask.png",
        "results/t2_mask.png",
        "results/t3_mask.png",
        "results/t4_mask.png"
    ])

    # -----------------------------
    # Model Confidence
    # -----------------------------

    confidence_values = []

    for result in results.values():

        change_percentage = result.get(
            "change_percentage",
            0
        )

        confidence = result.get(
            "confidence"
        )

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

    # -----------------------------
    # Spatial Consistency
    # -----------------------------

    spatial_score = calculate_spatial_consistency(
        "results/t3_mask.png",
        "results/t4_mask.png"
    )

    # -----------------------------
    # Image Quality
    # -----------------------------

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

    # -----------------------------
    # GeoTrust Score
    # -----------------------------

    trust_result = calculate_trust_score(
        persistence=timeline_result[
            "persistence_score"
        ],
        confidence=confidence_score,
        quality=quality_score,
        spatial_consistency=spatial_score
    )

    # -----------------------------
    # Final JSON-ready result
    # -----------------------------

    final_result = {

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
            ]
    }

    return final_result


# Allows manual terminal testing
if __name__ == "__main__":

    print(
        "\n===== GEOTRUST ANALYSIS ====="
    )

    result = run_geotrust_analysis()

    print(result)