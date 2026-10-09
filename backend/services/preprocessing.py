from pathlib import Path
import json
import cv2
import rasterio
from rasterio.warp import transform_bounds
from rasterio.windows import from_bounds, Window

from backend.services.stac_service import get_sentinel2_scene_assets
import numpy as np

from rasterio.warp import (
    reproject,
    Resampling
)

def crop_sentinel2_rgb(
    scene_id: str,
    west: float,
    south: float,
    east: float,
    north: float,
    output_path: str
):
    """
    Crop the real Sentinel-2 B04/B03/B02 bands
    to the requested WGS84 AOI.

    Output:
        3-band georeferenced GeoTIFF
        Band 1 = Red
        Band 2 = Green
        Band 3 = Blue
    """

    assets = get_sentinel2_scene_assets(scene_id)

    red_url = assets["red"]
    green_url = assets["green"]
    blue_url = assets["blue"]

    if not all([red_url, green_url, blue_url]):
        raise ValueError(
            "Scene is missing one or more RGB band assets."
        )

    output = Path(output_path)
    output.parent.mkdir(
        parents=True,
        exist_ok=True
    )

    # Helps GDAL efficiently read remote Cloud Optimized GeoTIFFs.
    env_options = {
        "GDAL_DISABLE_READDIR_ON_OPEN": "EMPTY_DIR"
    }

    with rasterio.Env(**env_options):

        # -----------------------------------------
        # USE RED BAND AS THE REFERENCE GRID
        # -----------------------------------------

        with rasterio.open(red_url) as red_src:

            projected_bounds = transform_bounds(
                "EPSG:4326",
                red_src.crs,
                west,
                south,
                east,
                north,
                densify_pts=21
            )

            window = from_bounds(
                *projected_bounds,
                transform=red_src.transform
            )

            window = (
                window
                .round_offsets()
                .round_lengths()
            )

            full_window = Window(
                0,
                0,
                red_src.width,
                red_src.height
            )

            try:
                window = window.intersection(
                    full_window
                )
            except Exception:
                raise ValueError(
                    "AOI does not intersect this Sentinel-2 scene."
                )

            red = red_src.read(
                1,
                window=window
            )

            crop_transform = (
                red_src.window_transform(
                    window
                )
            )

            reference_crs = red_src.crs
            reference_transform = red_src.transform
            reference_width = red_src.width
            reference_height = red_src.height

            profile = red_src.profile.copy()


        # -----------------------------------------
        # GREEN BAND
        # -----------------------------------------

        with rasterio.open(green_url) as green_src:

            if (
                green_src.crs != reference_crs
                or green_src.transform != reference_transform
                or green_src.width != reference_width
                or green_src.height != reference_height
            ):
                raise ValueError(
                    "Green band grid does not match red band grid."
                )

            green = green_src.read(
                1,
                window=window
            )


        # -----------------------------------------
        # BLUE BAND
        # -----------------------------------------

        with rasterio.open(blue_url) as blue_src:

            if (
                blue_src.crs != reference_crs
                or blue_src.transform != reference_transform
                or blue_src.width != reference_width
                or blue_src.height != reference_height
            ):
                raise ValueError(
                    "Blue band grid does not match red band grid."
                )

            blue = blue_src.read(
                1,
                window=window
            )


        # -----------------------------------------
        # WRITE GEOREFERENCED RGB CROP
        # -----------------------------------------

        profile.update(
            driver="GTiff",
            width=red.shape[1],
            height=red.shape[0],
            count=3,
            transform=crop_transform,
            compress="deflate"
        )

        with rasterio.open(
            output,
            "w",
            **profile
        ) as dst:

            dst.write(red, 1)
            dst.write(green, 2)
            dst.write(blue, 3)

            dst.set_band_description(
                1,
                "Red B04"
            )

            dst.set_band_description(
                2,
                "Green B03"
            )

            dst.set_band_description(
                3,
                "Blue B02"
            )


    return {
        "scene_id": scene_id,
        "output": str(output),
        "width": int(red.shape[1]),
        "height": int(red.shape[0]),
        "crs": str(reference_crs),
        "bands": [
            "B04",
            "B03",
            "B02"
        ]
    }
