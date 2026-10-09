import cv2
import numpy as np


files = {
    "T1": "data/model_ready/T1.png",
    "T2": "data/model_ready/T2.png",
    "T3": "data/model_ready/T3.png",
    "T4": "data/model_ready/T4.png",
}


images = {}

for label, path in files.items():

    image = cv2.imread(path)

    if image is None:
        raise RuntimeError(
            f"Could not read {path}"
        )

    images[label] = image


reference = images["T1"]


print("\n======================================")
print("MODEL-READY IMAGE DIFFERENCE CHECK")
print("======================================")


for label in ["T2", "T3", "T4"]:

    comparison = images[label]

    difference = cv2.absdiff(
        reference,
        comparison
    )

    mean_difference = float(
        difference.mean()
    )

    changed_pixels = np.any(
        difference > 20,
        axis=2
    )

    changed_percent = (
        changed_pixels.sum()
        / changed_pixels.size
        * 100
    )

    print(f"\nT1 vs {label}")

    print(
        "Mean absolute RGB difference:",
        round(mean_difference, 2)
    )

    print(
        "Pixels differing > 20:",
        f"{changed_percent:.2f}%"
    )


print("\n======================================")
print("CHANGEFORMER MASK CHECK")
print("======================================")


for name in [
    "T1_T2",
    "T1_T3",
    "T1_T4"
]:

    path = (
        f"results/real_sentinel/"
        f"{name}_mask.png"
    )

    mask = cv2.imread(
        path,
        cv2.IMREAD_GRAYSCALE
    )

    if mask is None:

        print(
            name,
            "mask missing"
        )

        continue

    print(
        name,
        "min:",
        int(mask.min()),
        "max:",
        int(mask.max()),
        "nonzero:",
        int(np.count_nonzero(mask))
    )