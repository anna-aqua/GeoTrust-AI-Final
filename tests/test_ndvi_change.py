from backend.services.spectral_change import (
    calculate_ndvi,
    summarize_ndvi,
    compare_ndvi
)


files = {

    "T1":
        "data/multispectral/"
        "T1_multispectral.tif",

    "T2":
        "data/multispectral/"
        "T2_multispectral.tif",

    "T3":
        "data/multispectral/"
        "T3_multispectral.tif",

    "T4":
        "data/multispectral/"
        "T4_multispectral.tif"
}


ndvi_images = {}


print("\n======================================")
print("SENTINEL-2 NDVI ANALYSIS")
print("======================================")


for label, path in files.items():

    ndvi = calculate_ndvi(
        path
    )

    ndvi_images[label] = ndvi

    stats = summarize_ndvi(
        ndvi
    )


    print(f"\n{label}")

    print(
        "Mean:",
        round(stats["mean"], 4)
    )

    print(
        "Median:",
        round(stats["median"], 4)
    )

    print(
        "P05:",
        round(stats["p05"], 4)
    )

    print(
        "P95:",
        round(stats["p95"], 4)
    )


print("\n======================================")
print("NDVI CHANGE FROM T1")
print("======================================")


for label in [
    "T2",
    "T3",
    "T4"
]:

    comparison = compare_ndvi(
        ndvi_images["T1"],
        ndvi_images[label]
    )

    stats = comparison[
        "statistics"
    ]


    print(
        f"\nT1 -> {label}"
    )

    print(
        "Mean delta:",
        round(
            stats["mean_delta"],
            4
        )
    )

    print(
        "Mean absolute delta:",
        round(
            stats["mean_absolute_delta"],
            4
        )
    )

    print(
        "Absolute P75:",
        round(
            stats["abs_p75"],
            4
        )
    )

    print(
        "Absolute P90:",
        round(
            stats["abs_p90"],
            4
        )
    )

    print(
        "Absolute P95:",
        round(
            stats["abs_p95"],
            4
        )
    )

    print(
        "Absolute P99:",
        round(
            stats["abs_p99"],
            4
        )
    )

    print(
    "Signed P01:",
    round(stats["p01"], 4)
    )

    print(
        "Signed P05:",
        round(stats["p05"], 4)
    )

    print(
        "Signed P95:",
        round(stats["p95"], 4)
    )

    print(
        "Signed P99:",
        round(stats["p99"], 4)
    )

    print(
        "Loss <= -0.20:",
        f"{stats['loss_over_0_2_percent']:.2f}%"
    )

    print(
        "Loss <= -0.30:",
        f"{stats['loss_over_0_3_percent']:.2f}%"
    )

    print(
        "Gain >= +0.20:",
        f"{stats['gain_over_0_2_percent']:.2f}%"
    )

    print(
        "Gain >= +0.30:",
        f"{stats['gain_over_0_3_percent']:.2f}%"
    )