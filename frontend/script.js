// =====================================================
// GeoTrust AI Frontend Controller
// Multi-Sensor + Multi-Temporal + Dual Map Integration
// Backend: http://127.0.0.1:8000
// =====================================================

const API_URL = "http://127.0.0.1:8000";

// =====================================================
// GLOBAL STATE
// =====================================================

let selectedSensorId = null;
let availableSensors = [];
let latestAnalysisData = null;
let latestSatelliteScenes = [];
let selectedArchiveScenes = [];
let archiveModifyMode = false;
let modifyTargetIndex = null;

let temporalData = null;
let temporalIndex = 0;
let temporalView = "original";

// Location picker map
let locationPickerMap = null;
let locationPickerMarker = null;

// Intelligence/results map
let analysisMap = null;
let analysisMarkers = [];
// Live satellite archive map
let archiveMap = null;
let archiveAoiRectangle = null;
let archiveAoiStart = null;
let archiveAoiDragging = false;
// =====================================================
// 3D GLOBE EXPLORER
// =====================================================

let geoTrustGlobe = null;
let globeMarker = null;
let globeSelectedLocation = null;
let latestSemanticScenes = [];
let currentAnalysisId =
    sessionStorage.getItem(
        "currentAnalysisId"
    ) || null;

// =====================================================
// RELIABLE BASEMAP
// Local vector fallback + optional satellite imagery.
// =====================================================

const OFFLINE_WORLD_GEOJSON =
    "world-lowres.geojson";


function addGeoTrustBasemap(map) {

    if (
        !map ||
        typeof L === "undefined"
    ) {
        return;
    }

    const container =
        map.getContainer();

    container?.classList.add(
        "geotrust-map"
    );

    if (
        !map.getPane(
            "offlineBasemapPane"
        )
    ) {

        const pane =
            map.createPane(
                "offlineBasemapPane"
            );

        pane.style.zIndex = "150";
        pane.style.pointerEvents = "none";
    }

    fetch(
        OFFLINE_WORLD_GEOJSON,
        {
            cache: "force-cache"
        }
    )
        .then(response => {

            if (!response.ok) {
                throw new Error(
                    `Offline basemap HTTP ${response.status}`
                );
            }

            return response.json();
        })
        .then(worldData => {

            L.geoJSON(
                worldData,
                {
                    pane:
                        "offlineBasemapPane",

                    interactive:
                        false,

                    style: {
                        color:
                            "#3d7684",

                        weight:
                            0.65,

                        opacity:
                            0.9,

                        fillColor:
                            "#12313a",

                        fillOpacity:
                            0.96
                    }
                }
            ).addTo(
                map
            );
        })
        .catch(error => {

            console.warn(
                "GeoTrust offline basemap could not load:",
                error
            );
        });


    if (
        !map.getPane(
            "offlineGridPane"
        )
    ) {

        const pane =
            map.createPane(
                "offlineGridPane"
            );

        pane.style.zIndex = "160";
        pane.style.pointerEvents = "none";
    }

    const gridStyle = {
        pane:
            "offlineGridPane",

        color:
            "#24505c",

        weight:
            0.45,

        opacity:
            0.32,

        interactive:
            false
    };

    for (
        let lat = -60;
        lat <= 60;
        lat += 30
    ) {

        L.polyline(
            [
                [lat, -180],
                [lat, 180]
            ],
            gridStyle
        ).addTo(
            map
        );
    }

    for (
        let lng = -150;
        lng <= 150;
        lng += 30
    ) {

        L.polyline(
            [
                [-85, lng],
                [85, lng]
            ],
            gridStyle
        ).addTo(
            map
        );
    }


    const statusControl =
        L.control(
            {
                position:
                    "bottomleft"
            }
        );

    statusControl.onAdd =
        () => {

            const div =
                L.DomUtil.create(
                    "div",
                    "geotrust-map-source"
                );

            div.textContent =
                "Satellite basemap";

            return div;
        };

    statusControl.addTo(
        map
    );

    const statusElement =
        statusControl.getContainer();


    const imageryLayer =
        L.tileLayer(
            "https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
            {
                maxNativeZoom:
                    17,

                maxZoom:
                    18,

                crossOrigin:
                    true,

                attribution:
                    "Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community"
            }
        );

    let tileErrors = 0;
    let tileLoads = 0;
    let fallbackActivated = false;


    const activateOfflineFallback =
        () => {

            if (
                fallbackActivated
            ) {
                return;
            }

            fallbackActivated =
                true;

            if (
                map.hasLayer(
                    imageryLayer
                )
            ) {
                map.removeLayer(
                    imageryLayer
                );
            }

            container?.classList.add(
                "geotrust-map--offline"
            );

            if (
                statusElement
            ) {
                statusElement.textContent =
                    "Offline world basemap";
            }

            console.warn(
                "Remote satellite tiles unavailable. " +
                "GeoTrust switched to its bundled offline world basemap."
            );
        };


    imageryLayer.on(
        "tileload",
        () => {

            tileLoads += 1;

            if (
                statusElement
            ) {
                statusElement.textContent =
                    "Satellite basemap";
            }
        }
    );


    imageryLayer.on(
        "tileerror",
        () => {

            tileErrors += 1;

            if (
                tileErrors >= 4 &&
                tileLoads === 0
            ) {
                activateOfflineFallback();
            }
        }
    );


    imageryLayer.addTo(
        map
    );


    window.setTimeout(
        () => {

            if (
                tileLoads === 0
            ) {
                activateOfflineFallback();
            }
        },
        4500
    );
}

function addMapPlaceLabels(map) {

    if (!map || typeof L === "undefined") {
        return;
    }

    // Keep labels above satellite imagery
    if (!map.getPane("placeLabelsPane")) {

        const pane =
            map.createPane("placeLabelsPane");

        pane.style.zIndex = "260";
        pane.style.pointerEvents = "none";
    }

    L.tileLayer(
        "https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}",
        {
            pane: "placeLabelsPane",
            maxZoom: 18,
            attribution: "Labels © Esri"
        }
    ).addTo(map);
}


// =====================================================
// MAIN ELEMENTS
// =====================================================

const analyzeButton =
    document.getElementById("analyzeButton");

const loadingMessage =
    document.getElementById("loadingMessage");


// =====================================================
// COMPARISON ELEMENTS
// =====================================================

const comparisonContainer =
    document.getElementById("comparisonContainer");

const beforeWrapper =
    document.getElementById("beforeWrapper");

const beforeImage =
    document.getElementById("beforeImage");

const afterImage =
    document.getElementById("afterImage");

const sliderHandle =
    document.getElementById("sliderHandle");


// =====================================================
// OVERLAY ELEMENTS
// =====================================================

const overlayContainer =
    document.getElementById("overlayContainer");

const overlayBase =
    document.getElementById("overlayBase");

const overlayMask =
    document.getElementById("overlayMask");

const opacitySlider =
    document.getElementById("opacitySlider");

const opacityValue =
    document.getElementById("opacityValue");


// =====================================================
// BASIC HELPERS
// =====================================================

function setText(id, value) {

    const element =
        document.getElementById(id);

    if (element) {
        element.textContent =
            value ?? "--";
    }
}


function absoluteUrl(path) {

    if (!path) {
        return "";
    }

    if (
        path.startsWith("http://") ||
        path.startsWith("https://")
    ) {
        return path;
    }

    if (path.startsWith("/")) {
        return `${API_URL}${path}`;
    }

    return `${API_URL}/${path}`;
}


function setImage(id, path) {

    const image =
        document.getElementById(id);

    if (!image || !path) {
        return;
    }

    image.src =
        absoluteUrl(path);
}


function formatPercent(value) {

    if (
        value === undefined ||
        value === null ||
        value === ""
    ) {
        return "--";
    }

    return `${value}%`;
}


function escapeHtml(value) {

    const text =
        String(value ?? "");

    return text
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#039;");
}


function formatBackendError(detail) {

    if (!detail) {
        return "";
    }

    if (typeof detail === "string") {
        return detail;
    }

    if (Array.isArray(detail)) {

        return detail
            .map(item => {

                if (typeof item === "string") {
                    return item;
                }

                if (item.msg) {

                    const location =
                        Array.isArray(item.loc)
                            ? item.loc.join(" → ")
                            : "";

                    return location
                        ? `${location}: ${item.msg}`
                        : item.msg;
                }

                return JSON.stringify(item);
            })
            .join(" | ");
    }

    return JSON.stringify(detail);
}


// =====================================================
// SAFE COORDINATE PARSING
// =====================================================
//
// IMPORTANT: Number(null) === 0, which is a finite number. Naively
// coercing a possibly-null coordinate with Number(...) would treat
// "no coordinate" as "coordinate 0,0" and could plot a fake marker
// at Null Island. This helper treats null/undefined/""/NaN as "no
// coordinate" (returns null) and never returns 0 unless 0 was a
// genuine, explicitly provided value.
// =====================================================

function toFiniteCoordinate(value) {

    if (
        value === null ||
        value === undefined ||
        value === ""
    ) {
        return null;
    }

    const number =
        Number(value);

    return Number.isFinite(number)
        ? number
        : null;
}

function isValidLatitude(value) {
    return value !== null && Number.isFinite(value) && value >= -90 && value <= 90;
}
function isValidLongitude(value) {
    return value !== null && Number.isFinite(value) && value >= -180 && value <= 180;
}
function hasValidCoordinatePair(latitude, longitude) {
    return isValidLatitude(latitude) && isValidLongitude(longitude);
}

async function submitReview(decision) {

    const note =
        document.getElementById(
            "analystNote"
        ).value;

    if (!currentAnalysisId) {

        document.getElementById(
            "reviewStatus"
        ).textContent =
            "No analysis ID available. Run analysis first.";

        return;
    }

    try {

        const response = await fetch(
            `http://127.0.0.1:8000/analysis/${currentAnalysisId}/review`,
            {
                method: "POST",

                headers: {
                    "Content-Type":
                        "application/json"
                },

                body: JSON.stringify({
                    decision: decision,
                    note: note
                })
            }
        );

        const data =
            await response.json();
            
        if (!response.ok) {

            throw new Error(
                data.detail ||
                "Could not save analyst review."
            );
        }
        currentAnalysisId =
            data.analysis_id;

        console.log(
            "LIVE SENTINEL ANALYSIS ID:",
            currentAnalysisId
        );

        console.log(
            "Review saved:",
            data
        );


        const reviewStatus =
            document.getElementById(
                "reviewStatus"
            );


        if (decision === "CONFIRMED") {

            reviewStatus.textContent =
                "✓ Decision saved: CONFIRMED";

            reviewStatus.className =
                "analyst-review-status confirmed";

        } else {

            reviewStatus.textContent =
                "✕ Decision saved: REJECTED";

            reviewStatus.className =
                "analyst-review-status rejected";
        }

    } catch (error) {

        console.error(
            "Review error:",
            error
        );

        document.getElementById(
            "reviewStatus"
        ).textContent =
            "Could not save decision.";
    }
}




document.getElementById(
    "confirmChange"
).onclick = () =>
    submitReview("CONFIRMED");


document.getElementById(
    "rejectChange"
).onclick = () =>
    submitReview("REJECTED");
// =====================================================
// SENSOR SUPPORT
// =====================================================

async function loadSensors() {

    const sensorContainer =
        document.getElementById(
            "sensorOptions"
        );

    const sensorApiStatus =
        document.getElementById(
            "sensorApiStatus"
        );

    if (!sensorContainer) {

        console.warn(
            "sensorOptions element not found."
        );

        return;
    }

    sensorContainer.innerHTML = `
        <p class="sensor-loading">
            Loading satellite sensors...
        </p>
    `;

    if (sensorApiStatus) {
        sensorApiStatus.textContent =
            "Loading sensors...";
    }

    try {

        const response =
            await fetch(
                `${API_URL}/sensors`
            );

        const data =
            await response.json();

        if (!response.ok) {

            throw new Error(
                data.detail ||
                "Could not load sensors."
            );
        }

        availableSensors =
            Array.isArray(data.sensors)
                ? data.sensors
                : [];

        if (!availableSensors.length) {

            throw new Error(
                "Backend returned no sensors."
            );
        }

        renderSensors();

        const defaultSensor =
            availableSensors.find(
                sensor =>
                    sensor.id ===
                    "sentinel-2"
            ) ||
            availableSensors.find(
                sensor =>
                    sensor.ai_compatible
            ) ||
            availableSensors[0];

        selectSensor(
            defaultSensor.id
        );

        if (sensorApiStatus) {

            sensorApiStatus.textContent =
                `${availableSensors.length} sensors available`;

            sensorApiStatus.classList.add("ready");
            sensorApiStatus.classList.remove("error");
        }

    }
    catch (error) {

        console.error(
            "Sensor loading error:",
            error
        );

        sensorContainer.innerHTML = `
            <div class="sensor-error">
                Unable to load sensor configuration.
                Make sure the GeoTrust backend is running.
            </div>
        `;

        if (sensorApiStatus) {
            sensorApiStatus.textContent =
                "Sensor API unavailable";

            sensorApiStatus.classList.add("error");
            sensorApiStatus.classList.remove("ready");
        }
    }
}


function renderSensors() {

    const sensorContainer =
        document.getElementById(
            "sensorOptions"
        );

    if (!sensorContainer) {
        return;
    }

    sensorContainer.innerHTML =
        "";

    availableSensors.forEach(
        sensor => {

            const card =
                document.createElement(
                    "button"
                );

            card.type =
                "button";

            card.className =
                "sensor-card";

            card.dataset.sensorId =
                sensor.id;

            if (!sensor.ai_compatible) {

                // Matches CSS ".sensor-card.experimental"
                card.classList.add(
                    "experimental"
                );
            }

            card.innerHTML = `
                <div class="sensor-card-top">

                    <strong>
                        ${escapeHtml(sensor.name)}
                    </strong>

                    <span class="sensor-status ${
                        sensor.ai_compatible
                            ? "supported"
                            : "experimental"
                    }">
                        ${escapeHtml(sensor.status)}
                    </span>

                </div>

                <div class="sensor-modality">
                    ${escapeHtml(sensor.modality)}
                </div>

                <div class="sensor-provider">
                    ${escapeHtml(sensor.provider)}
                </div>
            `;

            card.addEventListener(
                "click",
                () => {

                    selectSensor(
                        sensor.id
                    );
                }
            );

            sensorContainer.appendChild(
                card
            );
        }
    );
}


function selectSensor(sensorId) {

    const sensor =
        availableSensors.find(
            item =>
                item.id === sensorId
        );

    if (!sensor) {
        return;
    }

    selectedSensorId =
        sensor.id;

    document
        .querySelectorAll(
            ".sensor-card"
        )
        .forEach(card => {

            // Matches CSS ".sensor-card.selected"
            card.classList.toggle(
                "selected",
                card.dataset.sensorId ===
                    sensor.id
            );
        });

    updateSensorDetails(
        sensor
    );
}


function updateSensorDetails(sensor) {

    setText(
        "selectedSensorName",
        sensor.name
    );

    setText(
        "selectedSensorProvider",
        sensor.provider
    );

    setText(
        "selectedSensorModality",
        sensor.modality
    );

    setText(
        "selectedSensorPipeline",
        sensor.pipeline
    );

    setText(
        "selectedSensorStatus",
        sensor.status
    );

    const warning =
        document.getElementById(
            "sensorWarning"
        );

    if (!warning) {
        return;
    }

    if (!sensor.ai_compatible) {

        warning.classList.add("visible");

        warning.textContent =
            `${sensor.name} is marked ${sensor.status}. ` +
            `The current GeoTrust ChangeFormer pipeline ` +
            `supports compatible optical imagery. ` +
            `SAR imagery requires SAR-specific preprocessing ` +
            `and a compatible model.`;

    }
    else {

        warning.classList.remove("visible");

        warning.textContent =
            "";
    }
}

// =====================================================
// GEOTRUST 3D GLOBE
// =====================================================