def align_scene_to_reference(
    scene_id: str,
    reference_path: str,
    output_path: str
):
    """
    Align a Sentinel-2 RGB scene to an existing
    reference GeoTIFF grid.

    The output will have exactly the same:
    - CRS
    - transform
    - width
    - height
    - pixel positions
    """

    assets = get_sentinel2_scene_assets(
        scene_id
    )

    urls = [
        assets["red"],
        assets["green"],
        assets["blue"]
    ]

    if not all(urls):
        raise ValueError(
            "Scene is missing RGB assets."
        )


    output = Path(output_path)

    output.parent.mkdir(
        parents=True,
        exist_ok=True
    )


    with rasterio.open(
        reference_path
    ) as ref:

        reference_crs = ref.crs
        reference_transform = ref.transform
        reference_width = ref.width
        reference_height = ref.height

        profile = ref.profile.copy()


    aligned_bands = []


    env_options = {
        "GDAL_DISABLE_READDIR_ON_OPEN":
            "EMPTY_DIR"
    }


    with rasterio.Env(
        **env_options
    ):

        for url in urls:

            destination = np.zeros(
                (
                    reference_height,
                    reference_width
                ),
                dtype=np.uint16
            )


            with rasterio.open(
                url
            ) as src:

                reproject(
                    source=rasterio.band(
                        src,
                        1
                    ),

                    destination=destination,

                    src_transform=
                        src.transform,

                    src_crs=
                        src.crs,

                    dst_transform=
                        reference_transform,

                    dst_crs=
                        reference_crs,

                    dst_nodata=0,

                    resampling=
                        Resampling.bilinear
                )


            aligned_bands.append(
                destination
            )


    profile.update(
        driver="GTiff",
        count=3,
        width=reference_width,
        height=reference_height,
        transform=reference_transform,
        crs=reference_crs,
        dtype="uint16",
        nodata=0,
        compress="deflate"
    )


    with rasterio.open(
        output,
        "w",
        **profile
    ) as dst:

        for index, band in enumerate(
            aligned_bands,
            start=1
        ):

            dst.write(
                band,
                index
            )


    return {
        "scene_id": scene_id,
        "output": str(output),
        "width": reference_width,
        "height": reference_height,
        "crs": str(reference_crs),
        "transform":
            tuple(reference_transform)
    }

