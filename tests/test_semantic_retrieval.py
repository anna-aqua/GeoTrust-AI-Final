from backend.services.stac_service import (
    search_sentinel2
)

from ai.semantic_retrieval import (
    rank_scenes_semantically
)


print("\n======================================")
print("GEOTRUST SEMANTIC RETRIEVAL TEST")
print("======================================")


# Same AOI we already know works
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


scenes = result["images"]


print(
    "Live scenes found:",
    len(scenes)
)


query = "new road construction"


print(
    "\nSemantic query:",
    query
)


ranked = rank_scenes_semantically(

    query=query,

    scenes=scenes,

    top_k=8,

    max_candidates=24
)


print("\n======================================")
print("TOP SEMANTIC RESULTS")
print("======================================")


for index, scene in enumerate(
    ranked,
    start=1
):

    print(
        f"\n#{index}"
    )

    print(
        "Date:",
        scene.get("date")
    )

    print(
        "Tile:",
        scene.get("tile")
    )

    print(
        "Cloud:",
        scene.get("cloud_cover")
    )

    print(
        "Semantic score:",
        scene.get("semantic_score")
    )

    print(
        "ID:",
        scene.get("id")
    )