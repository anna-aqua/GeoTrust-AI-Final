import cv2
import numpy as np
import rasterio


mask_path = (
    "results/spectral/"
    "persistent_vegetation_loss.tif"
)


with rasterio.open(mask_path) as src:

    mask = src.read(1)

    pixel_width = abs(src.transform.a)
    pixel_height = abs(src.transform.e)

    pixel_area_m2 = (
        pixel_width *
        pixel_height
    )


binary = (
    mask > 0
).astype(np.uint8)


num_labels, labels, stats, centroids = (
    cv2.connectedComponentsWithStats(
        binary,
        connectivity=8
    )
)


# Ignore background label 0
component_sizes = stats[
    1:,
    cv2.CC_STAT_AREA
]


print("\n======================================")
print("PERSISTENT LOSS COMPONENT ANALYSIS")
print("======================================")


print(
    "Number of components:",
    len(component_sizes)
)


if len(component_sizes) > 0:

    print(
        "Smallest component:",
        int(component_sizes.min()),
        "pixels"
    )

    print(
        "Median component:",
        round(
            float(
                np.median(component_sizes)
            ),
            2
        ),
        "pixels"
    )

    print(
        "P75:",
        round(
            float(
                np.percentile(
                    component_sizes,
                    75
                )
            ),
            2
        ),
        "pixels"
    )

    print(
        "P90:",
        round(
            float(
                np.percentile(
                    component_sizes,
                    90
                )
            ),
            2
        ),
        "pixels"
    )

    print(
        "P95:",
        round(
            float(
                np.percentile(
                    component_sizes,
                    95
                )
            ),
            2
        ),
        "pixels"
    )

    print(
        "Largest component:",
        int(component_sizes.max()),
        "pixels"
    )


    print("\n--------------------------------------")
    print("COMPONENT COUNTS BY SIZE")
    print("--------------------------------------")


    for threshold in [
        1,
        3,
        5,
        10,
        20,
        50,
        100,
        500
    ]:

        count = int(
            np.sum(
                component_sizes >= threshold
            )
        )

        print(
            f">= {threshold:3d} pixels:",
            count
        )


    total_changed_pixels = int(
        component_sizes.sum()
    )


    total_area_ha = (
        total_changed_pixels
        *
        pixel_area_m2
        /
        10000
    )


    print("\n--------------------------------------")

    print(
        "Pixel size:",
        pixel_width,
        "x",
        pixel_height,
        "m"
    )

    print(
        "Total candidate area:",
        round(
            total_area_ha,
            2
        ),
        "hectares"
    )