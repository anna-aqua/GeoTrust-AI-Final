from backend.services.preprocessing import crop_sentinel2_rgb


result = crop_sentinel2_rgb(
    scene_id="S2B_43RFM_20230114_0_L2A",

    west=77.0,
    south=28.0,
    east=77.1,
    north=28.1,

    output_path=(
        "data/processed/"
        "S2B_43RFM_20230114_rgb_crop.tif"
    )
)


print("\nCrop complete")

print("Scene:", result["scene_id"])
print("Output:", result["output"])
print(
    "Size:",
    result["width"],
    "x",
    result["height"]
)
print("CRS:", result["crs"])
print("Bands:", result["bands"])