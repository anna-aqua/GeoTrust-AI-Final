from backend.services.sentinel_pipeline import (
    run_sentinel_geotrust_pipeline
)


scenes = [
    {
        "id": "S2B_43RFM_20230114_0_L2A"
    },
    {
        "id": "S2B_43RFM_20240228_0_L2A"
    },
    {
        "id": "S2C_43RFM_20250309_0_L2A"
    },
    {
        "id": "S2C_43RFM_20251224_0_L2A"
    }
]


result = run_sentinel_geotrust_pipeline(

    scenes=scenes,

    west=77.0,
    south=28.0,
    east=77.1,
    north=28.1,

    output_dir=
        "results/live_pipeline_test"
)


print("\n======================================")
print("GEOTRUST SENTINEL PIPELINE")
print("======================================")

print(
    "Success:",
    result["success"]
)

print(
    "Method:",
    result["method"]
)

print(
    "Raw change:",
    result["raw_change_percent"],
    "%"
)

print(
    "Refined change:",
    result["refined_change_percent"],
    "%"
)

print(
    "Candidate area:",
    result["candidate_area_ha"],
    "ha"
)

print(
    "Candidate regions:",
    result["candidate_regions"]
)

print(
    "Removed small regions:",
    result["removed_small_regions"]
)

print(
    "Refined mask:",
    result["refined_mask"]
)

print(
    "\nFirst appearance:",
    result["first_appearance"]
)

print(
    "Persistence to T4:",
    result["persistence_to_t4_percent"],
    "%"
)

print(
    "Continuous T2-T4:",
    result["continuous_t2_t4_percent"],
    "%"
)


print("\nTEMPORAL TIMELINE")

for label, evidence in result["temporal_timeline"].items():

    print(
        label,
        "->",
        evidence["status"],
        "|",
        evidence["loss_percent"],
        "%"
    )

print(
    "\nNote:",
    result["note"]
)

print(
    "\nLive GeoTrust Score:",
    result["live_geotrust_score"]
)

print(
    "Evidence Status:",
    result["live_geotrust_status"]
)

print(
    "Score Components:",
    result["live_score_components"]
)