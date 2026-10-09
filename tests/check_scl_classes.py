import numpy as np
import rasterio


files = {
    "T1": "data/scl/T1_scl.tif",
    "T2": "data/scl/T2_scl.tif",
    "T3": "data/scl/T3_scl.tif",
    "T4": "data/scl/T4_scl.tif"
}


class_names = {
    0: "No Data",
    1: "Saturated / Defective",
    2: "Dark / Shadow",
    3: "Cloud Shadow",
    4: "Vegetation",
    5: "Bare Soil",
    6: "Water",
    7: "Unclassified",
    8: "Cloud Medium Probability",
    9: "Cloud High Probability",
    10: "Thin Cirrus",
    11: "Snow / Ice"
}


print("\n======================================")
print("SENTINEL-2 SCL CLASS CHECK")
print("======================================")


for label, path in files.items():

    with rasterio.open(path) as src:
        scl = src.read(1)

    values, counts = np.unique(
        scl,
        return_counts=True
    )

    total = scl.size

    print(f"\n{label}")

    for value, count in zip(
        values,
        counts
    ):

        percent = (
            count
            / total
            * 100
        )

        name = class_names.get(
            int(value),
            "Unknown"
        )

        print(
            f"{int(value):2d}  "
            f"{name:<28} "
            f"{percent:6.2f}%"
        )