function initializeGeoTrustGlobe() {

    const globeElement =
        document.getElementById(
            "geoTrustGlobe"
        );

    if (
        !globeElement ||
        typeof maplibregl === "undefined"
    ) {
        return;
    }


    if (geoTrustGlobe) {
        return;
    }


    geoTrustGlobe = new maplibregl.Map({
        container: "geoTrustGlobe",

        style:
            "https://tiles.openfreemap.org/styles/liberty",

        center: [
            78.9629,
            20.5937
        ],

        zoom: 1.8,

        minZoom: 0,

        maxZoom: 16
    });


    // -----------------------------------------
    // SWITCH TO 3D GLOBE
    // -----------------------------------------

    geoTrustGlobe.on(
        "style.load",
        () => {

            geoTrustGlobe.setProjection({
                type: "globe"
            });
        }
    );


    // -----------------------------------------
    // MAP CONTROLS
    // -----------------------------------------

    geoTrustGlobe.addControl(
        new maplibregl.NavigationControl(),
        "top-right"
    );


    // -----------------------------------------
    // SELECT LOCATION ON GLOBE
    // -----------------------------------------

    geoTrustGlobe.on(
        "click",
        event => {

            const longitude =
                event.lngLat.lng;

            const latitude =
                event.lngLat.lat;


            globeSelectedLocation = {
                latitude,
                longitude
            };


            // Remove previous marker
            if (globeMarker) {

                globeMarker.remove();
            }


            globeMarker =
                new maplibregl.Marker({
                    color: "#43cbea"
                })
                .setLngLat([
                    longitude,
                    latitude
                ])
                .addTo(
                    geoTrustGlobe
                );


            // ---------------------------------
            // UPDATE COORDINATE READOUT
            // ---------------------------------

            const latitudeElement =
                document.getElementById(
                    "globeLatitude"
                );

            const longitudeElement =
                document.getElementById(
                    "globeLongitude"
                );

            const locationElement =
                document.getElementById(
                    "globeLocationName"
                );


            if (latitudeElement) {

                latitudeElement.textContent =
                    latitude.toFixed(6);
            }


            if (longitudeElement) {

                longitudeElement.textContent =
                    longitude.toFixed(6);
            }


            if (locationElement) {

                locationElement.textContent =
                    "Selected globe location";
            }


            // ---------------------------------
            // ENABLE USE LOCATION BUTTON
            // ---------------------------------

            const useButton =
                document.getElementById(
                    "useGlobeLocationButton"
                );

            if (useButton) {

                useButton.disabled =
                    false;
            }
        }
    );

    const globeSearchButton =
    document.getElementById(
        "globeSearchButton"
    );

    const globeSearchInput =
        document.getElementById(
            "globeSearchInput"
        );


    if (globeSearchButton) {

        globeSearchButton.onclick =
            searchGlobeLocation;
    }


    if (globeSearchInput) {

        globeSearchInput.addEventListener(
            "keydown",
            event => {

                if (event.key === "Enter") {

                    event.preventDefault();

                    searchGlobeLocation();
                }
            }
        );
    }


    // -----------------------------------------
    // TRANSFER LOCATION TO AOI MAP
    // -----------------------------------------

    const useButton =
        document.getElementById(
            "useGlobeLocationButton"
        );


    if (useButton) {

        useButton.onclick =
            useSelectedGlobeLocation;
    }


   // -----------------------------------------
// INITIAL SIZE FIX
// -----------------------------------------

    setTimeout(
        () => {

            resizeGeoTrustGlobe();

        },
        300
    );


    setTimeout(
        () => {

            resizeGeoTrustGlobe();

        },
        800
    );
}

// =====================================================
// RESIZE GEOTRUST GLOBE
// =====================================================

function resizeGeoTrustGlobe() {

    if (!geoTrustGlobe) {
        return;
    }

    requestAnimationFrame(
        () => {

            geoTrustGlobe.resize();

        }
    );
}


// =====================================================
// USE GLOBE LOCATION ON PRECISE AOI MAP
// =====================================================

function useSelectedGlobeLocation() {

    if (
        !globeSelectedLocation ||
        !archiveMap
    ) {
        return;
    }


    const latitude =
        globeSelectedLocation.latitude;

    const longitude =
        globeSelectedLocation.longitude;


    // -----------------------------------------
    // MOVE EXISTING LEAFLET AOI MAP
    // -----------------------------------------

    archiveMap.setView(
        [
            latitude,
            longitude
        ],
        13
    );


    // -----------------------------------------
    // SCROLL USER TO PRECISE AOI MAP
    // -----------------------------------------

    const archiveMapElement =
        document.getElementById(
            "archiveMap"
        );


    archiveMapElement
        ?.scrollIntoView({
            behavior: "smooth",
            block: "center"
        });


    // -----------------------------------------
    // UPDATE STATUS
    // -----------------------------------------

    const status =
        document.getElementById(
            "satelliteSearchStatus"
        );


    if (status) {

        status.textContent =
            "Location transferred from globe. Draw a precise rectangular AOI.";
    }


   setTimeout(
    () => {

        archiveMap
            ?.invalidateSize();

        resizeGeoTrustGlobe();

    },
    400
);
}

// =====================================================
// LIVE SATELLITE ARCHIVE AOI MAP
// =====================================================

function initializeArchiveMap() {

    const mapElement =
        document.getElementById("archiveMap");

    if (
        !mapElement ||
        typeof L === "undefined"
    ) {
        return;
    }

    if (archiveMap) {
        return;
    }

    archiveMap =
        L.map(
            "archiveMap",
            {
                minZoom: 3,
                maxZoom: 18,
                zoomSnap: 1,
                zoomDelta: 1,
                wheelPxPerZoomLevel: 110
            }
        ).setView(
            [
                28.05,
                77.05
            ],
            10
        );

    addGeoTrustBasemap(
        archiveMap
    );


    // Disable normal drag while drawing the AOI.
    archiveMap
        .getContainer()
        .style.cursor = "crosshair";


    // -----------------------------------------
    // START DRAWING
    // -----------------------------------------

    archiveMap.on(
        "mousedown",
        event => {

            archiveAoiDragging = true;

            archiveAoiStart =
                event.latlng;

            archiveMap.dragging.disable();

            if (archiveAoiRectangle) {

                archiveMap.removeLayer(
                    archiveAoiRectangle
                );

                archiveAoiRectangle = null;
            }

            archiveAoiRectangle =
                L.rectangle(
                    [
                        archiveAoiStart,
                        archiveAoiStart
                    ],
                    {
                        color: "#43cbea",
                        weight: 2,
                        fillColor: "#43cbea",
                        fillOpacity: 0.15
                    }
                )
                .addTo(
                    archiveMap
                );
        }
    );


    // -----------------------------------------
    // UPDATE RECTANGLE WHILE DRAGGING
    // -----------------------------------------

    archiveMap.on(
        "mousemove",
        event => {

            if (
                !archiveAoiDragging ||
                !archiveAoiStart ||
                !archiveAoiRectangle
            ) {
                return;
            }

            archiveAoiRectangle.setBounds(
                L.latLngBounds(
                    archiveAoiStart,
                    event.latlng
                )
            );
        }
    );


    // -----------------------------------------
    // FINISH DRAWING
    // -----------------------------------------

    archiveMap.on(
        "mouseup",
        event => {

            if (
                !archiveAoiDragging ||
                !archiveAoiStart
            ) {
                return;
            }

            archiveAoiDragging =
                false;

            archiveMap.dragging.enable();

            const bounds =
                L.latLngBounds(
                    archiveAoiStart,
                    event.latlng
                );

            archiveAoiRectangle
                ?.setBounds(
                    bounds
                );

            updateArchiveAoiValues(
                bounds
            );

            archiveAoiStart =
                null;
        }
    );


    // -----------------------------------------
    // CLEAR AOI BUTTON
    // -----------------------------------------

    const clearButton =
        document.getElementById(
            "clearArchiveAoi"
        );

    if (clearButton) {

        clearButton.onclick =
            clearArchiveAoi;
    }

    const searchButton =
    document.getElementById(
        "searchSatelliteButton"
    );

    if (searchButton) {

    searchButton.onclick =
        searchSatelliteArchive;
    }
    const autoSelectButton =
    document.getElementById(
        "autoSelectTimelineButton"
    );

    if (autoSelectButton) {

    autoSelectButton.onclick =
        autoSelectArchiveTimeline;
    }

    const acceptButton =
    document.getElementById(
        "acceptAutoSelection"
    );

    if (acceptButton) {

        acceptButton.onclick =
            acceptAutoSelectedSequence;
    }

    const modifyButton =
    document.getElementById(
        "modifyAutoSelection"
    );

    if (modifyButton) {
    modifyButton.onclick =
        startModifyAutoSelection;
    }


    setTimeout(
        () => {

            archiveMap
                ?.invalidateSize();

        },
        200
    );
}


// =====================================================
// UPDATE AOI COORDINATES
// =====================================================

function updateArchiveAoiValues(bounds) {

    if (!bounds) {
        return;
    }

    const west =
        bounds.getWest();

    const south =
        bounds.getSouth();

    const east =
        bounds.getEast();

    const north =
        bounds.getNorth();


    setText(
        "archiveWest",
        west.toFixed(6)
    );

    setText(
        "archiveSouth",
        south.toFixed(6)
    );

    setText(
        "archiveEast",
        east.toFixed(6)
    );

    setText(
        "archiveNorth",
        north.toFixed(6)
    );


    const status =
        document.getElementById(
            "satelliteSearchStatus"
        );

    if (status) {

        status.textContent =
            "AOI selected. Ready to search Sentinel-2 imagery.";
    }
}


// =====================================================
// CLEAR ARCHIVE AOI
// =====================================================

function clearArchiveAoi() {

    if (
        archiveMap &&
        archiveAoiRectangle
    ) {

        archiveMap.removeLayer(
            archiveAoiRectangle
        );
    }

    archiveAoiRectangle =
        null;

    archiveAoiStart =
        null;

    archiveAoiDragging =
        false;


    setText(
        "archiveWest",
        "--"
    );

    setText(
        "archiveSouth",
        "--"
    );

    setText(
        "archiveEast",
        "--"
    );

    setText(
        "archiveNorth",
        "--"
    );


    const status =
        document.getElementById(
            "satelliteSearchStatus"
        );

    if (status) {

        status.textContent =
            "Select an AOI to begin.";
    }
}

// =====================================================
// SEMANTIC RETRIEVAL
// =====================================================

async function applySemanticRanking(scenes) {

    const queryInput =
        document.getElementById("semanticQuery");

    const query =
        queryInput?.value.trim() || "";


    // No semantic query = normal archive results
    if (!query) {

        latestSemanticScenes = [];

        renderSatelliteTimeline(scenes);

        return;
    }


    try {

        console.log(
            "Running semantic retrieval:",
            query
        );


        const response = await fetch(
            `${API_URL}/satellite/semantic-search`,
            {
                method: "POST",

                headers: {
                    "Content-Type": "application/json"
                },

                body: JSON.stringify({
                    query: query,
                    scenes: scenes,
                    top_k: 12
                })
            }
        );


        const data =
            await response.json();


        if (!response.ok) {

            throw new Error(
                data.detail ||
                "Semantic retrieval failed."
            );
        }


        latestSemanticScenes =
            data.results || [];


        console.log(
            "Semantic results:",
            latestSemanticScenes
        );


        // Display ranked scenes
        renderSatelliteTimeline(
            latestSemanticScenes
        );

    }
    catch (error) {

        console.error(
            "Semantic retrieval error:",
            error
        );


        // Important:
        // archive search still works even if CLIP fails
        latestSemanticScenes = [];

        renderSatelliteTimeline(
            scenes
        );


        alert(
            "Semantic ranking could not be completed. " +
            "Showing normal satellite results instead."
        );
    }
}

// =====================================================
// SEARCH LIVE SENTINEL-2 ARCHIVE
// =====================================================

async function searchSatelliteArchive() {

    const searchButton =
        document.getElementById(
            "searchSatelliteButton"
        );

    const status =
        document.getElementById(
            "satelliteSearchStatus"
        );

    const resultsSection =
        document.getElementById(
            "satelliteResults"
        );

    const resultCount =
        document.getElementById(
            "satelliteResultCount"
        );

    const timeline =
        document.getElementById(
            "satelliteTimeline"
        );


    try {

        // -----------------------------------------
        // VALIDATE AOI
        // -----------------------------------------

        if (!archiveAoiRectangle) {

            throw new Error(
                "Please draw an Area of Interest on the map first."
            );
        }

        const bounds =
            archiveAoiRectangle.getBounds();

        const west =
            bounds.getWest();

        const south =
            bounds.getSouth();

        const east =
            bounds.getEast();

        const north =
            bounds.getNorth();

                // -----------------------------------------
        // AOI SIZE GUARD
        // -----------------------------------------

        const southWest =
            L.latLng(
                south,
                west
            );

        const southEast =
            L.latLng(
                south,
                east
            );

        const northWest =
            L.latLng(
                north,
                west
            );


        const widthKm =
            southWest.distanceTo(
                southEast
            ) / 1000;

        const heightKm =
            southWest.distanceTo(
                northWest
            ) / 1000;


        // Keep prototype AOIs reasonably small.
        // This avoids very large multi-tile searches.
        if (
            widthKm > 30 ||
            heightKm > 30
        ) {

            throw new Error(
                `AOI is too large (${widthKm.toFixed(1)} × ${heightKm.toFixed(1)} km). Please select an area smaller than 30 × 30 km.`
            );
        }

        // -----------------------------------------
        // READ SEARCH PARAMETERS
        // -----------------------------------------

        const startDate =
            document.getElementById(
                "archiveStartDate"
            )?.value;

        const endDate =
            document.getElementById(
                "archiveEndDate"
            )?.value;

        const maxCloud =
            Number(
                document.getElementById(
                    "archiveCloud"
                )?.value
            );


        if (
            !startDate ||
            !endDate
        ) {

            throw new Error(
                "Please select both start and end dates."
            );
        }


        if (
            startDate > endDate
        ) {

            throw new Error(
                "Start date must be earlier than end date."
            );
        }


        if (
            !Number.isFinite(maxCloud) ||
            maxCloud < 0 ||
            maxCloud > 100
        ) {

            throw new Error(
                "Cloud cover must be between 0 and 100."
            );
        }


        // -----------------------------------------
        // SEARCHING STATE
        // -----------------------------------------

        if (searchButton) {

            searchButton.disabled =
                true;

            searchButton.textContent =
                "SEARCHING SATELLITE ARCHIVE...";
        }

        if (status) {

            status.textContent =
                "Searching live Sentinel-2 observations...";
        }

        if (timeline) {

            timeline.innerHTML =
                "";
        }


        // -----------------------------------------
        // CALL FASTAPI
        // -----------------------------------------

        const response =
            await fetch(
                `${API_URL}/satellite/search`,
                {
                    method: "POST",

                    headers: {
                        "Content-Type":
                            "application/json"
                    },

                    body:
                        JSON.stringify({
                            west: west,
                            south: south,
                            east: east,
                            north: north,

                            start_date:
                                startDate,

                            end_date:
                                endDate,

                            max_cloud:
                                maxCloud,

                            max_items:
                                1000
                        })
                }
            );


        let data;

        try {

            data =
                await response.json();

        }
        catch {

            throw new Error(
                `Backend returned HTTP ${response.status}.`
            );
        }


        if (!response.ok) {

            throw new Error(
                formatBackendError(
                    data.detail
                ) ||
                "Satellite search failed."
            );
        }


        // -----------------------------------------
        // SHOW RESULTS
        // -----------------------------------------

        const images =
            Array.isArray(data.images)
                ? data.images
                : [];
        
        latestSatelliteScenes = images;
        selectedArchiveScenes = [];

        if (resultCount) {

            resultCount.textContent =
                `${images.length} scenes`;
        }

        if (resultsSection) {

            resultsSection.classList.add(
                "visible"
            );
        }


        await applySemanticRanking(
            images
        );


        if (status) {

            if (images.length) {

                status.textContent =
                    `${images.length} Sentinel-2 observations found.`;

            }
            else {

                status.textContent =
                    "No suitable Sentinel-2 observations found for this AOI and date range.";
            }
        }

    }
    catch (error) {

        console.error(
            "Satellite archive search error:",
            error
        );

        if (status) {

            status.textContent =
                `❌ ${error.message}`;
        }
    }
    finally {

        if (searchButton) {

            searchButton.disabled =
                false;

            searchButton.textContent =
                "SEARCH LIVE SATELLITE IMAGERY";
        }
    }
}


// =====================================================
// RENDER LIVE SATELLITE TIMELINE
// =====================================================

