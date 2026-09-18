const analyzeButton = document.getElementById("analyzeButton");
const loadingMessage = document.getElementById("loadingMessage");


async function loadAnalysis() {

    const timeline = document.getElementById("timeline");

    try {

        const response = await fetch(
            "http://127.0.0.1:8000/analysis"
        );

        if (!response.ok) {
            throw new Error(
                "Backend returned error: " + response.status
            );
        }

        const data = await response.json();


        // Main score
        document.getElementById("score").textContent =
            data.geotrust_score;

        document.getElementById("status").textContent =
            data.status;


        // Metrics
        document.getElementById("firstAppearance").textContent =
            data.first_appearance;

        document.getElementById("persistence").textContent =
            data.persistence + "%";

        document.getElementById("confidence").textContent =
            data.model_confidence + "%";

        document.getElementById("spatial").textContent =
            data.spatial_consistency + "%";

        document.getElementById("quality").textContent =
            data.image_quality + "%";


        // Clear old timeline
        timeline.innerHTML = "";


        // Build timeline
        data.timeline.forEach(item => {

            const box = document.createElement("div");
            box.className = "timeline-item";

            const time = document.createElement("h3");
            time.textContent = item.time;

            const status = document.createElement("p");
            status.textContent = item.status;

            box.appendChild(time);
            box.appendChild(status);

            timeline.appendChild(box);
        });


        return true;

    } catch (error) {

        console.error(error);

        loadingMessage.textContent =
            "Error: Could not run GeoTrust analysis.";

        return false;
    }
}


analyzeButton.addEventListener(
    "click",
    async () => {

        analyzeButton.disabled = true;

        analyzeButton.textContent =
            "ANALYZING...";

        loadingMessage.textContent =
            "Running ChangeFormer. Please wait...";


        const success = await loadAnalysis();


        if (success) {

            loadingMessage.textContent =
                "Analysis complete.";

            analyzeButton.textContent =
                "RUN ANALYSIS AGAIN";

        } else {

            analyzeButton.textContent =
                "TRY AGAIN";
        }


        analyzeButton.disabled = false;
    }
);