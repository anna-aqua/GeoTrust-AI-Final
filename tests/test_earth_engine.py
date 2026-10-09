from backend.services.earth_engine_service import (
    initialize_earth_engine,
    search_sentinel2
)


PROJECT_ID = "YOUR_GOOGLE_CLOUD_PROJECT_ID"


print(
    initialize_earth_engine(
        PROJECT_ID
    )
)


result = search_sentinel2(
    west=77.0,
    south=28.0,
    east=77.1,
    north=28.1,
    start_date="2025-01-01",
    end_date="2025-03-01",
    max_cloud=20
)


print(result)