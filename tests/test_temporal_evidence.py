from backend.services.spectral_change import (
    analyze_temporal_loss_evidence
)


result = analyze_temporal_loss_evidence(

    t1_path=
        "data/multispectral/T1_multispectral.tif",

    t2_path=
        "data/multispectral/T2_multispectral.tif",

    t3_path=
        "data/multispectral/T3_multispectral.tif",

    t4_path=
        "data/multispectral/T4_multispectral.tif",


    t1_scl_path=
        "data/scl/T1_scl.tif",

    t2_scl_path=
        "data/scl/T2_scl.tif",

    t3_scl_path=
        "data/scl/T3_scl.tif",

    t4_scl_path=
        "data/scl/T4_scl.tif"
)


print("\n======================================")
print("GEOTRUST TEMPORAL EVIDENCE")
print("======================================")

print(
    "First appearance:",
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


print("\nTIMELINE")

for label, evidence in result["timeline"].items():

    print(
        label,
        "->",
        evidence["status"],
        "|",
        evidence["loss_percent"],
        "%"
    )