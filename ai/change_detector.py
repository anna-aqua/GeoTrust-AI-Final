import threading
import os
import re
import shutil
import subprocess

import cv2
import numpy as np


# -----------------------------------------
# ChangeFormer installation directory
# -----------------------------------------

CHANGEFORMER_DIR = r"E:\ChangeFormer"
CHANGEFORMER_LOCK = threading.Lock()


def detect_change(
    before_path,
    after_path,
    output_name="ai_mask.png",
    output_dir="results"
):
    with CHANGEFORMER_LOCK:
        return _detect_change_locked(
            before_path,
            after_path,
            output_name,
            output_dir
        )


def _detect_change_locked(
    before_path,
    after_path,
    output_name="ai_mask.png",
    output_dir="results"
):
    print("GeoTrust AI detector started")

    # --------------------------------
    # 1. Check input images
    # --------------------------------

    if not os.path.exists(before_path):
        return {
            "success": False,
            "error": f"Before image not found: {before_path}"
        }

    if not os.path.exists(after_path):
        return {
            "success": False,
            "error": f"After image not found: {after_path}"
        }

    # --------------------------------
    # 2. ChangeFormer paths
    # --------------------------------

    cf_a = os.path.join(
        CHANGEFORMER_DIR,
        "samples_LEVIR",
        "A",
        "my_test.png"
    )

    cf_b = os.path.join(
        CHANGEFORMER_DIR,
        "samples_LEVIR",
        "B",
        "my_test.png"
    )

    cf_prediction = os.path.join(
        CHANGEFORMER_DIR,
        "samples_LEVIR",
        "predict_CD_ChangeFormerV6",
        "my_test.png"
    )

    # --------------------------------
    # 3. Copy images to ChangeFormer
    # --------------------------------

    shutil.copy2(
        before_path,
        cf_a
    )

    shutil.copy2(
        after_path,
        cf_b
    )

    print("Images prepared.")
    print("Running ChangeFormer AI...")

    # --------------------------------
    # 4. Run ChangeFormer
    # --------------------------------

    python_exe = os.path.join(
        CHANGEFORMER_DIR,
        "venv",
        "Scripts",
        "python.exe"
    )

    command = [
        python_exe,
        "demo_LEVIR.py",
        "--gpu_ids",
        "-1",
        "--checkpoint_root",
        "checkpoints"
    ]

    process = subprocess.run(
        command,
        cwd=CHANGEFORMER_DIR,
        capture_output=True,
        text=True
    )

    print(process.stdout)

    if process.returncode != 0:

        print(process.stderr)

        return {
            "success": False,
            "error": "ChangeFormer inference failed"
        }

    # --------------------------------
    # 5. Extract ChangeFormer confidence
    # --------------------------------

    confidence_match = re.search(
        r"GEOTRUST_CONFIDENCE:\s*([0-9.]+)",
        process.stdout
    )

    if confidence_match:

        confidence = float(
            confidence_match.group(1)
        )

    else:

        confidence = None

    # --------------------------------
    # 6. Check prediction
    # --------------------------------

    if not os.path.exists(cf_prediction):

        return {
            "success": False,
            "error": "AI prediction was not generated"
        }

    # --------------------------------
    # 7. Create output directory
    # --------------------------------

    os.makedirs(
        output_dir,
        exist_ok=True
    )

    # Example:
    #
    # results/<analysis_id>/t3_mask.png

    output_mask = os.path.join(
        output_dir,
        output_name
    )

    # --------------------------------
    # 8. Copy prediction to GeoTrust
    # --------------------------------

    shutil.copy2(
        cf_prediction,
        output_mask
    )

    # --------------------------------
    # 9. Calculate changed area
    # --------------------------------

    mask = cv2.imread(
        output_mask,
        cv2.IMREAD_GRAYSCALE
    )

    if mask is None:

        return {
            "success": False,
            "error": "Could not read generated AI mask"
        }

    binary_mask = (
        mask > 127
    ).astype(np.uint8)

    changed_pixels = np.sum(
        binary_mask
    )

    total_pixels = binary_mask.size

    change_percentage = (
        changed_pixels
        / total_pixels
    ) * 100

    # --------------------------------
    # 10. Return result
    # --------------------------------

    return {
        "success": True,

        "mask_path":
            output_mask,

        "change_percentage":
            round(
                float(change_percentage),
                2
            ),

        "confidence":
            confidence
    }


# -----------------------------------------
# Manual test
# -----------------------------------------

if __name__ == "__main__":

    print("\n===== GEOTRUST CHANGE DETECTOR TEST =====")

    result = detect_change(
        "data/before.png",
        "data/after.png"
    )

    print(result)