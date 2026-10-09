import io
import urllib.request

import torch
from PIL import Image
from transformers import (
    CLIPModel,
    CLIPProcessor
)


# =====================================================
# MODEL
# =====================================================

MODEL_NAME = "openai/clip-vit-base-patch32"

_clip_model = None
_clip_processor = None


def get_clip_model():
    """
    Load CLIP once and reuse it for later searches.
    """

    global _clip_model
    global _clip_processor

    if (
        _clip_model is None
        or _clip_processor is None
    ):

        print(
            "Loading CLIP semantic retrieval model..."
        )

        _clip_processor = (
            CLIPProcessor.from_pretrained(
                MODEL_NAME
            )
        )

        _clip_model = (
            CLIPModel.from_pretrained(
                MODEL_NAME
            )
        )

        _clip_model.eval()

        print(
            "CLIP model ready."
        )

    return (
        _clip_model,
        _clip_processor
    )


# =====================================================
# DOWNLOAD PREVIEW IMAGE
# =====================================================

def load_remote_image(url: str):
    """
    Download a Sentinel preview thumbnail.

    Preview imagery is used only for semantic
    retrieval/ranking.
    """

    request = urllib.request.Request(
        url,
        headers={
            "User-Agent":
                "GeoTrust-AI/1.0"
        }
    )

    with urllib.request.urlopen(
        request,
        timeout=20
    ) as response:

        image_bytes = response.read()


    image = Image.open(
        io.BytesIO(
            image_bytes
        )
    )

    return image.convert(
        "RGB"
    )


# =====================================================
# LIMIT CPU WORK
# =====================================================

def select_semantic_candidates(
    scenes: list,
    max_candidates: int = 24
):
    """
    Keep semantic retrieval reasonably fast on CPU.

    If many scenes are returned by STAC, choose
    observations distributed through the timeline.
    """

    if len(scenes) <= max_candidates:
        return scenes


    indexes = torch.linspace(
        0,
        len(scenes) - 1,
        steps=max_candidates
    ).round().long().tolist()


    return [
        scenes[index]
        for index in indexes
    ]


# =====================================================
# SEMANTIC RANKING
# =====================================================

def rank_scenes_semantically(
    query: str,
    scenes: list,
    top_k: int = 8,
    max_candidates: int = 24
):
    """
    Rank Sentinel-2 preview images against a text query
    using CLIP image/text embeddings.

    Example queries:
        new road construction
        cleared land
        new buildings
        vegetation clearing
        bridge construction
        infrastructure development

    Returns the highest-scoring scenes first.
    """

    query = (
        query or ""
    ).strip()


    if not query:

        raise ValueError(
            "Semantic query cannot be empty."
        )


    if not scenes:

        return []


    candidates = (
        select_semantic_candidates(
            scenes,
            max_candidates=max_candidates
        )
    )


    model, processor = (
        get_clip_model()
    )


    valid_scenes = []
    images = []


    print(
        f"Semantic retrieval: "
        f"processing {len(candidates)} candidate scenes..."
    )


    # -----------------------------------------
    # DOWNLOAD THUMBNAILS
    # -----------------------------------------

    for scene in candidates:

        thumbnail = (
            scene.get("thumbnail")
        )


        if not thumbnail:
            continue


        try:

            image = load_remote_image(
                thumbnail
            )

            images.append(
                image
            )

            valid_scenes.append(
                scene
            )

        except Exception as error:

            print(
                "Could not load preview:",
                scene.get("id"),
                error
            )


    if not images:

        raise ValueError(
            "No Sentinel preview images could be loaded."
        )


    # -----------------------------------------
    # CLIP INPUTS
    # -----------------------------------------

    image_inputs = processor(
        images=images,
        return_tensors="pt"
    )


    text_inputs = processor(
        text=[query],
        return_tensors="pt",
        padding=True
    )


    # -----------------------------------------
    # CREATE EMBEDDINGS
    # -----------------------------------------

    with torch.no_grad():

        image_outputs = model.get_image_features(
            **image_inputs
        )

        text_outputs = model.get_text_features(
            **text_inputs
        )

        image_features = (
            image_outputs.pooler_output
        )

        text_features = (
            text_outputs.pooler_output
        )


    # -----------------------------------------
    # NORMALIZE
    # -----------------------------------------

    image_features = (
        image_features
        /
        image_features.norm(
            dim=-1,
            keepdim=True
        )
    )


    text_features = (
        text_features
        /
        text_features.norm(
            dim=-1,
            keepdim=True
        )
    )


    # -----------------------------------------
    # COSINE SIMILARITY
    # -----------------------------------------

    similarities = (
        image_features
        @
        text_features.T
    ).squeeze(1)


    scores = (
        similarities
        .cpu()
        .tolist()
    )


    ranked = []


    for scene, score in zip(
        valid_scenes,
        scores
    ):

        ranked.append({
            **scene,

            "semantic_score":
                round(
                    float(score),
                    4
                ),

            "semantic_query":
                query
        })


    ranked.sort(
        key=lambda scene:
            scene["semantic_score"],
        reverse=True
    )


    return ranked[
        :min(
            top_k,
            len(ranked)
        )
    ]