from backend.services.preprocessing import (
    prepare_sequence_for_changeformer
)


scene_paths = {

    "T1":
        "data/processed/"
        "S2B_43RFM_20230114_rgb_crop.tif",

    "T2":
        "data/processed/"
        "T2_S2B_43RFM_20240228_0_L2A_aligned.tif",

    "T3":
        "data/processed/"
        "T3_S2C_43RFM_20250309_0_L2A_aligned.tif",

    "T4":
        "data/processed/"
        "T4_S2C_43RFM_20251224_0_L2A_aligned.tif"
}


result = prepare_sequence_for_changeformer(
    scene_paths=scene_paths,
    output_dir="data/model_ready",
    size=256
)


print("\nMODEL-READY SEQUENCE")

for label, path in result["images"].items():
    print(label, "->", path)


print("\nShared RGB lower values:")
print(
    result["normalization"]["rgb_lower"]
)

print("\nShared RGB upper values:")
print(
    result["normalization"]["rgb_upper"]
)

print(
    "\nMetadata:",
    result["metadata_path"]
)