function renderSatelliteTimeline(images) {

    const timeline =
        document.getElementById(
            "satelliteTimeline"
        );

    if (!timeline) {
        return;
    }

    timeline.innerHTML =
        "";

    if (
        !Array.isArray(images) ||
        !images.length
    ) {

        timeline.innerHTML = `
            <p class="satellite-empty-results">
                No satellite observations found.
            </p>
        `;

        return;
    }


   images.forEach(
    scene => {

        const card =
            document.createElement(
                "div"
            );

        card.className =
            "satellite-scene-card";

        card.onclick = () => {

            replaceModifyTargetWithScene(
                scene
            );
        };


        const thumbnail =
            scene.thumbnail
                ? escapeHtml(
                    scene.thumbnail
                )
                : "";


        const semanticScore =
            Number(scene.semantic_score);


        const semanticBadge =
            Number.isFinite(semanticScore)
                ? `
                    <div class="semantic-score-badge">
                        Semantic Relevance
                        <strong>
                            ${semanticScore.toFixed(4)}
                        </strong>
                    </div>
                `
                : "";


        card.innerHTML = `

            <div class="satellite-scene-image">

                ${
                    thumbnail
                        ? `
                            <img
                                src="${thumbnail}"
                                alt="Sentinel-2 observation ${escapeHtml(scene.date || "")}"
                                loading="lazy"
                            >
                        `
                        : `
                            <div class="satellite-scene-placeholder">
                                Preview unavailable
                            </div>
                        `
                }

            </div>


            <div class="satellite-scene-content">

                <strong>
                    ${escapeHtml(
                        scene.date ||
                        "Unknown date"
                    )}
                </strong>

                <span>
                    Cloud:
                    ${escapeHtml(
                        String(
                            scene.cloud_cover ?? "--"
                        )
                    )}%
                </span>

                ${semanticBadge}

                <span>
                    Tile:
                    ${escapeHtml(
                        scene.tile ||
                        "--"
                    )}
                </span>

                <small>
                    ${escapeHtml(
                        scene.id ||
                        ""
                    )}
                </small>

            </div>
        `;


        timeline.appendChild(
            card
        );
    }
);
}

// =====================================================
// SEASONAL COMPARABILITY HELPERS
// =====================================================

function getDayOfYear(dateValue) {

    const date =
        new Date(dateValue);

    if (
        Number.isNaN(
            date.getTime()
        )
    ) {
        return null;
    }


    const startOfYear =
        Date.UTC(
            date.getUTCFullYear(),
            0,
            0
        );


    const currentDate =
        Date.UTC(
            date.getUTCFullYear(),
            date.getUTCMonth(),
            date.getUTCDate()
        );


    const millisecondsPerDay =
        1000 * 60 * 60 * 24;


    return Math.floor(
        (
            currentDate -
            startOfYear
        )
        /
        millisecondsPerDay
    );
}


// =====================================================
// SEASONAL SIMILARITY
//
// 1.0 = approximately same time of year
// 0.0 = approximately opposite season
// =====================================================

function getSeasonSimilarity(
    referenceDate,
    candidateDate
) {

    const referenceDay =
        getDayOfYear(
            referenceDate
        );

    const candidateDay =
        getDayOfYear(
            candidateDate
        );


    if (
        referenceDay === null ||
        candidateDay === null
    ) {

        return {
            score: 0,
            gapDays: null
        };
    }


    const directDifference =
        Math.abs(
            referenceDay -
            candidateDay
        );


    // Treat the calendar as circular:
    // Dec 31 and Jan 1 are seasonally very close.
    const seasonalGap =
        Math.min(
            directDifference,
            365.25 -
            directDifference
        );


    const similarity =
        Math.max(
            0,
            Math.min(
                1,
                1 -
                seasonalGap /
                182.625
            )
        );


    return {

        score:
            Number(
                similarity.toFixed(4)
            ),

        gapDays:
            Math.round(
                seasonalGap
            )
    };
}

// =====================================================
// AUTOMATIC T1-T4 TEMPORAL + SEMANTIC SELECTION
// =====================================================

function autoSelectArchiveTimeline() {

    try {

        if (
            !Array.isArray(latestSatelliteScenes) ||
            latestSatelliteScenes.length < 4
        ) {

            throw new Error(
                "At least 4 satellite observations are required."
            );
        }


        // -----------------------------------------
        // CHECK IF SEMANTIC SEARCH IS ACTIVE
        // -----------------------------------------

        const semanticQuery =
            document
                .getElementById(
                    "semanticQuery"
                )
                ?.value
                .trim() || "";


        const semanticEnabled =
            semanticQuery.length > 0 &&
            Array.isArray(latestSemanticScenes) &&
            latestSemanticScenes.length > 0;


        // -----------------------------------------
        // BUILD SEMANTIC SCORE LOOKUP
        // -----------------------------------------

        const semanticScoreMap =
            new Map();


        if (semanticEnabled) {

            latestSemanticScenes.forEach(
                scene => {

                    const score =
                        Number(
                            scene.semantic_score
                        );


                    if (
                        scene.id &&
                        Number.isFinite(score)
                    ) {

                        semanticScoreMap.set(
                            scene.id,
                            score
                        );
                    }
                }
            );
        }


        // -----------------------------------------
        // MERGE SEMANTIC SCORES INTO FULL ARCHIVE
        // -----------------------------------------

        const sortedScenes =
            [...latestSatelliteScenes]

                .filter(
                    scene =>
                        scene.date
                )

                .map(
                    scene => {

                        const semanticScore =
                            semanticScoreMap.get(
                                scene.id
                            );

                        return {

                            ...scene,

                            semantic_score:
                                Number.isFinite(
                                    semanticScore
                                )
                                    ? semanticScore
                                    : null
                        };
                    }
                )

                .sort(
                    (a, b) =>
                        new Date(a.date) -
                        new Date(b.date)
                );


        // -----------------------------------------
        // PREFER CLEAR OBSERVATIONS
        // -----------------------------------------

        let clearScenes =
            sortedScenes.filter(
                scene =>
                    Number(
                        scene.cloud_cover ?? 100
                    ) <= 10
            );


        // If too few <=10% cloud scenes exist,
        // use all scenes already accepted by search.
        if (
            clearScenes.length < 4
        ) {

            clearScenes =
                sortedScenes;
        }


        if (
            clearScenes.length < 4
        ) {

            throw new Error(
                "Not enough usable observations for T1–T4 selection."
            );
        }


        // =================================================
        // NORMAL MODE
        //
        // If the user did not enter a semantic query,
        // preserve the existing temporal selector.
        // =================================================

        if (!semanticEnabled) {

            const lastIndex =
                clearScenes.length - 1;


            const indexes = [

                0,

                Math.round(
                    lastIndex / 3
                ),

                Math.round(
                    (lastIndex * 2) / 3
                ),

                lastIndex
            ];


            const reasons = [

                "Earliest clear baseline",

                "Clear observation near first third of timeline",

                "Clear observation near final third of timeline",

                "Latest clear persistence observation"
            ];


            selectedArchiveScenes =
                indexes.map(
                    (index, position) => ({

                        ...clearScenes[index],

                        temporal_label:
                            `T${position + 1}`,

                        selection_reason:
                            reasons[position]
                    })
                );
        }


        // =================================================
        // SEMANTIC-AWARE MODE
        // =================================================

        else {

            // -----------------------------------------
            // NORMALIZE CLIP SCORES
            //
            // Raw CLIP cosine similarity is NOT
            // probability or confidence.
            // -----------------------------------------

            const availableSemanticScores =
                [...semanticScoreMap.values()]
                    .filter(
                        score =>
                            Number.isFinite(score)
                    );


            const minSemantic =
                availableSemanticScores.length
                    ? Math.min(
                        ...availableSemanticScores
                    )
                    : 0;


            const maxSemantic =
                availableSemanticScores.length
                    ? Math.max(
                        ...availableSemanticScores
                    )
                    : 0;


            function normalizedSemanticScore(
                scene
            ) {

                const score =
                    Number(
                        scene.semantic_score
                    );


                if (
                    !Number.isFinite(score)
                ) {
                    return 0;
                }


                if (
                    maxSemantic === minSemantic
                ) {
                    return 1;
                }


                return (
                    score -
                    minSemantic
                ) /
                (
                    maxSemantic -
                    minSemantic
                );
            }


            // -----------------------------------------
            // DIVIDE TIMELINE INTO FOUR PERIODS
            //
            // This guarantees chronological spacing.
            // -----------------------------------------

            const sceneCount =
                clearScenes.length;


            const selected =
                [];

            // -----------------------------------------
            // AVAILABLE YEARS
            // -----------------------------------------

            const availableYears =
                [
                    ...new Set(
                        clearScenes.map(
                            scene =>
                                new Date(
                                    scene.date
                                ).getFullYear()
                        )
                    )
                ].sort(
                    (a, b) =>
                        a - b
                );

            // -----------------------------------------
            // ASSIGN TARGET YEAR TO T1-T4
            // -----------------------------------------

            let targetYears;


            if (availableYears.length >= 4) {

                const lastYearIndex =
                    availableYears.length - 1;

                targetYears = [
                    availableYears[0],

                    availableYears[
                        Math.round(
                            lastYearIndex / 3
                        )
                    ],

                    availableYears[
                        Math.round(
                            lastYearIndex * 2 / 3
                        )
                    ],

                    availableYears[
                        lastYearIndex
                    ]
                ];

            }
            else if (availableYears.length === 3) {

                targetYears = [
                    availableYears[0],
                    availableYears[1],
                    availableYears[2],
                    availableYears[2]
                ];

            }
            else if (availableYears.length === 2) {

                targetYears = [
                    availableYears[0],
                    availableYears[0],
                    availableYears[1],
                    availableYears[1]
                ];

            }
            else {

                targetYears = [
                    availableYears[0],
                    availableYears[0],
                    availableYears[0],
                    availableYears[0]
                ];
            }


            console.log(
                "Target T1-T4 years:",
                targetYears
            );


            console.log(
                "Available observation years:",
                availableYears
            );

            let reservedT4Scene = null;

            for (
                let position = 0;
                position < 4;
                position++
            ) {

                const startIndex =
                    Math.floor(
                        position *
                        sceneCount /
                        4
                    );


                let endIndex =
                    Math.floor(
                        (position + 1) *
                        sceneCount /
                        4
                    );


                if (position === 3) {

                    endIndex =
                        sceneCount;
                }


                // -----------------------------------------
                // YEAR-AWARE CANDIDATE POOL
                // -----------------------------------------

                const targetYear =
                    targetYears[position];


                let segment =
                    clearScenes.filter(
                        scene => {

                            const sceneDate =
                                new Date(
                                    scene.date
                                );

                            return (
                                sceneDate.getFullYear() ===
                                targetYear
                            );
                        }
                    );


                // -----------------------------------------
                // KEEP CHRONOLOGICAL ORDER
                // -----------------------------------------

                if (
                    position > 0 &&
                    selected.length > 0
                ) {

                    const previousDate =
                        new Date(
                            selected[
                                selected.length - 1
                            ].date
                        );


                    segment =
                        segment.filter(
                            scene =>
                                new Date(scene.date) >
                                previousDate
                        );
                }


                // -----------------------------------------
                // T4 MUST BE AFTER T3
                //
                // Prefer same target year, but if no later
                // scene exists, allow any later clear scene.
                // -----------------------------------------

                if (
                    position === 3 &&
                    segment.length === 0 &&
                    selected.length === 3
                ) {

                    const t3Date =
                        new Date(
                            selected[2].date
                        );


                    segment =
                        clearScenes.filter(
                            scene =>
                                new Date(scene.date) >
                                t3Date
                        );
                }


                // -----------------------------------------
                // SAFE FALLBACK
                // -----------------------------------------

                if (!segment.length) {

                    const previousDate =
                        position > 0
                            ? new Date(
                                selected[
                                    selected.length - 1
                                ].date
                            )
                            : null;


                    segment =
                        clearScenes.filter(
                            scene =>
                                !previousDate ||
                                new Date(scene.date) >
                                previousDate
                        );
                }


                // For T4, consider every observation after T3.
                // This gives seasonal similarity more freedom instead
                // of forcing T4 into only the final quarter.
                if (
                    position === 3 &&
                    selected.length === 3
                ) {

                    const t3Date =
                        new Date(
                            selected[2].date
                        );

                    const expandedT4Candidates =
                        clearScenes.filter(
                            scene => {

                                const sceneDate =
                                    new Date(
                                        scene.date
                                    );

                                // T4 must remain after T3.
                                return (
                                    sceneDate >
                                    t3Date
                                );
                            }
                        );


                    if (
                        expandedT4Candidates.length
                    ) {

                        segment =
                            expandedT4Candidates;
                    }
                }


                if (!segment.length) {

                    throw new Error(
                        `Unable to build T${position + 1} temporal segment.`
                    );
                }


                // -------------------------------------
                // TEMPORAL TARGET
                //
                // T1 prefers beginning.
                // T2/T3 prefer middle of their period.
                // T4 prefers latest observation.
                // -------------------------------------

                const targetLocalIndex =
                    (
                        segment.length - 1
                    ) / 2;

                // =================================================
                // T3 + T4 PERSISTENCE PAIR SELECTION
                // =================================================

                // If T4 was already reserved while selecting T3,
                // use it directly.
                if (
                    position === 3 &&
                    reservedT4Scene
                ) {

                    selected.push(
                        reservedT4Scene
                    );

                    continue;
                }


                // When T3 and T4 belong to the same target year,
                // choose them together instead of independently.
                if (
                    position === 2 &&
                    selected.length === 2 &&
                    targetYears[2] === targetYears[3]
                ) {

                    const previousDate =
                        new Date(
                            selected[1].date
                        );


                    let pairPool =
                        sortedScenes.filter(
                            scene => {

                                const date =
                                    new Date(
                                        scene.date
                                    );

                                return (
                                    date.getFullYear() ===
                                        targetYears[2] &&
                                    date > previousDate
                                );
                            }
                        );


                    // -----------------------------------------
                    // PREFER CLIP-RANKED OBSERVATIONS
                    // -----------------------------------------

                    if (semanticEnabled) {

                        const semanticPairPool =
                            pairPool.filter(
                                scene =>
                                    semanticScoreMap.has(
                                        scene.id
                                    )
                            );


                        // Only restrict to semantic results if
                        // at least two ranked scenes can form a pair.
                        if (
                            semanticPairPool.length >= 2
                        ) {

                            pairPool =
                                semanticPairPool;
                        }
                    }


                    let bestPair =
                        null;

                    let bestPairScore =
                        -Infinity;


                    // -----------------------------------------
                    // CLOUD QUALITY HELPER
                    // -----------------------------------------

                    function getCloudQuality(
                        scene
                    ) {

                        const cloud =
                            Math.max(
                                0,
                                Number(
                                    scene.cloud_cover ??
                                    100
                                )
                            );


                        return (
                            1 -
                            Math.min(
                                cloud,
                                20
                            ) / 20
                        );
                    }


                    // -----------------------------------------
                    // TEST POSSIBLE T3-T4 PAIRS
                    // -----------------------------------------

                    for (
                        let i = 0;
                        i < pairPool.length - 1;
                        i++
                    ) {

                        for (
                            let j = i + 1;
                            j < pairPool.length;
                            j++
                        ) {

                            const t3Candidate =
                                pairPool[i];

                            const t4Candidate =
                                pairPool[j];


                            const t3Date =
                                new Date(
                                    t3Candidate.date
                                );

                            const t4Date =
                                new Date(
                                    t4Candidate.date
                                );


                            const gapDays =
                                (
                                    t4Date -
                                    t3Date
                                )
                                /
                                (
                                    1000 *
                                    60 *
                                    60 *
                                    24
                                );


                            // ---------------------------------
                            // REQUIRE MEANINGFUL PERSISTENCE GAP
                            //
                            // Avoid observations that are nearly
                            // identical in time, while also avoiding
                            // extremely different seasons.
                            // ---------------------------------

                            if (
                                gapDays < 21 ||
                                gapDays > 180
                            ) {
                                continue;
                            }


                            // ---------------------------------
                            // SEMANTIC COMPONENT
                            // ---------------------------------

                            const semanticAverage =
                                (
                                    normalizedSemanticScore(
                                        t3Candidate
                                    )
                                    +
                                    normalizedSemanticScore(
                                        t4Candidate
                                    )
                                )
                                / 2;


                            // ---------------------------------
                            // CLOUD COMPONENT
                            // ---------------------------------

                            const cloudAverage =
                                (
                                    getCloudQuality(
                                        t3Candidate
                                    )
                                    +
                                    getCloudQuality(
                                        t4Candidate
                                    )
                                )
                                / 2;


                            // ---------------------------------
                            // SEASON COMPONENT
                            //
                            // Compare both observations to T1.
                            // ---------------------------------

                            const t3Season =
                                getSeasonSimilarity(
                                    selected[0].date,
                                    t3Candidate.date
                                );


                            const t4Season =
                                getSeasonSimilarity(
                                    selected[0].date,
                                    t4Candidate.date
                                );
                            
                            // -----------------------------------------
                            // SEASONAL COMPATIBILITY GUARD
                            //
                            // Avoid comparing observations from very
                            // different parts of the annual vegetation
                            // cycle when better candidates exist.
                            // -----------------------------------------

                            if (
                                t3Season.gapDays > 75 ||
                                t4Season.gapDays > 75
                            ) {

                                continue;
                            }


                            const seasonalAverage =
                                (
                                    t3Season.score +
                                    t4Season.score
                                )
                                / 2;


                            // ---------------------------------
                            // PERSISTENCE SPACING COMPONENT
                            //
                            // ~90 days is preferred.
                            // ---------------------------------

                            const spacingComponent =
                                1 -
                                Math.min(
                                    Math.abs(
                                        gapDays -
                                        90
                                    )
                                    /
                                    90,

                                    1
                                );


                            // ---------------------------------
                            // PAIR RECOMMENDATION SCORE
                            //
                            // Semantic: 40%
                            // Cloud:    25%
                            // Season:   20%
                            // Spacing:  15%
                            // ---------------------------------

                            const pairScore =

                                semanticAverage *
                                0.40

                                +

                                cloudAverage *
                                0.25

                                +

                                seasonalAverage *
                                0.20

                                +

                                spacingComponent *
                                0.15;


                            if (
                                pairScore >
                                bestPairScore
                            ) {

                                bestPairScore =
                                    pairScore;


                                bestPair = {

                                    t3: {

                                        ...t3Candidate,

                                        recommendation_score:
                                            Number(
                                                pairScore
                                                    .toFixed(4)
                                            ),

                                        seasonal_similarity:
                                            t3Season.score,

                                        season_gap_days:
                                            t3Season.gapDays
                                    },


                                    t4: {

                                        ...t4Candidate,

                                        recommendation_score:
                                            Number(
                                                pairScore
                                                    .toFixed(4)
                                            ),

                                        seasonal_similarity:
                                            t4Season.score,

                                        season_gap_days:
                                            t4Season.gapDays
                                    },


                                    persistence_gap_days:
                                        Math.round(
                                            gapDays
                                        )
                                };
                            }
                        }
                    }


                    // -----------------------------------------
                    // USE BEST PAIR
                    // -----------------------------------------

                    if (bestPair) {

                        selected.push(
                            bestPair.t3
                        );


                        reservedT4Scene =
                            bestPair.t4;


                        console.log(
                            "Reserved T3-T4 persistence pair:",
                            bestPair.t3.date,
                            "→",
                            bestPair.t4.date,
                            `(${bestPair.persistence_gap_days} days)`
                        );


                        continue;
                    }
                }

                let bestScene =
                    null;

                let bestCombinedScore =
                    -Infinity;


                segment.forEach(
    (scene, localIndex) => {

        // -----------------------------
        // SEMANTIC RELEVANCE
        // -----------------------------

        const semanticComponent =
            normalizedSemanticScore(
                scene
            );


        // -----------------------------
        // CLOUD QUALITY
        //
        // 0% cloud  -> 1.0
        // 10% cloud -> 0.5
        // >=20%     -> 0.0
        // -----------------------------

        const cloud =
            Math.max(
                0,
                Number(
                    scene.cloud_cover ??
                    100
                )
            );


        const cloudComponent =
            1 -
            Math.min(
                cloud,
                20
            ) / 20;


        // -----------------------------
        // TEMPORAL POSITION
        // -----------------------------

        const maxDistance =
            Math.max(
                1,
                segment.length - 1
            );


        const temporalComponent =
            1 -
            (
                Math.abs(
                    localIndex -
                    targetLocalIndex
                )
                /
                maxDistance
            );


        // -----------------------------
        // SEASONAL COMPARABILITY
        //
        // T1 becomes the seasonal reference.
        // T2-T4 prefer observations from a
        // similar time of year.
        // -----------------------------

        let seasonInfo = {
            score: 1,
            gapDays: 0
        };


        if (
            position > 0 &&
            selected.length > 0
        ) {

            seasonInfo =
                getSeasonSimilarity(
                    selected[0].date,
                    scene.date
                );
        }


        const seasonalComponent =
            seasonInfo.score;


        // -----------------------------
        // COMBINED RECOMMENDATION SCORE
        //
        // Semantic relevance: 40%
        // Cloud quality:      25%
        // Seasonal match:     20%
        // Temporal placement: 15%
        //
        // Prototype ranking heuristic.
        // -----------------------------

        const combinedScore =

            (
                semanticComponent *
                0.40
            )

            +

            (
                cloudComponent *
                0.25
            )

            +

            (
                seasonalComponent *
                0.20
            )

            +

            (
                temporalComponent *
                0.15
            );


        if (
            combinedScore >
            bestCombinedScore
        ) {

            bestCombinedScore =
                combinedScore;


            bestScene =
                {

                    ...scene,

                    recommendation_score:
                        Number(
                            combinedScore
                                .toFixed(4)
                        ),

                    seasonal_similarity:
                        seasonalComponent,

                    season_gap_days:
                        seasonInfo.gapDays
                };
        }
    }
);


                if (!bestScene) {

                    throw new Error(
                        `No usable observation found for T${position + 1}.`
                    );
                }


                selected.push(
                    bestScene
                );
            }


            // -----------------------------------------
            // LABEL T1-T4
            // -----------------------------------------

            selectedArchiveScenes =
                selected.map(
                    (scene, position) => {

                        const scoreText =
                            Number.isFinite(
                                Number(
                                    scene.semantic_score
                                )
                            )
                                ? Number(
                                    scene.semantic_score
                                ).toFixed(4)
                                : "not ranked";


                        const reasons = [

                            `Early-period baseline • semantic relevance ${scoreText} • low-cloud preference`,

                            `First-middle observation • semantic relevance ${scoreText} • temporal spacing considered`,

                            `Second-middle observation • semantic relevance ${scoreText} • temporal spacing considered`,

                            `Late-period persistence observation • semantic relevance ${scoreText} • low-cloud preference`
                        ];


                        return {

                            ...scene,

                            temporal_label:
                                `T${position + 1}`,

                            selection_reason:
                                reasons[position]
                        };
                    }
                );
        }


        // -----------------------------------------
        // DISPLAY T1-T4
        // -----------------------------------------

        renderAutoSelectedScenes(
            selectedArchiveScenes
        );


        // -----------------------------------------
        // ENABLE HUMAN REVIEW
        // -----------------------------------------

        const acceptButton =
            document.getElementById(
                "acceptAutoSelection"
            );


        const modifyButton =
            document.getElementById(
                "modifyAutoSelection"
            );


        if (acceptButton) {

            acceptButton.disabled =
                false;
        }


        if (modifyButton) {

            modifyButton.disabled =
                false;
        }


        const status =
            document.getElementById(
                "satelliteSearchStatus"
            );


        if (status) {

            if (semanticEnabled) {

                status.textContent =
                    `GeoTrust recommended T1–T4 using semantic relevance, cloud quality and temporal spacing for "${semanticQuery}". Review before accepting.`;

            }
            else {

                status.textContent =
                    "GeoTrust recommended a quality-aware T1–T4 temporal sequence. Review before accepting.";
            }
        }

    }
    catch (error) {

        console.error(
            "Automatic timeline selection error:",
            error
        );


        const status =
            document.getElementById(
                "satelliteSearchStatus"
            );


        if (status) {

            status.textContent =
                `❌ ${error.message}`;
        }
    }
}


