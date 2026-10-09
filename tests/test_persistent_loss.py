from backend.services.spectral_change import (
    detect_persistent_vegetation_loss
)


result = detect_persistent_vegetation_loss(

    t1_path=
        "data/multispectral/T1_multispectral.tif",

    t2_path=
        "data/multispectral/T2_multispectral.tif",

    t3_path=
        "data/multispectral/T3_multispectral.tif",

    t4_path=
        "data/multispectral/T4_multispectral.tif",

    t1_scl_path=
        "data/scl/T1_scl.tif",

    t2_scl_path=
        "data/scl/T2_scl.tif",

    t3_scl_path=
        "data/scl/T3_scl.tif",

    t4_scl_path=
        "data/scl/T4_scl.tif",

    output_path=
        "results/spectral/"
        "persistent_vegetation_loss_scl.tif"
)


print("\n======================================")
print("PERSISTENT VEGETATION LOSS")
print("======================================")

print(
    "Changed pixels:",
    result["changed_pixels"]
)

print(
    "Valid pixels:",
    result["valid_pixels"]
)

print(
    "Persistent loss:",
    result["persistent_loss_percent"],
    "%"
)

print(
    "Baseline NDVI threshold:",
    result["baseline_ndvi_threshold"]
)

print(
    "Loss threshold:",
    result["loss_threshold"]
)

print(
    "Output:",
    result["output"]
)