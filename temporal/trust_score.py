def calculate_trust_score(
    persistence,
    confidence,
    quality,
    spatial_consistency
):

    # GeoTrust prototype weights
    score = (
        0.40 * persistence
        + 0.30 * confidence
        + 0.20 * quality
        + 0.10 * spatial_consistency
    )

    score = round(score, 2)

    # Trust classification
    if score >= 85:
        status = "VERIFIED"

    elif score >= 70:
        status = "HIGH TRUST"

    elif score >= 40:
        status = "REVIEW"

    else:
        status = "LOW TRUST"

    return {
        "geotrust_score": score,
        "status": status
    }


if __name__ == "__main__":

    result = calculate_trust_score(
        persistence=100,
        confidence=92,
        quality=90,
        spatial_consistency=95
    )

    print("\n----- GEOTRUST SCORE -----")
    print(result)