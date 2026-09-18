import cv2
import numpy as np

def calculate_image_quality(image_path):

    image = cv2.imread(
        image_path,
        cv2.IMREAD_GRAYSCALE
    )

    if image is None:
        raise FileNotFoundError(
            f"Could not read image: {image_path}"
        )

    sharpness = cv2.Laplacian(
        image,
        cv2.CV_64F
    ).var()

    # Convert sharpness into a simple 0-100 score
    quality_score = min(
        (sharpness / 500.0) * 100,
        100
    )

    return round(
        float(quality_score),
        2
    )

def calculate_spatial_consistency(mask1_path, mask2_path):

    mask1 = cv2.imread(
        mask1_path,
        cv2.IMREAD_GRAYSCALE
    )

    mask2 = cv2.imread(
        mask2_path,
        cv2.IMREAD_GRAYSCALE
    )

    if mask1 is None or mask2 is None:
        raise FileNotFoundError(
            "Could not read one of the masks"
        )

    # Convert masks to True/False
    m1 = mask1 > 127
    m2 = mask2 > 127

    # IoU calculation
    intersection = np.logical_and(m1, m2).sum()
    union = np.logical_or(m1, m2).sum()

    if union == 0:
        return 100.0

    spatial_score = (
        intersection / union
    ) * 100

    return round(
        float(spatial_score),
        2
    )


def calculate_trust_score(
    persistence,
    confidence,
    quality,
    spatial_consistency
):

    score = (
        0.40 * persistence
        + 0.30 * confidence
        + 0.20 * quality
        + 0.10 * spatial_consistency
    )

    score = round(
        float(score),
        2
    )

    if score >= 85:
        status = "VERIFIED"

    elif score >= 70:
        status = "HIGH TRUST"

    elif score >= 40:
        status = "REVIEW"

    else:
        status = "LOW TRUST"

    return {
        "geotrust_score": score,
        "status": status
    }