from backend.services.preprocessing import (
    align_scl_to_reference
)


reference_path = (
    "data/processed/"
    "S2B_43RFM_20230114_rgb_crop.tif"
)


scenes = {
    "T1": "S2B_43RFM_20230114_0_L2A",
    "T2": "S2B_43RFM_20240228_0_L2A",
    "T3": "S2C_43RFM_20250309_0_L2A",
    "T4": "S2C_43RFM_20251224_0_L2A"
}


print("\n======================================")
print("SENTINEL-2 SCL ALIGNMENT")
print("======================================")


for label, scene_id in scenes.items():

    result = align_scl_to_reference(

        scene_id=scene_id,

        reference_path=reference_path,

        output_path=(
            f"data/scl/"
            f"{label}_scl.tif"
        )
    )

    print(
        label,
        "->",
        result["output"]
    )