// =====================================================
// RENDER AUTO-SELECTED T1-T4 CARDS
// =====================================================

function renderAutoSelectedScenes(
    scenes
    ) 
    {

    const container =
        document.getElementById(
            "autoSelectedScenes"
        );

    if (!container) {
        return;
    }


    container.innerHTML =
        "";


    scenes.forEach(
        (scene,index) => {

            const card =
                document.createElement(
                    "div"
                );

            card.className =
                "auto-selected-card";
            
            if (archiveModifyMode) {

                card.classList.add(
                    "modify-ready"
                );
            }


            card.onclick = () => {

                selectModifyTarget(
                    index
                );
            };

            const thumbnail =
                scene.thumbnail
                    ? escapeHtml(
                        scene.thumbnail
                    )
                    : "";


            card.innerHTML = `

                <div class="auto-selected-image">

                    ${
                        thumbnail
                            ? `
                                <img
                                    src="${thumbnail}"
                                    alt="${escapeHtml(scene.temporal_label)} Sentinel-2 observation"
                                    loading="lazy"
                                >
                            `
                            : `
                                <div class="satellite-scene-placeholder">
                                    Preview unavailable
                                </div>
                            `
                    }

                    <span class="auto-selected-label">
                        ${escapeHtml(scene.temporal_label)}
                    </span>

                </div>


                <div class="auto-selected-info">

                    <strong>
                        ${escapeHtml(scene.date || "--")}
                    </strong>

                    <span>
                        Cloud:
                        ${escapeHtml(
                            String(
                                scene.cloud_cover ?? "--"
                            )
                        )}%
                    </span>


                    ${
                        Number.isFinite(
                            Number(scene.semantic_score)
                        )
                            ? `
                                <span>
                                    Semantic relevance:
                                    ${Number(
                                        scene.semantic_score
                                    ).toFixed(4)}
                                </span>
                            `
                            : ""
                    }


                    ${
                        scene.temporal_label === "T1"
                            ? `
                                <span>
                                    Season:
                                    Reference observation
                                </span>
                            `
                            : Number.isFinite(
                                Number(scene.season_gap_days)
                            )
                                ? `
                                    <span>
                                        Season gap:
                                        ${Math.round(
                                            Number(
                                                scene.season_gap_days
                                            )
                                        )} days
                                    </span>
                                `
                                : ""
                    }


                    <span>
                        Tile:
                        ${escapeHtml(
                            scene.tile || "--"
                        )}
                    </span>

                    <span class="auto-selection-reason">
                        ${escapeHtml(
                            scene.selection_reason
                        )}
                    </span>

                </div>
            `;


            container.appendChild(
                card
            );
        }
    );
}

// =====================================================
// ACCEPT AUTO-SELECTED T1-T4 SEQUENCE
// =====================================================

async function acceptAutoSelectedSequence() {

    const status =
        document.getElementById(
            "satelliteSearchStatus"
        );

    const acceptButton =
        document.getElementById(
            "acceptAutoSelection"
        );


    if (
        !Array.isArray(selectedArchiveScenes) ||
        selectedArchiveScenes.length !== 4
    ) {

        if (status) {
            status.textContent =
                "❌ Please select exactly T1, T2, T3 and T4 first.";
        }

        return;
    }


    if (!archiveAoiRectangle) {

        if (status) {
            status.textContent =
                "❌ AOI information is missing.";
        }

        return;
    }


    try {

        const bounds =
            archiveAoiRectangle.getBounds();


        if (acceptButton) {

            acceptButton.disabled =
                true;

            acceptButton.textContent =
                "ACCEPTING...";
        }


        if (status) {

            status.textContent =
                "Sending accepted T1–T4 sequence to GeoTrust...";
        }


        const payload = {

            west:
                bounds.getWest(),

            south:
                bounds.getSouth(),

            east:
                bounds.getEast(),

            north:
                bounds.getNorth(),

            scenes:
                selectedArchiveScenes.map(
                    (scene, index) => ({
                        id:
                            scene.id,

                        date:
                            scene.date,

                        tile:
                            scene.tile ?? null,

                        cloud_cover:
                            scene.cloud_cover ?? null,

                        thumbnail:
                            scene.thumbnail ?? null,

                        temporal_label:
                            `T${index + 1}`
                    })
                )
        };


        const response =
            await fetch(
                `${API_URL}/satellite/sequence`,
                {
                    method: "POST",

                    headers: {
                        "Content-Type":
                            "application/json"
                    },

                    body:
                        JSON.stringify(payload)
                }
            );


        const data =
            await response.json();


        if (!response.ok) {

            throw new Error(
                formatBackendError(
                    data.detail
                ) ||
                "Sequence acceptance failed."
            );
        }

        currentAnalysisId = data.analysis_id;

        console.log(
            "LIVE SENTINEL ANALYSIS ID:",
            currentAnalysisId
        );

        // -----------------------------------------
    // SHOW LIVE SENTINEL ANALYSIS RESULTS
    // -----------------------------------------

    const liveResultPanel =
        document.getElementById(
            "liveSentinelResult"
        );

    const liveRefinedChange =
        document.getElementById(
            "liveRefinedChange"
        );

    const liveCandidateArea =
        document.getElementById(
            "liveCandidateArea"
        );

    const liveCandidateRegions =
        document.getElementById(
            "liveCandidateRegions"
        );

    const liveRawChange =
        document.getElementById(
            "liveRawChange"
        );
    const liveOverlay =
        document.getElementById(
            "liveSentinelOverlay"
        );


    let liveEmptyOverlayMessage =
        document.getElementById(
            "liveEmptyOverlayMessage"
        );


    if (
        !liveEmptyOverlayMessage &&
        liveOverlay?.parentElement
    ) {

        liveEmptyOverlayMessage =
            document.createElement(
                "div"
            );

        liveEmptyOverlayMessage.id =
            "liveEmptyOverlayMessage";

        liveEmptyOverlayMessage.className =
            "live-empty-overlay-message";

        liveOverlay.parentElement.appendChild(
            liveEmptyOverlayMessage
        );
    }


    const refinedChange =
        Number(
            data.results.refined_change_percent
        );


    const candidateRegions =
        Number(
            data.results.candidate_regions
        );


    const hasPersistentCandidates =
        Number.isFinite(refinedChange) &&
        Number.isFinite(candidateRegions) &&
        refinedChange > 0 &&
        candidateRegions > 0;


    if (
        liveOverlay &&
        hasPersistentCandidates &&
        data.results.overlay_url
    ) {

        liveOverlay.style.display =
            "block";

        liveOverlay.src =
            `${API_URL}${data.results.overlay_url}`;


        if (liveEmptyOverlayMessage) {

            liveEmptyOverlayMessage.style.display =
                "none";

            liveEmptyOverlayMessage.textContent =
                "";
        }

    }
    else {

        if (liveOverlay) {

            liveOverlay.style.display =
                "none";
        }


        if (liveEmptyOverlayMessage) {

            liveEmptyOverlayMessage.style.display =
                "flex";

            liveEmptyOverlayMessage.textContent =
                "No spatially coherent persistent candidate regions survived refinement.";
        }
    }


    if (data.results) {

    if (liveRefinedChange) {
        liveRefinedChange.textContent =
            `${data.results.refined_change_percent}%`;
    }

    if (liveCandidateArea) {
        liveCandidateArea.textContent =
            `${data.results.candidate_area_ha} ha`;
    }

    if (liveCandidateRegions) {
        liveCandidateRegions.textContent =
            data.results.candidate_regions;
    }

    if (liveRawChange) {
        liveRawChange.textContent =
            `${data.results.raw_change_percent}%`;
    }

    if (liveResultPanel) {
        liveResultPanel.style.display =
            "block";
    }

    const liveFirstAppearance =
    document.getElementById(
        "liveFirstAppearance"
    );

    const livePersistence =
        document.getElementById(
            "livePersistence"
        );

    const liveContinuousPersistence =
        document.getElementById(
            "liveContinuousPersistence"
        );


    if (liveFirstAppearance) {
        liveFirstAppearance.textContent =
            data.results.first_appearance ?? "--";
    }

    if (livePersistence) {
        livePersistence.textContent =
            `${data.results.persistence_to_t4_percent ?? "--"}%`;
    }

    if (liveContinuousPersistence) {
        liveContinuousPersistence.textContent =
            `${data.results.continuous_t2_t4_percent ?? "--"}%`;
    }

    // -----------------------------------------
    // LIVE GEOTRUST EVIDENCE SCORE
    // -----------------------------------------

    const liveGeoTrustScore =
        document.getElementById(
            "liveGeoTrustScore"
        );

    const liveGeoTrustStatus =
        document.getElementById(
            "liveGeoTrustStatus"
        );

    const liveScorePersistence =
        document.getElementById(
            "liveScorePersistence"
        );

    const liveScoreContinuity =
        document.getElementById(
            "liveScoreContinuity"
        );

    const liveScoreQuality =
        document.getElementById(
            "liveScoreQuality"
        );

    const liveScoreSpatial =
        document.getElementById(
            "liveScoreSpatial"
        );
    
    const temporalGuard =
        data.results.live_temporal_guard;

    const spatialGuard =
        data.results.live_spatial_guard;


    let liveTemporalGuardMessage =
        document.getElementById(
            "liveTemporalGuardMessage"
        );


    if (
        !liveTemporalGuardMessage &&
        liveGeoTrustStatus
    ) {

        liveTemporalGuardMessage =
            document.createElement(
                "div"
            );

        liveTemporalGuardMessage.id =
            "liveTemporalGuardMessage";

        liveTemporalGuardMessage.className =
            "live-temporal-guard";

        liveGeoTrustStatus
            .parentElement
            ?.appendChild(
                liveTemporalGuardMessage
            );
    }

    // -----------------------------------------
    // TEMPORAL CONSISTENCY EXPLANATION
    // -----------------------------------------

    // =====================================================
    // EVIDENCE GUARD EXPLANATION
    // =====================================================

    if (liveTemporalGuardMessage) {

        const guardMessages = [];


        if (
            temporalGuard?.applied &&
            temporalGuard?.reason
        ) {

            guardMessages.push({
                title:
                    "Temporal consistency warning",

                message:
                    temporalGuard.reason
            });
        }


        if (
            spatialGuard?.applied &&
            spatialGuard?.reason
        ) {

            guardMessages.push({
                title:
                    "Spatial evidence warning",

                message:
                    spatialGuard.reason
            });
        }


        if (guardMessages.length) {

            liveTemporalGuardMessage.innerHTML =
                guardMessages
                    .map(
                        guard => `
                            <div class="evidence-guard-item">

                                <strong>
                                    ${escapeHtml(
                                        guard.title
                                    )}
                                </strong>

                                <span>
                                    ${escapeHtml(
                                        guard.message
                                    )}
                                </span>

                            </div>
                        `
                    )
                    .join("");


            liveTemporalGuardMessage.classList.add(
                "visible"
            );

        }
        else {

            liveTemporalGuardMessage.innerHTML =
                "";

            liveTemporalGuardMessage.classList.remove(
                "visible"
            );
        }
    }


    if (liveGeoTrustScore) {

        liveGeoTrustScore.textContent =
            data.results.live_geotrust_score
            ?? "--";
    }


    if (liveGeoTrustStatus) {

        const status =
            data.results.live_geotrust_status
            ?? "WAITING";

        liveGeoTrustStatus.textContent =
            status;


        // Remove old status styles
        liveGeoTrustStatus.classList.remove(
            "score-low",
            "score-review",
            "score-high",
            "score-verified"
        );


    // Add correct status style
    if (status === "LOW EVIDENCE") {

        liveGeoTrustStatus.classList.add(
            "score-low"
        );

    }
    else if (status === "REVIEW") {

        liveGeoTrustStatus.classList.add(
            "score-review"
        );

    }
    else if (status === "HIGH EVIDENCE") {

        liveGeoTrustStatus.classList.add(
            "score-high"
        );

    }
    else if (status === "VERIFIED EVIDENCE") {

        liveGeoTrustStatus.classList.add(
            "score-verified"
        );
    }
}


const components =
    data.results.live_score_components;


if (components) {

    if (liveScorePersistence) {

        liveScorePersistence.textContent =
            `${components.persistence}%`;
    }


    if (liveScoreContinuity) {

        liveScoreContinuity.textContent =
            `${components.temporal_continuity}%`;
    }


    if (liveScoreQuality) {

        liveScoreQuality.textContent =
            `${components.image_quality}%`;
    }


    if (liveScoreSpatial) {

        liveScoreSpatial.textContent =
            `${components.spatial_coherence}%`;
    }
}
    
    // -----------------------------------------
// LIVE T1-T4 TEMPORAL TIMELINE
// -----------------------------------------

const timelineData =
    data.results.temporal_timeline;

const timelineNodes =
    document.querySelectorAll(
        "#liveTemporalTimeline .live-temporal-node"
    );


if (
    timelineData &&
    timelineNodes.length === 4
) {

    ["T1", "T2", "T3", "T4"]
        .forEach(
            (label, index) => {

                const evidence =
                    timelineData[label];

                const node =
                    timelineNodes[index];

                if (
                    !evidence ||
                    !node
                ) {
                    return;
                }


                const statusElement =
                    node.querySelector(
                        "span"
                    );


                if (statusElement) {

                    if (label === "T1") {

                        statusElement.textContent =
                            "Baseline";

                    }
                    else {

                        statusElement.textContent =
                            `${evidence.status} • ${evidence.loss_percent}%`;
                    }
                }


                // Visual state
                node.classList.remove(
                    "has-evidence",
                    "baseline"
                );


                if (label === "T1") {

                    node.classList.add(
                        "baseline"
                    );

                }
                else if (
                    evidence.status ===
                    "LOSS EVIDENCE"
                ) {

                    node.classList.add(
                        "has-evidence"
                    );
                }
            }
        );
}
}


        selectedArchiveScenes =
            selectedArchiveScenes.map(
                scene => ({
                    ...scene,
                    accepted: true
                })
            );


        document
            .querySelectorAll(
                ".auto-selected-card"
            )
            .forEach(
                card => {

                    card.classList.add(
                        "accepted"
                    );
                }
            );


        if (acceptButton) {

            acceptButton.textContent =
                "SEQUENCE ACCEPTED";

            acceptButton.disabled =
                true;
        }


        if (status) {

            status.textContent =
                "Live Sentinel-2 analysis completed successfully.";
        }


        console.log(
            "Accepted archive sequence:",
            data
        );

        }
        catch (error) {

        console.error(
            "Sequence acceptance error:",
            error
        );


        if (status) {

            status.textContent =
                `❌ ${error.message}`;
        }


        if (acceptButton) {

            acceptButton.disabled =
                false;

            acceptButton.textContent =
                "ACCEPT SEQUENCE";
        }
    }
}

