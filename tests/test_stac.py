from backend.services.stac_service import search_sentinel2


result = search_sentinel2(
    west=77.0,
    south=28.0,
    east=77.1,
    north=28.1,
    start_date="2023-01-01",
    end_date="2026-01-01",
    max_cloud=20,
    max_items=1000
)


print("\nTotal cleaned scenes:", result["count"])

print("\nFirst 5:")
for scene in result["images"][:5]:
    print(
        scene["date"],
        scene.get("tile"),
        scene["cloud_cover"]
    )

print("\nLast 5:")
for scene in result["images"][-5:]:
    print(
        scene["date"],
        scene.get("tile"),
        scene["cloud_cover"]
    )