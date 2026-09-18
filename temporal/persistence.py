import cv2
import numpy as np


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

        has_change = change_percentage > 0.1

        presence.append(bool(has_change))

    first_detected = None

    for i, detected in enumerate(presence):
        if detected:
            first_detected = i
            break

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

    timeline_status = []

    for i, detected in enumerate(presence):

        if not detected:
            status = "NO CHANGE"

        elif i == first_detected:
            status = "CHANGE DETECTED"

        else:
            status = "CHANGE PERSISTS"

        timeline_status.append({
            "time": f"T{i + 1}",
            "status": status
        })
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
        ),
        "timeline":timeline_status
    }