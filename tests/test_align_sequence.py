import rasterio

from backend.services.preprocessing import (
    align_scene_to_reference
)


# =====================================================
# REFERENCE T1
# =====================================================

reference_path = (
    "data/processed/"
    "S2B_43RFM_20230114_rgb_crop.tif"
)


# =====================================================
# T2 - T4 SCENES
# =====================================================

scenes = {
    "T2": "S2B_43RFM_20240228_0_L2A",
    "T3": "S2C_43RFM_20250309_0_L2A",
    "T4": "S2C_43RFM_20251224_0_L2A",
}


outputs = {}


# =====================================================
# ALIGN EACH SCENE TO T1
# =====================================================

for label, scene_id in scenes.items():

    output_path = (
        f"data/processed/"
        f"{label}_{scene_id}_aligned.tif"
    )

    print(
        f"\nAligning {label}: {scene_id}"
    )

    result = align_scene_to_reference(
        scene_id=scene_id,
        reference_path=reference_path,
        output_path=output_path
    )

    outputs[label] = output_path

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
        "CRS:",
        result["crs"]
    )


# =====================================================
# VERIFY ALL GRIDS MATCH T1
# =====================================================

print(
    "\n======================================"
)

print(
    "GRID ALIGNMENT VERIFICATION"
)

print(
    "======================================"
)


with rasterio.open(
    reference_path
) as ref:

    reference_grid = {
        "width": ref.width,
        "height": ref.height,
        "crs": ref.crs,
        "transform": ref.transform
    }

    print(
        "\nT1 reference:"
    )

    print(
        "Size:",
        ref.width,
        "x",
        ref.height
    )

    print(
        "CRS:",
        ref.crs
    )

    print(
        "Transform:",
        ref.transform
    )


for label, path in outputs.items():

    with rasterio.open(
        path
    ) as src:

        same_size = (
            src.width ==
            reference_grid["width"]
            and
            src.height ==
            reference_grid["height"]
        )

        same_crs = (
            src.crs ==
            reference_grid["crs"]
        )

        same_transform = (
            src.transform ==
            reference_grid["transform"]
        )


        print(
            f"\n{label}:"
        )

        print(
            "Size:",
            src.width,
            "x",
            src.height
        )

        print(
            "CRS:",
            src.crs
        )

        print(
            "Same size:",
            same_size
        )

        print(
            "Same CRS:",
            same_crs
        )

        print(
            "Same transform:",
            same_transform
        )


        if not (
            same_size
            and
            same_crs
            and
            same_transform
        ):

            raise RuntimeError(
                f"{label} grid does not match T1."
            )


print(
    "\n✅ T1, T2, T3 and T4 share the same pixel grid."
)