// =====================================================
// MODIFY AUTO-SELECTED T1-T4 SEQUENCE
// =====================================================

function startModifyAutoSelection() {

    console.log(
    "MODIFY MODE STARTED",
    selectedArchiveScenes
    );

    const status =
        document.getElementById(
            "satelliteSearchStatus"
        );

    if (
        !Array.isArray(selectedArchiveScenes) ||
        selectedArchiveScenes.length !== 4
    ) {

        if (status) {
            status.textContent =
                "❌ Auto-select T1–T4 before modifying the sequence.";
        }

        return;
    }

    archiveModifyMode = true;
    modifyTargetIndex = null;


    const cards =
        document.querySelectorAll(
            ".auto-selected-card"
        );

    cards.forEach(
        card => {

            card.classList.remove(
                "accepted"
            );

            card.classList.add(
                "modify-ready"
            );
        }
    );


    const acceptButton =
        document.getElementById(
            "acceptAutoSelection"
        );

    if (acceptButton) {

        acceptButton.disabled =
            true;

        acceptButton.textContent =
            "ACCEPT SEQUENCE";
    }


    if (status) {

        status.textContent =
            "Modify mode active — select T1, T2, T3 or T4 to replace.";
    }
}

// =====================================================
// CHOOSE WHICH T-SCENE TO REPLACE
// =====================================================




// =====================================================
// REPLACE T-SCENE WITH LIVE OBSERVATION
// =====================================================

function replaceModifyTargetWithScene(scene) {

    console.log(
    "LIVE SCENE CLICKED FOR REPLACEMENT:",
    {
        archiveModifyMode,
        modifyTargetIndex,
        scene
    }
 );

    if (
        !archiveModifyMode ||
        modifyTargetIndex === null
    ) {
        return;
    }


    const targetIndex =
        modifyTargetIndex;


    // Prevent duplicate scene selection
    const alreadyUsed =
        selectedArchiveScenes.some(
            (selectedScene, index) =>
                index !== targetIndex &&
                selectedScene.id === scene.id
        );

    if (alreadyUsed) {

        const status =
            document.getElementById(
                "satelliteSearchStatus"
            );

        if (status) {

            status.textContent =
                "❌ That observation is already being used in the T1–T4 sequence.";
        }

        return;
    }


    // Keep T1 → T4 chronological
    const newDate =
        new Date(scene.date);


    if (targetIndex > 0) {

        const previousDate =
            new Date(
                selectedArchiveScenes[
                    targetIndex - 1
                ].date
            );

        if (newDate <= previousDate) {

            document.getElementById(
                "satelliteSearchStatus"
            ).textContent =
                `❌ T${targetIndex + 1} must occur after T${targetIndex}.`;

            return;
        }
    }


    if (
        targetIndex <
        selectedArchiveScenes.length - 1
    ) {

        const nextDate =
            new Date(
                selectedArchiveScenes[
                    targetIndex + 1
                ].date
            );

        if (newDate >= nextDate) {

            document.getElementById(
                "satelliteSearchStatus"
            ).textContent =
                `❌ T${targetIndex + 1} must occur before T${targetIndex + 2}.`;

            return;
        }
    }


    const oldScene =
        selectedArchiveScenes[
            targetIndex
        ];


    selectedArchiveScenes[
        targetIndex
    ] = {

        ...scene,

        temporal_label:
            oldScene.temporal_label,

        selection_reason:
            "Analyst-selected observation"
    };


    archiveModifyMode =
        false;

    modifyTargetIndex =
        null;


    renderAutoSelectedScenes(
        selectedArchiveScenes
    );


    const acceptButton =
        document.getElementById(
            "acceptAutoSelection"
        );

    if (acceptButton) {

        acceptButton.disabled =
            false;

        acceptButton.textContent =
            "ACCEPT SEQUENCE";
    }


    const status =
        document.getElementById(
            "satelliteSearchStatus"
        );

    if (status) {

        status.textContent =
            `${oldScene.temporal_label} replaced with ${scene.date}. Review the sequence and accept when ready.`;
    }
}

// =====================================================
// CHOOSE WHICH T-SCENE TO REPLACE
// =====================================================

function selectModifyTarget(index) {

    console.log(
    "MODIFY TARGET SELECTED:",
    index,
    selectedArchiveScenes[index]
    );

    if (!archiveModifyMode) {
        return;
    }

    modifyTargetIndex = index;

    const cards =
        document.querySelectorAll(
            ".auto-selected-card"
        );

    cards.forEach(
        (card, cardIndex) => {

            card.classList.toggle(
                "modify-target",
                cardIndex === index
            );
        }
    );


    const status =
        document.getElementById(
            "satelliteSearchStatus"
        );

    if (status) {

        status.textContent =
            `T${index + 1} selected — now click a live observation above to replace it.`;
    }
}


// =====================================================
// REPLACE T-SCENE WITH LIVE OBSERVATION
// =====================================================

function replaceModifyTargetWithScene(scene) {

    if (
        !archiveModifyMode ||
        modifyTargetIndex === null
    ) {
        return;
    }


    const targetIndex =
        modifyTargetIndex;


    // Prevent duplicate scene selection
    const alreadyUsed =
        selectedArchiveScenes.some(
            (selectedScene, index) =>
                index !== targetIndex &&
                selectedScene.id === scene.id
        );

    if (alreadyUsed) {

        const status =
            document.getElementById(
                "satelliteSearchStatus"
            );

        if (status) {

            status.textContent =
                "❌ That observation is already being used in the T1–T4 sequence.";
        }

        return;
    }


    // Keep T1 → T4 chronological
    const newDate =
        new Date(scene.date);


    if (targetIndex > 0) {

        const previousDate =
            new Date(
                selectedArchiveScenes[
                    targetIndex - 1
                ].date
            );

        if (newDate <= previousDate) {

            document.getElementById(
                "satelliteSearchStatus"
            ).textContent =
                `❌ T${targetIndex + 1} must occur after T${targetIndex}.`;

            return;
        }
    }


    if (
        targetIndex <
        selectedArchiveScenes.length - 1
    ) {

        const nextDate =
            new Date(
                selectedArchiveScenes[
                    targetIndex + 1
                ].date
            );

        if (newDate >= nextDate) {

            document.getElementById(
                "satelliteSearchStatus"
            ).textContent =
                `❌ T${targetIndex + 1} must occur before T${targetIndex + 2}.`;

            return;
        }
    }


    const oldScene =
        selectedArchiveScenes[
            targetIndex
        ];


    selectedArchiveScenes[
        targetIndex
    ] = {

        ...scene,

        temporal_label:
            oldScene.temporal_label,

        selection_reason:
            "Analyst-selected observation"
    };


    archiveModifyMode =
        false;

    modifyTargetIndex =
        null;


    renderAutoSelectedScenes(
        selectedArchiveScenes
    );


    const acceptButton =
        document.getElementById(
            "acceptAutoSelection"
        );

    if (acceptButton) {

        acceptButton.disabled =
            false;

        acceptButton.textContent =
            "ACCEPT SEQUENCE";
    }


    const status =
        document.getElementById(
            "satelliteSearchStatus"
        );

    if (status) {

        status.textContent =
            `${oldScene.temporal_label} replaced with ${scene.date}. Review the sequence and accept when ready.`;
    }
}

// =====================================================
// LOCATION MODE (map / manual / unknown)
// =====================================================

function getSelectedLocationMode() {

    const checked =
        document.querySelector(
            'input[name="locationMode"]:checked'
        );

    return checked
        ? checked.value
        : "map";
}


function setLocationMode(mode) {

    const radioId =
        mode === "unknown"
            ? "locationModeUnknown"
            : mode === "manual"
                ? "locationModeManual"
                : "locationModeMap";

    const radio =
        document.getElementById(
            radioId
        );

    if (radio) {
        radio.checked = true;
    }

    applyLocationMode(
        mode
    );
}


function applyLocationMode(mode) {

    const locationNameLabel =
        document.getElementById(
            "locationNameLabel"
        );

    const locationNameInput =
        document.getElementById(
            "locationName"
        );

    const latitudeField =
        document.getElementById(
            "latitudeField"
        );

    const longitudeField =
        document.getElementById(
            "longitudeField"
        );

    const locationMapHelper =
        document.getElementById(
            "locationMapHelper"
        );

    const locationPickerMapElement =
        document.getElementById(
            "locationPickerMap"
        );

    const locationUnknownNote =
        document.getElementById(
            "locationUnknownNote"
        );

    const benchmarkMetadataFields =
        document.getElementById("benchmarkMetadataFields");

    if (mode === "unknown") {

        if (latitudeField) {
            latitudeField.style.display =
                "none";
        }

        if (longitudeField) {
            longitudeField.style.display =
                "none";
        }

        if (locationMapHelper) {
            locationMapHelper.style.display =
                "none";
        }

        if (locationPickerMapElement) {
            locationPickerMapElement.classList.remove(
                "visible"
            );
        }

        if (locationUnknownNote) {
            locationUnknownNote.classList.add(
                "visible"
            );

            locationUnknownNote.style.display =
                "block";
        }

        if (locationNameLabel) {
            locationNameLabel.textContent = "Analysis Name (optional)";
        }
        if (locationNameInput) {
            locationNameInput.placeholder = "Example: Building Change Sample";
        }
        if (benchmarkMetadataFields) {
            benchmarkMetadataFields.style.display = "grid";
        }
        return;
    }

    // map or manual - both are georeferenced modes.

    if (latitudeField) {
        latitudeField.style.display =
            "";
    }

    if (longitudeField) {
        longitudeField.style.display =
            "";
    }

    if (locationUnknownNote) {
        locationUnknownNote.style.display = "none";
    }
    if (benchmarkMetadataFields) {
        benchmarkMetadataFields.style.display = "none";
    }

    if (locationNameLabel) {
        locationNameLabel.textContent =
            "Location Name";
    }

    if (locationNameInput) {
        locationNameInput.placeholder =
            "Example: Pune Development Zone";
    }

    if (mode === "map") {

        if (locationMapHelper) {
            locationMapHelper.style.display =
                "flex";
        }

    }
    else {

        // manual: coordinates are typed directly, no map needed.

        if (locationMapHelper) {
            locationMapHelper.style.display =
                "none";
        }

        if (locationPickerMapElement) {
            locationPickerMapElement.classList.remove(
                "visible"
            );
        }
    }
}


function initializeLocationModeToggle() {

    const radios =
        document.querySelectorAll(
            'input[name="locationMode"]'
        );

    radios.forEach(
        radio => {

            radio.addEventListener(
                "change",
                () => {

                    if (radio.checked) {

                        applyLocationMode(
                            radio.value
                        );
                    }
                }
            );
        }
    );

    applyLocationMode(
        getSelectedLocationMode()
    );
}


// =====================================================
// LOCATION VALUES
// =====================================================

