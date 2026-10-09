import rasterio


path = (
    "data/processed/"
    "S2B_43RFM_20230114_rgb_crop.tif"
)


with rasterio.open(path) as src:

    print("\nCrop verification")

    print("Width:", src.width)
    print("Height:", src.height)

    print("CRS:", src.crs)

    print("Bounds:", src.bounds)

    print("Band count:", src.count)

    print("Data types:", src.dtypes)

    print("NoData:", src.nodata)


    for band_number in range(1, src.count + 1):

        band = src.read(
            band_number,
            masked=True
        )

        print(
            f"Band {band_number}:",
            "min =", band.min(),
            "max =", band.max(),
            "mean =", round(
                float(band.mean()),
                2
            )
        )