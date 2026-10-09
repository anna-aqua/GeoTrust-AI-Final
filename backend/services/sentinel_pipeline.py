
from pathlib import Path
from backend.services.spectral_change import (
    detect_persistent_vegetation_loss,
    refine_persistent_loss_mask,
    create_persistent_loss_overlay,
    analyze_temporal_loss_evidence,
    calculate_live_geotrust_score
)
from backend.services.preprocessing import (
    crop_sentinel2_rgb,
    align_scene_multispectral_to_reference
)
from backend.services.preprocessing import (
    crop_sentinel2_rgb,
    align_scene_multispectral_to_reference,
    prepare_sequence_for_changeformer,
    align_scl_to_reference
)
from backend.services.spectral_change import (
    detect_persistent_vegetation_loss,
    refine_persistent_loss_mask,
    create_persistent_loss_overlay
)


def run_sentinel_geotrust_pipeline(
    scenes: list,
    west: float,
    south: float,
    east: float,
    north: float,
    output_dir: str
):
    """
    Run the GeoTrust Sentinel-2 spectral change pipeline.

    scenes must contain exactly:
        T1, T2, T3, T4
    """

    if len(scenes) != 4:
        raise ValueError(
            "Exactly four Sentinel-2 scenes are required."
        )

    output_dir = Path(output_dir)

    processed_dir = (
        output_dir /
        "processed"
    )

    multispectral_dir = (
        output_dir /
        "multispectral"
    )

    spectral_dir = (
        output_dir /
        "spectral"
    )

    scl_dir = output_dir / "scl"
    scl_dir.mkdir(
    parents=True,
    exist_ok=True
)

    processed_dir.mkdir(
        parents=True,
        exist_ok=True
    )

    multispectral_dir.mkdir(
        parents=True,
        exist_ok=True
    )

    spectral_dir.mkdir(
        parents=True,
        exist_ok=True
    )


    # =================================================
    # 1. T1 REFERENCE AOI CROP
    # =================================================

    t1_scene = scenes[0]["id"]

    reference_path = (
        processed_dir /
        "T1_reference.tif"
    )

    crop_sentinel2_rgb(
        scene_id=t1_scene,

        west=west,
        south=south,
        east=east,
        north=north,

        output_path=str(
            reference_path
        )
    )


    # =================================================
    # 2. ALIGN T1-T4 RGB + NIR
    # =================================================

    multispectral_paths = {}

    scl_paths = {}


    for index, scene in enumerate(
        scenes,
        start=1
    ):

        label = f"T{index}"

        output_path = (
            multispectral_dir /
            f"{label}_multispectral.tif"
        )


        align_scene_multispectral_to_reference(
            scene_id=scene["id"],

            reference_path=str(
                reference_path
            ),

            output_path=str(
                output_path
            )
        )


        multispectral_paths[
            label
        ] = str(
            output_path
        )
                # -------------------------------------
        # ALIGN SCL QUALITY LAYER
        # -------------------------------------

        scl_output_path = (
            scl_dir /
            f"{label}_scl.tif"
        )

        align_scl_to_reference(
            scene_id=scene["id"],

            reference_path=str(
                reference_path
            ),

            output_path=str(
                scl_output_path
            )
        )

        scl_paths[label] = str(
            scl_output_path
        )


    # =================================================
    # 3. RAW PERSISTENT NDVI LOSS
    # =================================================

    raw_mask_path = (
        spectral_dir /
        "persistent_loss_raw.tif"
    )


    raw_result = (
    detect_persistent_vegetation_loss(

        t1_path=
            multispectral_paths["T1"],

        t2_path=
            multispectral_paths["T2"],

        t3_path=
            multispectral_paths["T3"],

        t4_path=
            multispectral_paths["T4"],


        t1_scl_path=
            scl_paths["T1"],

        t2_scl_path=
            scl_paths["T2"],

        t3_scl_path=
            scl_paths["T3"],

        t4_scl_path=
            scl_paths["T4"],


        output_path=str(
            raw_mask_path
        )
    )
)


    # =================================================
    # 4. SPATIAL REFINEMENT
    # =================================================

    refined_mask_path = (
        spectral_dir /
        "persistent_loss_refined.tif"
    )


    refined_result = (
        refine_persistent_loss_mask(

            input_path=str(
                raw_mask_path
            ),

            output_path=str(
                refined_mask_path
            ),

            min_component_pixels=20
        )
    )
        # =================================================
    # 5. SHARED RGB NORMALIZATION FOR VISUALIZATION
    # =================================================

    visualization_dir = (
        output_dir /
        "visualization"
    )

    normalization_result = (
        prepare_sequence_for_changeformer(
            scene_paths={
                "T1": multispectral_paths["T1"],
                "T2": multispectral_paths["T2"],
                "T3": multispectral_paths["T3"],
                "T4": multispectral_paths["T4"]
            },

            output_dir=str(
                visualization_dir
            ),

            size=256
        )
    )


    # =================================================
    # 6. CREATE T4 RED CHANGE OVERLAY
    # =================================================

    overlay_path = (
        spectral_dir /
        "T4_persistent_loss_overlay.png"
    )


    overlay_result = (
        create_persistent_loss_overlay(

            base_multispectral_path=
                multispectral_paths["T4"],

            mask_path=str(
                refined_mask_path
            ),

            normalization_path=
                normalization_result[
                    "metadata_path"
                ],

            output_path=str(
                overlay_path
            ),

            alpha=0.55
        )
    )
        # =================================================
    # TEMPORAL EVIDENCE
    # =================================================

    temporal_result = (
        analyze_temporal_loss_evidence(

            t1_path=
                multispectral_paths["T1"],

            t2_path=
                multispectral_paths["T2"],

            t3_path=
                multispectral_paths["T3"],

            t4_path=
                multispectral_paths["T4"],


            t1_scl_path=
                scl_paths["T1"],

            t2_scl_path=
                scl_paths["T2"],

            t3_scl_path=
                scl_paths["T3"],

            t4_scl_path=
                scl_paths["T4"]
        )
    )

        # =================================================
    # LIVE GEOTRUST EVIDENCE SCORE
    # =================================================

    raw_changed_pixels = (
        raw_result[
            "changed_pixels"
        ]
    )

    refined_changed_pixels = (
        refined_result[
            "changed_pixels"
        ]
    )


    spatial_coherence = (
        refined_changed_pixels
        /
        raw_changed_pixels
        *
        100

        if raw_changed_pixels > 0
        else 0.0
    )


    live_score = (
        calculate_live_geotrust_score(

            persistence_percent=
                temporal_result[
                    "persistence_to_t4_percent"
                ],

            continuous_percent=
                temporal_result[
                    "continuous_t2_t4_percent"
                ],

            quality_percent=
                temporal_result[
                    "valid_pixel_percent"
                ],

            spatial_coherence_percent=
                spatial_coherence
        )
    )


    return {
        "success": True,

        "method":
            "Sentinel-2 persistent NDVI loss screening",

        "scene_ids": {
            f"T{i + 1}":
                scene["id"]

            for i, scene
            in enumerate(scenes)
        },

        "raw_change_percent":
            raw_result[
                "persistent_loss_percent"
            ],

        "refined_change_percent":
            refined_result[
                "changed_percent"
            ],

        "candidate_area_ha":
            refined_result[
                "changed_area_ha"
            ],

        "candidate_regions":
            refined_result[
                "kept_components"
            ],

        "removed_small_regions":
            refined_result[
                "removed_components"
            ],

        "raw_mask":
            str(raw_mask_path),

        "refined_mask":
            str(refined_mask_path),

                "overlay":
            overlay_result[
                "output"
            ],

        "multispectral":
            multispectral_paths,

        "note":
            "Candidate spectral change only; not confirmed land-cover change.",
        "scl":
            scl_paths,

        "scl_filtering":
            True,

                "first_appearance":
            temporal_result[
                "first_appearance"
            ],

        "persistence_to_t4_percent":
            temporal_result[
                "persistence_to_t4_percent"
            ],

        "continuous_t2_t4_percent":
            temporal_result[
                "continuous_t2_t4_percent"
            ],

        "temporal_timeline":
            temporal_result[
                "timeline"
            ],
        

        "live_geotrust_score":
            live_score["score"],

        "live_geotrust_status":
            live_score["status"],

        "live_geotrust_base_status":
            live_score.get("base_status"),

        "live_temporal_guard":
            live_score.get("temporal_guard"),

        "live_spatial_guard":
            live_score.get("spatial_guard"),

        "live_score_components":
            live_score["components"],

        "live_score_weights":
            live_score["weights"],    
    }