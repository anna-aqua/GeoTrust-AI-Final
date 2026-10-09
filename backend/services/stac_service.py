from pystac_client import Client

STAC_URL = "https://earth-search.aws.element84.com/v1"


def search_sentinel2(
    west,
    south,
    east,
    north,
    start_date,
    end_date,
    max_cloud=20,
    max_items=20
):
    client = Client.open(STAC_URL)

    search = client.search(
        collections=["sentinel-2-l2a"],
        bbox=[west, south, east, north],
        datetime=f"{start_date}/{end_date}",
        query={
            "eo:cloud_cover": {
                "lt": max_cloud
            }
        },
        max_items=max_items
    )

    items = list(search.items())

    results = []

    for item in items:
       thumbnail_url = None

       if "thumbnail" in item.assets:
            thumbnail_url = item.assets["thumbnail"].href

       if not covers_aoi(
            item.bbox,
            west,
            south,
            east,
            north
        ):
            continue
       
       results.append({
            "id": item.id,

            "tile": item.id.split("_")[1],

            "datetime": (
                item.datetime.isoformat()
                if item.datetime
                else None
            ),

            "date": (
                item.datetime.strftime("%Y-%m-%d")
                if item.datetime
                else None
            ),

            "cloud_cover": round(
                item.properties.get(
                    "eo:cloud_cover",
                    0
                ),
                2
            ),

            "bbox": item.bbox,

            "thumbnail": thumbnail_url
        })

    cleaned_results = keep_consistent_tile(results)

    return {
        "count": len(cleaned_results),
        "images":cleaned_results
    }

def keep_consistent_tile(results):

    if not results:
        return []

    # Group all scenes by Sentinel tile
    tile_groups = {}

    for scene in results:

        tile = scene.get("tile")

        if not tile:
            continue

        if tile not in tile_groups:
            tile_groups[tile] = []

        tile_groups[tile].append(scene)

    if not tile_groups:
        return []

    # Choose the tile having observations on the most dates
    best_tile = max(
        tile_groups,
        key=lambda tile: len(
            set(
                scene["date"]
                for scene in tile_groups[tile]
                if scene.get("date")
            )
        )
    )

    scenes = tile_groups[best_tile]

    print(
        f"Using consistent Sentinel tile: {best_tile}"
    )

    # Keep lowest-cloud scene for each date
    best_by_date = {}

    for scene in scenes:

        date = scene.get("date")

        if not date:
            continue

        cloud = scene.get(
            "cloud_cover",
            100
        )

        if date not in best_by_date:

            best_by_date[date] = scene

        else:

            existing_cloud = best_by_date[
                date
            ].get(
                "cloud_cover",
                100
            )

            if cloud < existing_cloud:
                best_by_date[date] = scene

    cleaned = list(
        best_by_date.values()
    )

    cleaned.sort(
        key=lambda scene: scene["date"]
    )

    return cleaned

def get_sentinel2_scene_assets(scene_id: str):
    """
    Resolve a Sentinel-2 STAC scene ID into its
    real image asset URLs.

    These are the science-data assets, not the
    preview thumbnail used in the frontend.
    """

    catalog = Client.open(
        "https://earth-search.aws.element84.com/v1"
    )

    search = catalog.search(
        collections=["sentinel-2-l2a"],
        ids=[scene_id]
    )

    items = list(search.items())

    if not items:
        raise ValueError(
            f"Sentinel-2 scene not found: {scene_id}"
        )

    item = items[0]


    def asset_href(name):
        asset = item.assets.get(name)

        if asset is None:
            return None

        return asset.href


    return {
        "id": item.id,

        "datetime":
            item.datetime.isoformat()
            if item.datetime
            else None,

        # Sentinel-2 RGB bands
        "red": asset_href("red"),
        "green": asset_href("green"),
        "blue": asset_href("blue"),

        # Useful later
        "nir": asset_href("nir"),
        "scl": asset_href("scl"),

        # Display-only assets
        "visual": asset_href("visual"),
        "thumbnail": asset_href("thumbnail"),

        "bbox": item.bbox
    }

def covers_aoi(scene_bbox, west, south, east, north):
    """
    Return True only if the scene bbox fully covers the requested AOI.
    """

    return (
        scene_bbox[0] <= west
        and scene_bbox[1] <= south
        and scene_bbox[2] >= east
        and scene_bbox[3] >= north
    )