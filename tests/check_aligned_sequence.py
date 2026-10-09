import numpy as np
import rasterio


files = {
    "T1": (
        "data/processed/"
        "S2B_43RFM_20230114_rgb_crop.tif"
    ),

    "T2": (
        "data/processed/"
        "T2_S2B_43RFM_20240228_0_L2A_aligned.tif"
    ),

    "T3": (
        "data/processed/"
        "T3_S2C_43RFM_20250309_0_L2A_aligned.tif"
    ),

    "T4": (
        "data/processed/"
        "T4_S2C_43RFM_20251224_0_L2A_aligned.tif"
    )
}


valid_masks = []


print("\n======================================")
print("ALIGNED SEQUENCE DATA CHECK")
print("======================================")


for label, path in files.items():

    with rasterio.open(path) as src:

        data = src.read()

        # Pixel is valid only when all RGB bands
        # contain non-zero data.
        valid = np.all(
            data > 0,
            axis=0
        )

        valid_masks.append(
            valid
        )

        valid_percent = (
            valid.sum()
            / valid.size
            * 100
        )


        print(f"\n{label}")

        print(
            "Valid coverage:",
            f"{valid_percent:.2f}%"
        )

        print(
            "Red mean:",
            round(
                float(
                    data[0][valid].mean()
                ),
                2
            )
        )

        print(
            "Green mean:",
            round(
                float(
                    data[1][valid].mean()
                ),
                2
            )
        )

        print(
            "Blue mean:",
            round(
                float(
                    data[2][valid].mean()
                ),
                2
            )
        )


# =====================================================
# COMMON VALID AREA ACROSS ALL FOUR DATES
# =====================================================

common_valid = np.logical_and.reduce(
    valid_masks
)


common_percent = (
    common_valid.sum()
    / common_valid.size
    * 100
)


print(
    "\n======================================"
)

print(
    "Common T1-T4 valid coverage:",
    f"{common_percent:.2f}%"
)

print(
    "======================================"
)


if common_percent < 95:

    print(
        "⚠️ Significant NoData exists across the sequence."
    )

else:

    print(
        "✅ T1-T4 have strong common spatial coverage."
    )