def prepare_sequence_for_changeformer(
    scene_paths: dict,
    output_dir: str,
    size: int = 256
):
    """
    Convert aligned Sentinel-2 RGB GeoTIFFs into
    consistently normalized RGB PNGs.

    IMPORTANT:
    One shared normalization is calculated across
    the whole temporal sequence. Individual dates
    are NOT stretched separately.
    """

    output_dir = Path(output_dir)

    output_dir.mkdir(
        parents=True,
        exist_ok=True
    )


    images = {}
    valid_masks = []


    # -----------------------------------------
    # READ ALL FOUR ALIGNED SCENES
    # -----------------------------------------

    for label, path in scene_paths.items():

        with rasterio.open(path) as src:

            data = src.read(
                [1, 2, 3]
            ).astype(np.float32)

        images[label] = data

        valid = np.all(
            data > 0,
            axis=0
        )

        valid_masks.append(
            valid
        )


    # -----------------------------------------
    # COMMON VALID AREA
    # -----------------------------------------

    common_valid = np.logical_and.reduce(
        valid_masks
    )


    if not np.any(common_valid):

        raise ValueError(
            "No common valid pixels exist across T1-T4."
        )


    # -----------------------------------------
    # SHARED NORMALIZATION LIMITS
    #
    # Calculate one lower/upper range per RGB
    # band using ALL FOUR dates together.
    # -----------------------------------------

    lower = []
    upper = []


    for band_index in range(3):

        all_values = np.concatenate(
            [
                images[label][band_index][common_valid]
                for label in images
            ]
        )

        lower.append(
            float(
                np.percentile(
                    all_values,
                    2
                )
            )
        )

        upper.append(
            float(
                np.percentile(
                    all_values,
                    98
                )
            )
        )


    lower = np.array(
        lower,
        dtype=np.float32
    )

    upper = np.array(
        upper,
        dtype=np.float32
    )


    results = {}


    # -----------------------------------------
    # APPLY EXACT SAME NORMALIZATION
    # -----------------------------------------

    for label, data in images.items():

        rgb = np.zeros(
            (
                data.shape[1],
                data.shape[2],
                3
            ),
            dtype=np.uint8
        )


        for band_index in range(3):

            denominator = (
                upper[band_index]
                -
                lower[band_index]
            )

            if denominator <= 0:
                raise ValueError(
                    f"Invalid normalization range for band {band_index + 1}."
                )


            normalized = (
                (
                    data[band_index]
                    -
                    lower[band_index]
                )
                /
                denominator
            )


            normalized = np.clip(
                normalized,
                0,
                1
            )


            rgb[:, :, band_index] = (
                normalized * 255
            ).astype(
                np.uint8
            )


        # -------------------------------------
        # SAME GEOMETRIC RESIZE FOR ALL DATES
        # -------------------------------------

        resized = cv2.resize(
            rgb,
            (
                size,
                size
            ),
            interpolation=cv2.INTER_AREA
        )


        output_path = (
            output_dir /
            f"{label}.png"
        )


        # OpenCV expects BGR when writing.
        cv2.imwrite(
            str(output_path),
            cv2.cvtColor(
                resized,
                cv2.COLOR_RGB2BGR
            )
        )


        results[label] = str(
            output_path
        )


    # -----------------------------------------
    # SAVE NORMALIZATION METADATA
    # -----------------------------------------

    metadata = {

        "method":
            "shared_sequence_percentile",

        "percentiles": {
            "lower": 2,
            "upper": 98
        },

        "rgb_lower": {
            "red": float(lower[0]),
            "green": float(lower[1]),
            "blue": float(lower[2])
        },

        "rgb_upper": {
            "red": float(upper[0]),
            "green": float(upper[1]),
            "blue": float(upper[2])
        },

        "output_size": [
            size,
            size
        ],

        "files":
            results
    }


    metadata_path = (
        output_dir /
        "normalization.json"
    )


    with open(
        metadata_path,
        "w",
        encoding="utf-8"
    ) as file:

        json.dump(
            metadata,
            file,
            indent=2
        )


    return {
        "images": results,
        "normalization": metadata,
        "metadata_path": str(
            metadata_path
        )
    }

