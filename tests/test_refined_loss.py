from backend.services.spectral_change import (
    refine_persistent_loss_mask
)


result = refine_persistent_loss_mask(

    input_path=
        "results/spectral/"
        "persistent_vegetation_loss.tif",

    output_path=
        "results/spectral/"
        "persistent_vegetation_loss_refined.tif",

    min_component_pixels=20
)


print("\n======================================")
print("REFINED PERSISTENT LOSS")
print("======================================")

print(
    "Minimum component:",
    result["min_component_pixels"],
    "pixels"
)

print(
    "Kept components:",
    result["kept_components"]
)

print(
    "Removed components:",
    result["removed_components"]
)

print(
    "Changed pixels:",
    result["changed_pixels"]
)

print(
    "Refined change:",
    result["changed_percent"],
    "%"
)

print(
    "Candidate area:",
    result["changed_area_ha"],
    "hectares"
)

print(
    "Output:",
    result["output"]
)