function getLocationValues() {

    const locationName =
        document.getElementById(
            "locationName"
        );

    const latitude =
        document.getElementById(
            "latitude"
        );

    const longitude =
        document.getElementById("longitude");
    const datasetName =
        document.getElementById("datasetName");
    const sampleName =
        document.getElementById("sampleName");

    return {

        mode:
            getSelectedLocationMode(),

        locationName:
            locationName
                ? locationName.value.trim()
                : "",

        latitude:
            latitude
                ? latitude.value.trim()
                : "",

        longitude: longitude ? longitude.value.trim() : "",
        datasetName: datasetName ? datasetName.value.trim() : "",
        sampleName: sampleName ? sampleName.value.trim() : ""
    };
}


// =====================================================
// LOCATION PICKER MAP
// =====================================================
//
// Visibility of #locationPickerMap is controlled ENTIRELY through
// the "visible" CSS class defined in style.css:
//
//   .location-picker-map          { height:0; opacity:0; overflow:hidden; }
//   .location-picker-map.visible  { height:340px; opacity:1; margin-top:20px; }
//
// We never touch element.style.display here for this element.
// =====================================================

function initializeLocationPicker() {

    const mapElement =
        document.getElementById(
            "locationPickerMap"
        );

    const selectButton =
        document.getElementById(
            "selectLocationButton"
        );

    if (!mapElement) {

        console.warn(
            "locationPickerMap element not found."
        );

        return;
    }

    if (typeof L === "undefined") {

        console.error(
            "Leaflet is not loaded."
        );

        if (selectButton) {

            selectButton.disabled =
                true;

            selectButton.title =
                "Leaflet map library failed to load.";
        }

        return;
    }

    if (selectButton) {

        selectButton.addEventListener(
            "click",
            () => {

                toggleLocationPicker();
            }
        );
    }
}


function toggleLocationPicker() {

    const mapElement =
        document.getElementById(
            "locationPickerMap"
        );

    if (!mapElement) {
        return;
    }

    if (mapElement.classList.contains("visible")) {

        mapElement.classList.remove(
            "visible"
        );

        return;
    }

    openLocationPicker();
}


function openLocationPicker() {

    const mapElement =
        document.getElementById(
            "locationPickerMap"
        );

    if (!mapElement) {
        return;
    }

    if (typeof L === "undefined") {

        if (loadingMessage) {

            loadingMessage.textContent =
                "❌ Leaflet map library is not available.";
        }

        return;
    }

    // Reveal the container. This triggers the CSS height/opacity
    // transition (~0.35s). Leaflet needs the container's FINAL
    // size before it can lay out tiles correctly, so invalidateSize
    // is deferred until after the transition has had time to finish.

    mapElement.classList.add(
        "visible"
    );

    if (!locationPickerMap) {

        createLocationPickerMap();
    }

    setTimeout(
        () => {

            if (!locationPickerMap) {
                return;
            }

            locationPickerMap
                .invalidateSize();

            const location =
                getLocationValues();

            const latitude =
                toFiniteCoordinate(
                    location.latitude
                );

            const longitude =
                toFiniteCoordinate(
                    location.longitude
                );

            if (
                latitude !== null &&
                longitude !== null
            ) {

                locationPickerMap
                    .setView(
                        [
                            latitude,
                            longitude
                        ],
                        14
                    );
            }
        },
        400
    );
}


function createLocationPickerMap() {

    const mapElement =
        document.getElementById(
            "locationPickerMap"
        );

    if (
        !mapElement ||
        typeof L === "undefined"
    ) {
        return;
    }

    locationPickerMap =
        L.map(
            "locationPickerMap",
            {
                minZoom: 3,
                maxZoom: 18,
                zoomSnap: 1,
                zoomDelta: 1,
                wheelPxPerZoomLevel: 110
            }
        ).setView(
            [
                20.5937,
                78.9629
            ],
            5
        );

    addGeoTrustBasemap(
        locationPickerMap
    );

    addMapPlaceLabels(
    locationPickerMap
  );

    locationPickerMap.on(
        "click",
        event => {

            setSelectedLocation(
                event.latlng.lat,
                event.latlng.lng
            );
        }
    );

    // If coordinates are already entered,
    // show them immediately.

    const location =
        getLocationValues();

    const latitude =
        toFiniteCoordinate(
            location.latitude
        );

    const longitude =
        toFiniteCoordinate(
            location.longitude
        );

    if (
        latitude !== null &&
        longitude !== null
    ) {

        setSelectedLocation(
            latitude,
            longitude,
            false
        );

        locationPickerMap.setView(
            [
                latitude,
                longitude
            ],
            14
        );
    }
}


function setSelectedLocation(
    latitude,
    longitude,
    centerMap = true
) {

    const latitudeInput =
        document.getElementById(
            "latitude"
        );

    const longitudeInput =
        document.getElementById(
            "longitude"
        );

    const selectedLocationText =
        document.getElementById(
            "selectedLocationText"
        );

    const lat =
        toFiniteCoordinate(latitude);

    const lng =
        toFiniteCoordinate(longitude);

    if (
        lat === null ||
        lng === null
    ) {
        return;
    }

    const formattedLatitude =
        lat.toFixed(6);

    const formattedLongitude =
        lng.toFixed(6);

    if (latitudeInput) {

        latitudeInput.value =
            formattedLatitude;
    }

    if (longitudeInput) {

        longitudeInput.value =
            formattedLongitude;
    }

    if (selectedLocationText) {

        selectedLocationText.textContent =
            `Selected: ${formattedLatitude}, ${formattedLongitude}`;
    }

    if (locationPickerMap) {

        if (locationPickerMarker) {

            locationPickerMarker
                .setLatLng([
                    lat,
                    lng
                ]);

        }
        else {

            locationPickerMarker =
                L.marker([
                    lat,
                    lng
                ])
                .addTo(
                    locationPickerMap
                )
                .bindPopup(
                    "Selected analysis location"
                );
        }

        if (centerMap) {

            locationPickerMap.setView(
                [
                    lat,
                    lng
                ],
                Math.max(
                    locationPickerMap.getZoom(),
                    13
                )
            );
        }

        locationPickerMarker
            .openPopup();
    }
}


// =====================================================
// MANUAL COORDINATE SYNCHRONIZATION
// =====================================================

function initializeCoordinateInputs() {

    const latitudeInput =
        document.getElementById(
            "latitude"
        );

    const longitudeInput =
        document.getElementById(
            "longitude"
        );

    function updateFromInputs() {

        if (
            !latitudeInput ||
            !longitudeInput
        ) {
            return;
        }

        const latitude =
            toFiniteCoordinate(
                latitudeInput.value
            );

        const longitude =
            toFiniteCoordinate(
                longitudeInput.value
            );

        if (
            latitude !== null &&
            longitude !== null
        ) {

            const selectedLocationText =
                document.getElementById(
                    "selectedLocationText"
                );

            if (selectedLocationText) {

                selectedLocationText.textContent =
                    `Selected: ${latitude.toFixed(6)}, ${longitude.toFixed(6)}`;
            }

            if (locationPickerMap) {

                setSelectedLocation(
                    latitude,
                    longitude,
                    false
                );
            }
        }
    }

    if (latitudeInput) {

        latitudeInput.addEventListener(
            "change",
            updateFromInputs
        );
    }

    if (longitudeInput) {

        longitudeInput.addEventListener(
            "change",
            updateFromInputs
        );
    }
}


// =====================================================
// SCORE RING
// =====================================================

function animateScore(score) {

    const circle =
        document.getElementById(
            "progressCircle"
        );

    if (!circle) {
        return;
    }

    const circumference =
        565;

    const safeScore =
        Math.max(
            0,
            Math.min(
                100,
                Number(score) || 0
            )
        );

    circle.style.strokeDashoffset =
        circumference *
        (1 - safeScore / 100);
}


// =====================================================
// BEFORE / AFTER SLIDER
// =====================================================

function initializeSlider() {

    if (
        !comparisonContainer ||
        !beforeWrapper ||
        !sliderHandle
    ) {
        return;
    }

    let dragging =
        false;

    function update(clientX) {

        const rect =
            comparisonContainer
                .getBoundingClientRect();

        let x =
            clientX -
            rect.left;

        x =
            Math.max(
                0,
                Math.min(
                    rect.width,
                    x
                )
            );

        beforeWrapper.style.width =
            `${x}px`;

        sliderHandle.style.left =
            `${x}px`;
    }

    sliderHandle.onpointerdown =
        event => {

            dragging =
                true;

            sliderHandle
                .setPointerCapture(
                    event.pointerId
                );
        };

    window.onpointermove =
        event => {

            if (dragging) {

                update(
                    event.clientX
                );
            }
        };

    window.onpointerup =
        () => {

            dragging =
                false;
        };

    comparisonContainer.onclick =
        event => {

            update(
                event.clientX
            );
        };

    beforeWrapper.style.width =
        "50%";

    sliderHandle.style.left =
        "50%";
}


// =====================================================
// MASK OPACITY
// =====================================================

if (
    opacitySlider &&
    overlayMask &&
    opacityValue
) {

    opacitySlider.oninput =
        () => {

            overlayMask.style.opacity =
                opacitySlider.value / 100;

            opacityValue.textContent =
                `${opacitySlider.value}%`;
        };
}


// =====================================================
// ANALYSIS
// =====================================================

async function loadAnalysis() {

    try {

        const t1 =
            document.getElementById(
                "t1"
            )?.files[0];

        const t2 =
            document.getElementById(
                "t2"
            )?.files[0];

        const t3 =
            document.getElementById(
                "t3"
            )?.files[0];

        const t4 =
            document.getElementById(
                "t4"
            )?.files[0];


        // -----------------------------------------
        // VALIDATE IMAGES
        // -----------------------------------------

        if (
            !t1 ||
            !t2 ||
            !t3 ||
            !t4
        ) {

            throw new Error(
                "Please upload all four satellite images."
            );
        }


        // -----------------------------------------
        // VALIDATE SENSOR
        // -----------------------------------------

        if (!selectedSensorId) {

            throw new Error(
                "Please select a satellite sensor."
            );
        }

        const selectedSensor =
            availableSensors.find(
                sensor =>
                    sensor.id ===
                    selectedSensorId
            );

        if (
            selectedSensor &&
            !selectedSensor.ai_compatible
        ) {

            throw new Error(
                `${selectedSensor.name} requires a ` +
                `SAR-specific processing pipeline. ` +
                `Please use Sentinel-2, Landsat Collection 2, ` +
                `or ISRO Bhuvan with the current ChangeFormer pipeline.`
            );
        }


        // -----------------------------------------
        // VALIDATE LOCATION
        //
        // Three modes:
        //   "map"     - georeferenced via the Leaflet picker
        //   "manual"  - georeferenced via typed coordinates
        //   "unknown" - benchmark dataset, no real coordinates
        // -----------------------------------------

        const location =
            getLocationValues();

        let georeferenceStatus;
        let georeferenceMethod;
        let latitude = null;
        let longitude = null;

        if (location.mode === "unknown") {

            georeferenceStatus = "UNAVAILABLE";
            georeferenceMethod = "UNKNOWN";

            // Location name is optional here. Coordinates are
            // never required and never fabricated.

        }
        else {

            georeferenceStatus = "USER_PROVIDED";
            georeferenceMethod = location.mode === "map" ? "MAP" : "MANUAL";

            if (!location.locationName) {

                throw new Error(
                    "Please enter a location name."
                );
            }

            if (
                !location.latitude ||
                !location.longitude
            ) {

                throw new Error(
                    "Please select a location on the map, enter " +
                    "latitude and longitude, or switch to " +
                    "'Location Unknown / Benchmark Dataset' mode."
                );
            }

            latitude =
                Number(
                    location.latitude
                );

            longitude =
                Number(
                    location.longitude
                );

            if (
                !Number.isFinite(latitude) ||
                latitude < -90 ||
                latitude > 90
            ) {

                throw new Error(
                    "Latitude must be a valid number between -90 and 90."
                );
            }

            if (
                !Number.isFinite(longitude) ||
                longitude < -180 ||
                longitude > 180
            ) {

                throw new Error(
                    "Longitude must be a valid number between -180 and 180."
                );
            }
        }


        // -----------------------------------------
        // PREPARE REQUEST
        // -----------------------------------------

        if (loadingMessage) {

            loadingMessage.innerHTML =
                "🛰️ Analyzing multi-temporal satellite imagery...";
        }

        const formData =
            new FormData();

        formData.append(
            "t1",
            t1
        );

        formData.append(
            "t2",
            t2
        );

        formData.append(
            "t3",
            t3
        );

        formData.append(
            "t4",
            t4
        );

        formData.append(
            "location_name",
            location.locationName
        );

        formData.append("georeference_status", georeferenceStatus);
        formData.append("georeference_method", georeferenceMethod);
        formData.append("dataset_name", location.mode === "unknown" ? location.datasetName : "");
        formData.append("sample_name", location.mode === "unknown" ? location.sampleName : "");

        if (georeferenceStatus === "USER_PROVIDED") {

            formData.append(
                "latitude",
                String(latitude)
            );

            formData.append(
                "longitude",
                String(longitude)
            );
        }

        formData.append(
            "sensor_type",
            selectedSensorId
        );


        // -----------------------------------------
        // SEND TO BACKEND
        // -----------------------------------------

        const response =
            await fetch(
                `${API_URL}/analysis`,
                {
                    method:
                        "POST",

                    body:
                        formData
                }
            );

        let data;

        try {

            data =
                await response.json();

        }
        catch {

            throw new Error(
                `Backend returned HTTP ${response.status}.`
            );
        }

        if (!response.ok) {

            throw new Error(
                formatBackendError(
                    data.detail
                ) ||
                "GeoTrust analysis failed."
            );
        }


        // -----------------------------------------
        // RENDER RESULT
        // -----------------------------------------

        latestAnalysisData =
            data;

        renderAnalysis(
            data
        );

        if (loadingMessage) {

            loadingMessage.innerHTML =
                "✅ GeoTrust analysis complete.";
        }


        // Refresh intelligence map + dataset list
        await loadSavedAnalyses();

        return true;

    }
    catch (error) {

        console.error(
            "Analysis error:",
            error
        );

        if (loadingMessage) {

            loadingMessage.innerHTML =
                `❌ ${escapeHtml(error.message)}`;
        }

        return false;
    }
}


// =====================================================
// RENDER ANALYSIS
// =====================================================

function renderAnalysis(data) {

    if (!data) {
        return;
    }


    // -----------------------------------------
    // SCORE
    // -----------------------------------------

    setText(
        "score",
        data.geotrust_score ??
        "--"
    );

    animateScore(
        data.geotrust_score
    );

    setText(
        "status",
        data.status ??
        "--"
    );


    // -----------------------------------------
    // METRICS
    // -----------------------------------------

    setText(
        "firstAppearance",
        data.first_appearance ??
        "--"
    );

    setText(
        "persistence",
        formatPercent(
            data.persistence
        )
    );

    setText(
        "confidence",
        formatPercent(
            data.model_confidence
        )
    );

    setText(
        "spatial",
        formatPercent(
            data.spatial_consistency
        )
    );

    setText(
        "quality",
        formatPercent(
            data.image_quality
        )
    );


    // -----------------------------------------
    // PROVENANCE (sensor + geographic evidence)
    // -----------------------------------------

    renderProvenance(
        data
    );


    // -----------------------------------------
    // BEFORE / AFTER
    // -----------------------------------------

    if (
        comparisonContainer &&
        beforeImage &&
        afterImage &&
        data.images?.t1 &&
        data.images?.t4
    ) {

        beforeImage.src =
            absoluteUrl(
                data.images.t1
            );

        afterImage.src =
            absoluteUrl(
                data.images.t4
            );

        comparisonContainer.style.display =
            "block";

        Promise
            .all([
                beforeImage
                    .decode()
                    .catch(() => {}),

                afterImage
                    .decode()
                    .catch(() => {})
            ])
            .then(
                initializeSlider
            );
    }


    // -----------------------------------------
    // AI MASK OVERLAY
    // -----------------------------------------

    if (
        overlayContainer &&
        overlayBase &&
        overlayMask
    ) {

        overlayContainer.style.display =
            "block";

        if (data.images?.t4) {

            overlayBase.src =
                absoluteUrl(
                    data.images.t4
                );
        }

        if (data.mask_urls?.t4) {

            overlayMask.src =
                absoluteUrl(
                    data.mask_urls.t4
                );
        }

        if (opacitySlider) {

            overlayMask.style.opacity =
                opacitySlider.value / 100;
        }
    }


    // -----------------------------------------
    // SATELLITE GALLERY
    // -----------------------------------------

    setImage(
        "galleryT1",
        data.images?.t1
    );

    setImage(
        "galleryT2",
        data.images?.t2
    );

    setImage(
        "galleryT3",
        data.images?.t3
    );

    setImage(
        "galleryT4",
        data.images?.t4
    );


    // -----------------------------------------
    // MASK GALLERY
    // -----------------------------------------

    setImage(
        "maskT1",
        data.mask_urls?.t1
    );

    setImage(
        "maskT2",
        data.mask_urls?.t2
    );

    setImage(
        "maskT3",
        data.mask_urls?.t3
    );

    setImage(
        "maskT4",
        data.mask_urls?.t4
    );


    // -----------------------------------------
    // TIMELINE
    // -----------------------------------------

    renderTimeline(
        data.timeline
    );


    // -----------------------------------------
    // MULTI-TEMPORAL EXPLORER
    // -----------------------------------------

    initializeTemporalExplorer(
        data
    );
}