def align_scene_multispectral_to_reference(
    scene_id: str,
    reference_path: str,
    output_path: str
):
    """
    Align Sentinel-2 Red, Green, Blue and NIR bands
    onto an existing reference grid.

    Output band order:
        1 = B04 Red
        2 = B03 Green
        3 = B02 Blue
        4 = B08 NIR
    """

    assets = get_sentinel2_scene_assets(
        scene_id
    )

    band_urls = [
        assets["red"],
        assets["green"],
        assets["blue"],
        assets["nir"]
    ]

    if not all(band_urls):
        raise ValueError(
            "Scene is missing one or more RGB/NIR assets."
        )

    output = Path(output_path)

    output.parent.mkdir(
        parents=True,
        exist_ok=True
    )

    # -----------------------------------------
    # READ REFERENCE GRID
    # -----------------------------------------

    with rasterio.open(
        reference_path
    ) as ref:

        reference_crs = ref.crs
        reference_transform = ref.transform
        reference_width = ref.width
        reference_height = ref.height

        profile = ref.profile.copy()


    aligned_bands = []


    env_options = {
        "GDAL_DISABLE_READDIR_ON_OPEN":
            "EMPTY_DIR"
    }


    # -----------------------------------------
    # ALIGN EVERY BAND
    # -----------------------------------------

    with rasterio.Env(
        **env_options
    ):

        for url in band_urls:

            destination = np.zeros(
                (
                    reference_height,
                    reference_width
                ),
                dtype=np.uint16
            )


            with rasterio.open(
                url
            ) as src:

                reproject(
                    source=rasterio.band(
                        src,
                        1
                    ),

                    destination=destination,

                    src_transform=
                        src.transform,

                    src_crs=
                        src.crs,

                    src_nodata=
                        src.nodata,

                    dst_transform=
                        reference_transform,

                    dst_crs=
                        reference_crs,

                    dst_nodata=0,

                    resampling=
                        Resampling.bilinear
                )


            aligned_bands.append(
                destination
            )


    # -----------------------------------------
    # SAVE FOUR-BAND GEOTIFF
    # -----------------------------------------

    profile.update(
        driver="GTiff",
        count=4,
        width=reference_width,
        height=reference_height,
        transform=reference_transform,
        crs=reference_crs,
        dtype="uint16",
        nodata=0,
        compress="deflate"
    )


    with rasterio.open(
        output,
        "w",
        **profile
    ) as dst:

        for index, band in enumerate(
            aligned_bands,
            start=1
        ):
            dst.write(
                band,
                index
            )


        dst.set_band_description(
            1,
            "Red B04"
        )

        dst.set_band_description(
            2,
            "Green B03"
        )

        dst.set_band_description(
            3,
            "Blue B02"
        )

        dst.set_band_description(
            4,
            "NIR B08"
        )


    return {
        "scene_id":
            scene_id,

        "output":
            str(output),

        "width":
            reference_width,

        "height":
            reference_height,

        "crs":
            str(reference_crs),

        "bands": [
            "B04",
            "B03",
            "B02",
            "B08"
        ]
    }

def align_scl_to_reference(
    scene_id: str,
    reference_path: str,
    output_path: str
):
    """
    Align Sentinel-2 Scene Classification Layer (SCL)
    to the GeoTrust reference grid.

    SCL is categorical, therefore nearest-neighbour
    resampling is used.
    """

    assets = get_sentinel2_scene_assets(
        scene_id
    )

    scl_url = assets.get("scl")

    if not scl_url:
        raise ValueError(
            f"SCL asset missing for scene: {scene_id}"
        )


    output = Path(output_path)

    output.parent.mkdir(
        parents=True,
        exist_ok=True
    )


    # -----------------------------------------
    # REFERENCE GRID
    # -----------------------------------------

    with rasterio.open(
        reference_path
    ) as ref:

        reference_crs = ref.crs
        reference_transform = ref.transform
        reference_width = ref.width
        reference_height = ref.height


    destination = np.zeros(
        (
            reference_height,
            reference_width
        ),
        dtype=np.uint8
    )


    # -----------------------------------------
    # ALIGN SCL
    # -----------------------------------------

    with rasterio.Env(
        GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR"
    ):

        with rasterio.open(
            scl_url
        ) as src:

            reproject(
                source=rasterio.band(
                    src,
                    1
                ),

                destination=destination,

                src_transform=
                    src.transform,

                src_crs=
                    src.crs,

                src_nodata=
                    src.nodata,

                dst_transform=
                    reference_transform,

                dst_crs=
                    reference_crs,

                dst_nodata=0,

                resampling=
                    Resampling.nearest
            )


    profile = {
        "driver": "GTiff",
        "width": reference_width,
        "height": reference_height,
        "count": 1,
        "dtype": "uint8",
        "crs": reference_crs,
        "transform": reference_transform,
        "nodata": 0,
        "compress": "deflate"
    }


    with rasterio.open(
        output,
        "w",
        **profile
    ) as dst:

        dst.write(
            destination,
            1
        )

        dst.set_band_description(
            1,
            "Sentinel-2 SCL"
        )


    return {
        "scene_id": scene_id,
        "output": str(output),
        "width": reference_width,
        "height": reference_height
    }