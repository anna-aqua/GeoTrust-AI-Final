import cv2
import numpy as np
from trust_score import calculate_trust_score


def analyze_timeline(mask_paths):

    presence = []

    for path in mask_paths:

        mask = cv2.imread(
            path,
            cv2.IMREAD_GRAYSCALE
        )

        if mask is None:
            raise FileNotFoundError(
                f"Could not read mask: {path}"
            )

        binary = mask > 127

        change_percentage = (
            np.sum(binary) / binary.size
        ) * 100

        # Consider change present if at least
        # 0.1% of image contains detected change
        has_change = change_percentage > 0.1

        presence.append(bool(has_change))

    # -----------------------------
    # Find first appearance
    # -----------------------------

    first_detected = None

    for i, detected in enumerate(presence):

        if detected:
            first_detected = i
            break

    # -----------------------------
    # Persistence after appearance
    # -----------------------------

    if first_detected is None:

        persistence_score = 0.0

    else:

        observations_after_detection = presence[
            first_detected:
        ]

        persistence_score = (
            sum(observations_after_detection)
            / len(observations_after_detection)
        ) * 100

    return {
        "observations": len(mask_paths),

        "change_presence": presence,

        "first_detected": (
            f"T{first_detected + 1}"
            if first_detected is not None
            else None
        ),

        "persistence_score": round(
           float(persistence_score),
            2
        )
    }


if __name__ == "__main__":

    # Load our real AI mask
    mask = cv2.imread(
        "results/ai_mask.png",
        cv2.IMREAD_GRAYSCALE
    )

    # Create temporary "no change" mask
    blank = np.zeros_like(mask)

    cv2.imwrite(
        "results/no_change.png",
        blank
    )

    # TEST TIMELINE:
    #
    # T1 = no change
    # T2 = no change
    # T3 = change
    # T4 = change

    result = analyze_timeline([

        "results/no_change.png",
        "results/no_change.png",
        "results/ai_mask.png",
        "results/ai_mask.png"

    ])

    trust_result = calculate_trust_score(
    persistence=result["persistence_score"],

    # Temporary prototype values for now
    confidence=92,
    quality=90,
    spatial_consistency=95
    )

    print("\n----- GEOTRUST TEMPORAL ANALYSIS -----")
    print(result)

    print("\n----- GEOTRUST SCORE -----")
    print(trust_result)