// =====================================================
// PROVENANCE (sensor + geographic evidence)
// =====================================================

function renderProvenance(data) {

    const sensorFromResult =
        data.sensor ||
        data.sensor_info ||
        null;

    const selectedSensor =
        availableSensors.find(
            sensor =>
                sensor.id ===
                selectedSensorId
        );

    const sensor =
        sensorFromResult ||
        selectedSensor;

    if (sensor) {

        setText(
            "provenanceSensor",
            sensor.name ||
            sensor.sensor_name ||
            selectedSensorId ||
            "--"
        );

        setText(
            "provenanceProvider",
            sensor.provider ||
            "--"
        );

        setText(
            "provenanceModality",
            sensor.modality ||
            "--"
        );

        setText(
            "provenancePipeline",
            sensor.pipeline ||
            "--"
        );

        setText(
            "provenanceStatus",
            sensor.status ||
            "--"
        );
    }


    // -----------------------------------------
    // GEOGRAPHIC EVIDENCE
    //
    // GeoTrust Score itself is NOT touched here - this only
    // reports location metadata alongside the (unchanged) score.
    // -----------------------------------------

    const location =
        data.location || {};

    const latitude =
        toFiniteCoordinate(
            location.latitude
        );

    const longitude =
        toFiniteCoordinate(
            location.longitude
        );

    const georeferenceStatus =
        location.georeference_status ||
        (
            latitude !== null &&
            longitude !== null
                ? "USER_PROVIDED"
                : "UNAVAILABLE"
        );

    const hasCoordinates =
        georeferenceStatus === "USER_PROVIDED" &&
        hasValidCoordinatePair(latitude, longitude);

    let locationDisplay;

    if (hasCoordinates) {

        locationDisplay =
            `${location.name || "--"} ` +
            `(${latitude.toFixed(5)}, ${longitude.toFixed(5)})`;

    }
    else if (
        location.name &&
        location.name !== "Not Georeferenced"
    ) {

        locationDisplay =
            `Not Georeferenced — ${location.name}`;

    }
    else {

        locationDisplay =
            "Not Georeferenced";
    }

    setText(
        "provenanceLocationName",
        locationDisplay
    );

    setText(
        "provenanceGeoEvidence",
        hasCoordinates
            ? "AVAILABLE (User Provided)"
            : "UNAVAILABLE"
    );
}


// =====================================================
// CHANGE TIMELINE
// =====================================================

function renderTimeline(items) {

    const timeline =
        document.getElementById(
            "timeline"
        );

    if (!timeline) {
        return;
    }

    timeline.innerHTML =
        "";

    if (!Array.isArray(items)) {
        return;
    }

    items.forEach(
        item => {

            const card =
                document.createElement(
                    "div"
                );

            card.className =
                "timeline-card";

            card.innerHTML = `
                <h3>
                    ${escapeHtml(item.time)}
                </h3>

                <p>
                    ${escapeHtml(item.status)}
                </p>
            `;

            timeline.appendChild(
                card
            );
        }
    );
}


// =====================================================
// MULTI-TEMPORAL EXPLORER
// =====================================================

function initializeTemporalExplorer(data) {

    temporalData =
        data;

    temporalIndex =
        0;

    temporalView =
        "original";

    const slider =
        document.getElementById(
            "temporalSlider"
        );

    if (slider) {

        slider.value =
            "0";

        slider.oninput =
            () => {

                temporalIndex =
                    Number(
                        slider.value
                    );

                updateTemporalExplorer();
            };
    }


    // Temporal nodes

    document
        .querySelectorAll(
            ".temporal-node"
        )
        .forEach(
            node => {

                node.onclick =
                    () => {

                        temporalIndex =
                            Number(
                                node.dataset.index
                            );

                        if (slider) {

                            slider.value =
                                temporalIndex;
                        }

                        updateTemporalExplorer();
                    };
            }
        );


    // Original / mask / overlay

    document
        .querySelectorAll(
            ".temporal-view-button"
        )
        .forEach(
            button => {

                button.onclick =
                    () => {

                        temporalView =
                            button.dataset.view;

                        document
                            .querySelectorAll(
                                ".temporal-view-button"
                            )
                            .forEach(
                                item => {

                                    item.classList.remove(
                                        "active"
                                    );
                                }
                            );

                        button.classList.add(
                            "active"
                        );

                        updateTemporalExplorer();
                    };
            }
        );


    const previous =
        document.getElementById(
            "temporalPrevious"
        );

    const next =
        document.getElementById(
            "temporalNext"
        );


    if (previous) {

        previous.onclick =
            () => {

                if (temporalIndex <= 0) {
                    return;
                }

                temporalIndex--;

                if (slider) {

                    slider.value =
                        temporalIndex;
                }

                updateTemporalExplorer();
            };
    }


    if (next) {

        next.onclick =
            () => {

                if (temporalIndex >= 3) {
                    return;
                }

                temporalIndex++;

                if (slider) {

                    slider.value =
                        temporalIndex;
                }

                updateTemporalExplorer();
            };
    }


    updateTemporalExplorer();
}


function updateTemporalExplorer() {

    if (!temporalData) {
        return;
    }

    const labels =
        [
            "t1",
            "t2",
            "t3",
            "t4"
        ];

    const displayLabels =
        [
            "T1",
            "T2",
            "T3",
            "T4"
        ];

    const key =
        labels[
            temporalIndex
        ];

    const label =
        displayLabels[
            temporalIndex
        ];

    const timelineItem =
        temporalData.timeline?.find(
            item =>
                item.time === label
        );

    const temporalImage =
        document.getElementById(
            "temporalImage"
        );

    let imageUrl =
        null;


    // Original

    if (
        temporalView ===
        "original"
    ) {

        imageUrl =
            temporalData
                .images?.[key];
    }


    // Mask

    else if (
        temporalView ===
        "mask"
    ) {

        imageUrl =
            temporalData
                .mask_urls?.[key];
    }


    // Overlay

    else if (
        temporalView ===
        "overlay"
    ) {

        imageUrl =
            temporalData
                .overlay_urls?.[key] ||

            temporalData
                .overlays?.[key] ||

            temporalData
                .images?.[key];
    }


    if (
        temporalImage &&
        imageUrl
    ) {

        temporalImage.src =
            absoluteUrl(
                imageUrl
            );
    }


    setText(
        "temporalCurrentLabel",
        label
    );

    setText(
        "temporalObservation",
        label
    );

    setText(
        "temporalChangeStatus",
        timelineItem?.status ||
        (
            temporalIndex === 0
                ? "BASELINE"
                : "--"
        )
    );

    setText(
        "temporalFirstDetected",
        temporalData.first_appearance ||
        "--"
    );

    setText(
        "temporalTrustScore",
        temporalData.geotrust_score ??
        "--"
    );

    setText(
        "temporalStatusBadge",
        timelineItem?.status ||
        (
            temporalIndex === 0
                ? "BASELINE"
                : "--"
        )
    );

    setText(
        "temporalPosition",
        `Observation ${temporalIndex + 1} of 4`
    );


    document
        .querySelectorAll(
            ".temporal-node"
        )
        .forEach(
            node => {

                node.classList.toggle(
                    "active",
                    Number(
                        node.dataset.index
                    ) ===
                    temporalIndex
                );
            }
        );


    const previous =
        document.getElementById(
            "temporalPrevious"
        );

    const next =
        document.getElementById(
            "temporalNext"
        );

    if (previous) {

        previous.disabled =
            temporalIndex === 0;
    }

    if (next) {

        next.disabled =
            temporalIndex === 3;
    }
}


// =====================================================
// INTELLIGENCE MAP HELPERS
// =====================================================

function getAnalysisMapElementId() {

    if (
        document.getElementById(
            "resultsMap"
        )
    ) {

        return "resultsMap";
    }

    if (
        document.getElementById(
            "analysisMap"
        )
    ) {

        return "analysisMap";
    }

    return null;
}


function initializeAnalysisMap() {

    const mapElementId =
        getAnalysisMapElementId();

    if (
        !mapElementId ||
        typeof L === "undefined"
    ) {

        if (!mapElementId) {

            console.warn(
                "Intelligence map element not found."
            );
        }

        return;
    }

    if (analysisMap) {
        return;
    }

    analysisMap =
        L.map(
            mapElementId,
            {
                minZoom: 3,
                maxZoom: 18,
                zoomSnap: 1,
                zoomDelta: 1,
                wheelPxPerZoomLevel: 110
            }
        ).setView(
            [
                20.5937,
                78.9629
            ],
            5
        );

    addGeoTrustBasemap(
        analysisMap
    );

    setTimeout(
        () => {

            analysisMap
                ?.invalidateSize();

        },
        200
    );
}

// =====================================================
// SEARCH LOCATION ON GLOBE
// =====================================================

async function searchGlobeLocation() {

    const input =
        document.getElementById(
            "globeSearchInput"
        );

    const button =
        document.getElementById(
            "globeSearchButton"
        );

    const status =
        document.getElementById(
            "globeSearchStatus"
        );


    const query =
        input?.value.trim();


    if (!query) {

        if (status) {
            status.textContent =
                "Enter a city, state or country.";
        }

        return;
    }


    try {

        if (button) {

            button.disabled = true;

            button.textContent =
                "SEARCHING...";
        }


        if (status) {

            status.textContent =
                `Searching for "${query}"...`;
        }


        const url =
            "https://nominatim.openstreetmap.org/search" +
            "?format=jsonv2" +
            "&limit=1" +
            "&addressdetails=1" +
            `&q=${encodeURIComponent(query)}`;


        const response =
            await fetch(url);


        if (!response.ok) {

            throw new Error(
                "Location search failed."
            );
        }


        const results =
            await response.json();


        if (
            !Array.isArray(results) ||
            results.length === 0
        ) {

            throw new Error(
                `No location found for "${query}".`
            );
        }


        const result =
            results[0];


        const latitude =
            Number(result.lat);

        const longitude =
            Number(result.lon);


        if (
            !Number.isFinite(latitude) ||
            !Number.isFinite(longitude)
        ) {

            throw new Error(
                "Invalid coordinates returned."
            );
        }


        globeSelectedLocation = {
            latitude,
            longitude
        };


        // -----------------------------------------
        // MOVE GLOBE
        // -----------------------------------------

        geoTrustGlobe?.flyTo({

            center: [
                longitude,
                latitude
            ],

            zoom: 8,

            duration: 2200,

            essential: true
        });


        // -----------------------------------------
        // UPDATE MARKER
        // -----------------------------------------

        if (globeMarker) {
            globeMarker.remove();
        }


        globeMarker =
            new maplibregl.Marker({
                color: "#43cbea"
            })
            .setLngLat([
                longitude,
                latitude
            ])
            .addTo(
                geoTrustGlobe
            );


        // -----------------------------------------
        // UPDATE READOUT
        // -----------------------------------------

        const latitudeElement =
            document.getElementById(
                "globeLatitude"
            );

        const longitudeElement =
            document.getElementById(
                "globeLongitude"
            );

        const locationElement =
            document.getElementById(
                "globeLocationName"
            );


        if (latitudeElement) {

            latitudeElement.textContent =
                latitude.toFixed(6);
        }


        if (longitudeElement) {

            longitudeElement.textContent =
                longitude.toFixed(6);
        }


        if (locationElement) {

            locationElement.textContent =
                result.display_name ||
                query;
        }


        const useButton =
            document.getElementById(
                "useGlobeLocationButton"
            );


        if (useButton) {

            useButton.disabled =
                false;
        }


        if (status) {

            status.textContent =
                `Found: ${result.display_name || query}`;
        }

    }
    catch (error) {

        console.error(
            "Globe location search error:",
            error
        );


        if (status) {

            status.textContent =
                `❌ ${error.message}`;
        }

    }
    finally {

        if (button) {

            button.disabled =
                false;

            button.textContent =
                "SEARCH LOCATION";
        }
    }
}

// =====================================================
// SAVED ANALYSES
// =====================================================

async function loadSavedAnalyses() {

    try {

        const response =
            await fetch(
                `${API_URL}/analyses`
            );

        if (!response.ok) {

            console.warn(
                "Could not load saved analyses."
            );

            return;
        }

        const data =
            await response.json();

        let analyses =
            [];

        if (
            Array.isArray(data)
        ) {

            analyses =
                data;

        }
        else if (
            Array.isArray(
                data.analyses
            )
        ) {

            analyses =
                data.analyses;
        }

        renderAnalysisMarkers(
            analyses
        );

        renderDatasetAnalysesList(
            analyses
        );

    }
    catch (error) {

        console.warn(
            "Saved analyses map error:",
            error
        );
    }
}


// =====================================================
// COORDINATE EXTRACTION FROM A SAVED ANALYSIS
// =====================================================

function getAnalysisCoordinates(analysis) {

    const latitude =
        toFiniteCoordinate(
            analysis.latitude ??
            analysis.location?.latitude
        );

    const longitude =
        toFiniteCoordinate(
            analysis.longitude ??
            analysis.location?.longitude
        );

    if (!hasValidCoordinatePair(latitude, longitude)) {
        return { latitude: null, longitude: null };
    }
    return { latitude, longitude };
}


// =====================================================
// ANALYSIS MARKERS
// =====================================================
//
// Only analyses with BOTH a finite latitude AND a finite
// longitude get a marker. Non-georeferenced analyses (null
// coordinates) are never plotted, and are never defaulted to
// 0,0 or any other placeholder location.
// =====================================================

function renderAnalysisMarkers(
    analyses
) {

    initializeAnalysisMap();

    if (!analysisMap) {
        return;
    }


    // Remove old markers

    analysisMarkers.forEach(
        marker => {

            analysisMap.removeLayer(
                marker
            );
        }
    );

    analysisMarkers =
        [];

    const validLocations =
        [];


    analyses.forEach(
        analysis => {

            const {
                latitude,
                longitude
            } =
                getAnalysisCoordinates(
                    analysis
                );

            if (
                latitude === null ||
                longitude === null
            ) {

                // Non-georeferenced - handled by
                // renderDatasetAnalysesList instead.
                return;
            }

            validLocations.push(
                [
                    latitude,
                    longitude
                ]
            );


            const marker =
                L.marker(
                    [
                        latitude,
                        longitude
                    ]
                )
                .addTo(
                    analysisMap
                );


            const locationName =
                analysis.location_name ||
                analysis.location?.name ||
                "GeoTrust Analysis";


            const sensorName =
                getAnalysisSensorName(
                    analysis
                );


            marker.bindPopup(`
                <strong>
                    ${escapeHtml(locationName)}
                </strong>

                <br>

                Status:
                ${escapeHtml(
                    analysis.status ||
                    "UNKNOWN"
                )}

                <br>

                Score:
                ${escapeHtml(
                    String(
                        analysis.geotrust_score ??
                        "--"
                    )
                )}

                <br>

                Sensor:
                ${escapeHtml(sensorName)}
            `);


            marker.on(
                "click",
                () => {

                    renderMapAnalysisDetails(
                        analysis
                    );
                }
            );


            analysisMarkers.push(
                marker
            );
        }
    );


    if (
        validLocations.length ===
        1
    ) {

        analysisMap.setView(
            validLocations[0],
            14
        );

    }
    else if (
        validLocations.length >
        1
    ) {

        analysisMap.fitBounds(
            validLocations,
            {
                padding:
                    [30, 30]
            }
        );
    }


    setTimeout(
        () => {

            analysisMap
                .invalidateSize();

        },
        150
    );
}


// =====================================================
// NON-GEOREFERENCED / DATASET ANALYSES LIST
// =====================================================
//
// Analyses lacking a finite lat/lng pair are listed here instead
// of on the map, so they remain reachable via Open Full Analysis
// without ever being assigned a fake location. Any analysis
// rendered as a map marker above is excluded here, so nothing is
// duplicated between the two views.
// =====================================================

