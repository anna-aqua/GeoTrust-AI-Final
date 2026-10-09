from ai.change_detector import detect_change


T1 = "data/model_ready/T1.png"
T2 = "data/model_ready/T2.png"
T3 = "data/model_ready/T3.png"
T4 = "data/model_ready/T4.png"


comparisons = {
    "T1_T2": T2,
    "T1_T3": T3,
    "T1_T4": T4,
}


print("\n======================================")
print("GEOTRUST REAL SENTINEL-2 CHANGE TEST")
print("======================================")


results = {}


for name, after_path in comparisons.items():

    print(f"\nRunning {name}...")

    result = detect_change(
        before_path=T1,
        after_path=after_path,
        output_name=f"{name}_mask.png",
        output_dir="results/real_sentinel"
    )

    results[name] = result


    if result.get("success"):

        print(
            "Change:",
            result.get("change_percentage"),
            "%"
        )

        print(
            "Confidence:",
            result.get("confidence")
        )

        print(
            "Mask:",
            result.get("mask_path")
        )

    else:

        print(
            "FAILED:",
            result.get("error")
        )


print("\n======================================")
print("SUMMARY")
print("======================================")


for name, result in results.items():

    if result.get("success"):

        print(
            name,
            "->",
            f"{result.get('change_percentage')}% change",
            "| confidence:",
            result.get("confidence")
        )

    else:

        print(
            name,
            "-> FAILED:",
            result.get("error")
        )