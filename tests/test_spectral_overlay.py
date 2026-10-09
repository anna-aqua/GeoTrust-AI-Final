from backend.services.spectral_change import (
    create_persistent_loss_overlay
)


result = create_persistent_loss_overlay(

    base_multispectral_path=
        "data/multispectral/"
        "T4_multispectral.tif",

    mask_path=
        "results/spectral/"
        "persistent_vegetation_loss_refined.tif",

    normalization_path=
        "data/model_ready/"
        "normalization.json",

    output_path=
        "results/spectral/"
        "T4_persistent_loss_overlay.png",

    alpha=0.55
)


print("\n======================================")
print("PERSISTENT LOSS OVERLAY")
print("======================================")

print(
    "Output:",
    result["output"]
)

print(
    "Size:",
    result["width"],
    "x",
    result["height"]
)

print(
    "Overlay pixels:",
    result["overlay_pixels"]
)

print(
    "Opacity:",
    result["alpha"]
)