function renderDatasetAnalysesList(analyses) {

    const section =
        document.getElementById(
            "datasetAnalysesSection"
        );

    const list =
        document.getElementById(
            "datasetAnalysesList"
        );

    if (
        !section ||
        !list
    ) {
        return;
    }

    const nonGeoreferenced =
        analyses.filter(
            analysis => {

                const {
                    latitude,
                    longitude
                } =
                    getAnalysisCoordinates(
                        analysis
                    );

                return (
                    latitude === null ||
                    longitude === null
                );
            }
        );

    if (!nonGeoreferenced.length) {

        section.style.display =
            "none";

        list.innerHTML =
            "";

        return;
    }

    section.style.display =
        "block";

    list.innerHTML =
        "";

    nonGeoreferenced.forEach(
        analysis => {

            const name =
                analysis.location?.name ||
                analysis.location_name ||
                "Not Georeferenced";

            const datasetName = analysis.dataset_name || analysis.location?.dataset_name || "";
            const sampleName = analysis.sample_name || analysis.location?.sample_name || "";

            const sensorName =
                getAnalysisSensorName(
                    analysis
                );

            const analysisId =
                analysis.analysis_id ||
                analysis.id ||
                null;

            const card =
                document.createElement(
                    "div"
                );

            card.className =
                "dataset-analysis-card";

            card.innerHTML = `
                <h4>
                    ${escapeHtml(name)}
                </h4>

                <div class="dataset-analysis-meta">
                    <span>
                        ${escapeHtml(analysis.status || "--")}
                    </span>
                    <span>
                        ${escapeHtml(sensorName)}
                    </span>
                    ${datasetName ? `<span>Dataset: ${escapeHtml(datasetName)}</span>` : ""}
                    ${sampleName ? `<span>Sample: ${escapeHtml(sampleName)}</span>` : ""}
                </div>

                <div class="dataset-analysis-metrics">
                    <div>
                        <span>GeoTrust Score</span>
                        <strong>
                            ${escapeHtml(
                                String(
                                    analysis.geotrust_score ?? "--"
                                )
                            )}
                        </strong>
                    </div>
                    <div>
                        <span>First Change</span>
                        <strong>
                            ${escapeHtml(
                                analysis.first_appearance || "--"
                            )}
                        </strong>
                        <div>
                        <span>Persistence</span>
                        <strong>${escapeHtml(formatPercent(analysis.persistence))}</strong>
                    </div>
                    <div>
                        <span>Geographic Evidence</span>
                        <strong>UNAVAILABLE</strong>
                    </div>
                </div>
                </div>

                <button
                    type="button"
                    class="dataset-open-button"
                    ${analysisId ? "" : "disabled"}
                >
                    Open Full Analysis
                </button>
            `;

            const button =
                card.querySelector(
                    ".dataset-open-button"
                );

            if (
                button &&
                analysisId
            ) {

                button.onclick =
                    async () => {

                        const oldText =
                            button.textContent;

                        button.disabled =
                            true;

                        button.textContent =
                            "Loading...";

                        try {

                            await loadStoredAnalysis(
                                analysisId
                            );

                        } finally {

                            button.disabled =
                                false;

                            button.textContent =
                                oldText;
                        }
                    };
            }

            list.appendChild(
                card
            );
        }
    );
}


// =====================================================
// MAP RESULT DETAILS
// =====================================================

function setFirstExistingText(
    ids,
    value
) {

    for (const id of ids) {

        const element =
            document.getElementById(
                id
            );

        if (element) {

            element.textContent =
                value ?? "--";

            return;
        }
    }
}


function renderMapAnalysisDetails(analysis) {

    const emptyState =
        document.querySelector(".map-empty-state");

    const selectedPanel =
        document.getElementById("mapSelectedAnalysis");

    if (emptyState) {
        emptyState.style.display = "none";
    }

    if (selectedPanel) {
        selectedPanel.style.display = "block";
    }

    setFirstExistingText(
        ["mapSelectedLocation", "mapLocationName"],
        analysis.location?.name ||
        analysis.location_name ||
        "GeoTrust Analysis"
    );

    setFirstExistingText(
        ["mapSelectedStatus", "mapAnalysisStatus"],
        analysis.status || "--"
    );

    setFirstExistingText(
        ["mapSelectedScore", "mapAnalysisScore"],
        analysis.geotrust_score ?? "--"
    );

    setFirstExistingText(
        ["mapSelectedFirstChange", "mapFirstChange"],
        analysis.first_appearance || "--"
    );

    setFirstExistingText(
        ["mapSelectedPersistence", "mapPersistence"],
        formatPercent(analysis.persistence)
    );

    setFirstExistingText(
        ["mapSelectedCoordinates", "mapCoordinates"],
        formatCoordinates(analysis)
    );

    setFirstExistingText(
        ["mapSelectedSensor", "mapSensor"],
        getAnalysisSensorName(analysis)
    );

    const preview =
        document.getElementById("mapPreviewImage");

    const previewPath =
        analysis.images?.t4 ||
        analysis.preview_image ||
        null;

    if (preview) {

        if (previewPath) {

            preview.src =
                absoluteUrl(previewPath);

            preview.style.display =
                "block";

        } else {

            preview.removeAttribute("src");

            preview.style.display =
                "none";
        }
    }

    const openButton =
        document.getElementById("openFullAnalysis");

    if (openButton) {

        const analysisId =
            analysis.analysis_id ||
            analysis.id ||
            analysis.analysisId ||
            null;

        openButton.disabled =
            !analysisId;

        openButton.onclick =
            async () => {

                if (!analysisId) {
                    return;
                }

                const oldText =
                    openButton.textContent;

                openButton.disabled = true;

                openButton.textContent =
                    "Loading...";

                try {

                    await loadStoredAnalysis(
                        analysisId
                    );

                } finally {

                    openButton.disabled =
                        false;

                    openButton.textContent =
                        oldText;
                }
            };
    }
}

// =====================================================
// LOAD ONE STORED ANALYSIS
// =====================================================

async function loadStoredAnalysis(analysisId) {

    try {

        if (!analysisId) {
            throw new Error(
                "Missing analysis ID."
            );
        }

        if (loadingMessage) {
            loadingMessage.textContent =
                "Loading saved GeoTrust analysis...";
        }

        const response = await fetch(
            `${API_URL}/analysis/${encodeURIComponent(analysisId)}`
        );

        let data;

        try {
            data = await response.json();
        }
        catch {
            throw new Error(
                `Backend returned HTTP ${response.status}.`
            );
        }

        if (!response.ok) {

            throw new Error(
                formatBackendError(data.detail) ||
                "Could not load saved analysis."
            );
        }

        // Store as currently active analysis
        latestAnalysisData = data;


        // =============================================
        // RESTORE SENSOR
        // =============================================

        const storedSensorId =
            data.sensor?.id ||
            data.sensor_type ||
            null;

        if (
            storedSensorId &&
            availableSensors.some(
                sensor =>
                    sensor.id === storedSensorId
            )
        ) {

            selectSensor(
                storedSensorId
            );
        }


        // =============================================
        // RESTORE LOCATION
        // =============================================

        const locationName =
            document.getElementById(
                "locationName"
            );

        const latitudeInput =
            document.getElementById(
                "latitude"
            );

        const longitudeInput = document.getElementById("longitude");
        const datasetNameInput = document.getElementById("datasetName");
        const sampleNameInput = document.getElementById("sampleName");

        const storedLocationName =
            data.location?.name ||
            data.location_name ||
            "";

        // NOTE: uses toFiniteCoordinate (not raw Number()) so a
        // stored `null` latitude/longitude is correctly treated
        // as "no coordinate", never as 0.

        const storedLatitude =
            toFiniteCoordinate(
                data.location?.latitude ??
                data.latitude
            );

        const storedLongitude =
            toFiniteCoordinate(
                data.location?.longitude ??
                data.longitude
            );

        const storedGeoreferenceStatus =
            data.location?.georeference_status ||
            (hasValidCoordinatePair(storedLatitude, storedLongitude) ? "USER_PROVIDED" : "UNAVAILABLE");
        const storedGeoreferenceMethod =
            data.location?.georeference_method || data.georeference_method || null;
        const storedDatasetName = data.dataset_name || data.location?.dataset_name || "";
        const storedSampleName = data.sample_name || data.location?.sample_name || "";


        if (locationName) {

            locationName.value =
                storedLocationName;
        }


        if (latitudeInput) {

            latitudeInput.value =
                storedLatitude !== null
                    ? storedLatitude
                    : "";
        }


        if (longitudeInput) {

            longitudeInput.value =
                storedLongitude !== null
                    ? storedLongitude
                    : "";
        }


        if (datasetNameInput) datasetNameInput.value = storedDatasetName;
        if (sampleNameInput) sampleNameInput.value = storedSampleName;

        // =============================================
        // RESTORE LOCATION MODE
        // =============================================

        if (storedGeoreferenceStatus === "UNAVAILABLE") {

            setLocationMode(
                "unknown"
            );

        }
        else {
            setLocationMode(storedGeoreferenceMethod === "MAP" ? "map" : "manual");
        }


        // =============================================
        // SYNCHRONIZE LOCATION PICKER
        // =============================================

        if (
            storedLatitude !== null &&
            storedLongitude !== null
        ) {

            setSelectedLocation(
                storedLatitude,
                storedLongitude,
                false
            );
        }


        // =============================================
        // RESTORE COMPLETE DASHBOARD
        // =============================================

        renderAnalysis(
            data
        );


        // =============================================
        // SUCCESS MESSAGE
        // =============================================

        if (loadingMessage) {

            loadingMessage.textContent =
                `Loaded saved analysis: ${
                    storedLocationName ||
                    analysisId
                }`;
        }


        // =============================================
        // SCROLL TO RESULTS
        // =============================================

        const scoreElement =
            document.getElementById(
                "score"
            );

        if (scoreElement) {

            scoreElement.scrollIntoView({
                behavior: "smooth",
                block: "center"
            });
        }

    }
    catch (error) {

        console.error(
            "Stored analysis error:",
            error
        );

        if (loadingMessage) {

            loadingMessage.textContent =
                `❌ ${error.message}`;
        }
    }
}


// =====================================================
// FORMAT COORDINATES
// =====================================================

function formatCoordinates(
    analysis
) {

    const {
        latitude,
        longitude
    } =
        getAnalysisCoordinates(
            analysis
        );

    if (
        latitude === null ||
        longitude === null
    ) {

        return "Not Georeferenced";
    }

    return (
        `${latitude.toFixed(5)}, ` +
        `${longitude.toFixed(5)}`
    );
}


// =====================================================
// SENSOR NAME FROM ANALYSIS
// =====================================================

function getAnalysisSensorName(
    analysis
) {

    if (
        analysis.sensor &&
        typeof analysis.sensor ===
        "object"
    ) {

        return (
            analysis.sensor.name ||
            analysis.sensor.id ||
            "--"
        );
    }

    if (
        typeof analysis.sensor ===
        "string"
    ) {

        const sensor =
            availableSensors.find(
                item =>
                    item.id ===
                    analysis.sensor
            );

        return (
            sensor?.name ||
            analysis.sensor
        );
    }

    if (
        analysis.sensor_type
    ) {

        const sensor =
            availableSensors.find(
                item =>
                    item.id ===
                    analysis.sensor_type
            );

        return (
            sensor?.name ||
            analysis.sensor_type
        );
    }

    return "--";
}


// =====================================================
// REFRESH INTELLIGENCE MAP BUTTON
// Supports both old and new HTML IDs
// =====================================================

function initializeRefreshButton() {

    const button =
        document.getElementById(
            "refreshMapButton"
        ) ||
        document.getElementById(
            "refreshAnalyses"
        );

    if (!button) {
        return;
    }

    button.onclick =
        async () => {

            const originalText =
                button.textContent;

            button.disabled =
                true;

            button.textContent =
                "Refreshing...";

            await loadSavedAnalyses();

            button.disabled =
                false;

            button.textContent =
                originalText ||
                "Refresh Analyses";
        };
}


// =====================================================
// RESIZE HANDLING
// Keeps both Leaflet maps correctly sized after the
// browser window is resized.
// =====================================================

function initializeResizeHandling() {

    let resizeFrame = null;

    const refreshMapSizes =
        () => {

            if (resizeFrame) {
                cancelAnimationFrame(
                    resizeFrame
                );
            }

            resizeFrame =
                requestAnimationFrame(
                    () => {

                        const pickerElement =
                            document.getElementById(
                                "locationPickerMap"
                            );

                        if (
                            locationPickerMap &&
                            pickerElement?.classList.contains("visible")
                        ) {

                            locationPickerMap
                                .invalidateSize({
                                    pan: false
                                });
                        }

                        if (analysisMap) {

                            analysisMap
                                .invalidateSize({
                                    pan: false
                                });
                        }

                        resizeFrame = null;
                    }
                );
        };

    window.addEventListener(
        "resize",
        refreshMapSizes,
        { passive: true }
    );

    window.visualViewport
        ?.addEventListener(
            "resize",
            refreshMapSizes,
            { passive: true }
        );

    window.addEventListener(
        "orientationchange",
        refreshMapSizes,
        { passive: true }
    );
}


// =====================================================
// RUN ANALYSIS BUTTON
// =====================================================

if (analyzeButton) {

    analyzeButton.onclick =
        async () => {

            analyzeButton.disabled =
                true;

            analyzeButton.textContent =
                "ANALYZING...";

            const success =
                await loadAnalysis();

            if (success) {

                analyzeButton.textContent =
                    "RUN ANALYSIS AGAIN";

            }
            else {

                analyzeButton.textContent =
                    "TRY AGAIN";
            }

            analyzeButton.disabled =
                false;
        };
}

// =====================================================
// KEEP GLOBE RESPONSIVE
// =====================================================

window.addEventListener(
    "resize",
    () => {

        resizeGeoTrustGlobe();

    }
);

// =====================================================
// INITIALIZATION
// =====================================================

document.addEventListener(
    "DOMContentLoaded",
    async () => {

        console.log(
            "Initializing GeoTrust AI..."
        );


        // Sensor API

        await loadSensors();


        // Location mode + picker
        initializeArchiveMap();
        initializeGeoTrustGlobe();

        initializeLocationModeToggle();

        initializeLocationPicker();

        initializeCoordinateInputs();


        // Intelligence map

        initializeAnalysisMap();

        initializeRefreshButton();

        initializeResizeHandling();

        await loadSavedAnalyses();


        console.log(
            "GeoTrust AI frontend initialized."
        );
    }
);
async function submitAnalystReview(decision) {

    const reviewStatus =
        document.getElementById("reviewStatus");

    const analystNote =
        document.getElementById("analystNote");

    if (!currentAnalysisId) {

        reviewStatus.textContent =
            "Run an analysis before submitting a review.";

        reviewStatus.className =
            "analyst-review-status rejected";

        return;
    }

    const note = analystNote
        ? analystNote.value.trim()
        : "";

    try {

        reviewStatus.textContent =
            "Saving analyst decision...";

        reviewStatus.className =
            "analyst-review-status";

        const response = await fetch(
            `http://127.0.0.1:8000/analysis/${currentAnalysisId}/review`,
            {
                method: "POST",

                headers: {
                    "Content-Type": "application/json"
                },

                body: JSON.stringify({
                    decision: decision,
                    note: note
                })
            }
        );

        const data = await response.json();

        if (!response.ok) {

            throw new Error(
                data.detail ||
                "Could not save analyst review."
            );
        }

        if (decision === "CONFIRMED") {

            reviewStatus.textContent =
                "✓ Change confirmed. Decision saved to audit trail.";

            reviewStatus.className =
                "analyst-review-status confirmed";

        } else {

            reviewStatus.textContent =
                "✕ Change rejected. Decision saved to audit trail.";

            reviewStatus.className =
                "analyst-review-status rejected";
        }

        console.log(
            "Analyst review saved:",
            data
        );

    } catch (error) {

        console.error(
            "Review error:",
            error
        );

        reviewStatus.textContent =
            "Error saving analyst review: " +
            error.message;

        reviewStatus.className =
            "analyst-review-status rejected";
    }
}

const confirmButton =
    document.getElementById("confirmChange");

const rejectButton =
    document.getElementById("rejectChange");


if (confirmButton) {

    confirmButton.addEventListener(
        "click",
        function () {

            submitAnalystReview(
                "CONFIRMED"
            );
        }
    );
}


if (rejectButton) {

    rejectButton.addEventListener(
        "click",
        function () {

            submitAnalystReview(
                "REJECTED"
            );
        }
    );
}

