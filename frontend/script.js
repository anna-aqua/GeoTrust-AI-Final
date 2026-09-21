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

let temporalData = null;
let temporalIndex = 0;
let temporalView = "original";

// Location picker map
let locationPickerMap = null;
let locationPickerMarker = null;

// Intelligence/results map
let analysisMap = null;
let analysisMarkers = [];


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
