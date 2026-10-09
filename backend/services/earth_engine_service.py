import ee


def initialize_earth_engine(project_id):
    """
    Initialize Google Earth Engine.
    """

    try:
        ee.Initialize(project=project_id)

        return {
            "success": True,
            "message": "Google Earth Engine initialized"
        }

    except Exception as error:

        return {
            "success": False,
            "message": str(error)
        }

def search_sentinel2(
    west,
    south,
    east,
    north,
    start_date,
    end_date,
    max_cloud=20
):

    aoi = ee.Geometry.Rectangle([
        west,
        south,
        east,
        north
    ])

    collection = (
        ee.ImageCollection(
            "COPERNICUS/S2_SR_HARMONIZED"
        )
        .filterBounds(aoi)
        .filterDate(
            start_date,
            end_date
        )
        .filter(
            ee.Filter.lte(
                "CLOUDY_PIXEL_PERCENTAGE",
                max_cloud
            )
        )
        .sort("system:time_start")
    )

    count = collection.size().getInfo()

    return {
        "count": count
    }
