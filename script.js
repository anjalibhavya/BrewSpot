
// =====================================
// 1. INITIALIZE THE LEAFLET MAP
// =====================================

const map = L.map('map').setView(
    [20.5937, 78.9629], 5
);

// Add OpenStreetMap tiles
L.tileLayer(
    'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    {
        attribution: '&copy; OpenStreetMap contributors'
    }
).addTo(map);


// =====================================
// 2. GET HTML ELEMENTS
// =====================================

const locationBtn = document.getElementById("locationBtn");
const statusText = document.getElementById("status");


// =====================================
// 3. CREATE MARKER VARIABLES
// =====================================

let userMarker;

// Separate layer for cafe markers
const cafeLayer = L.layerGroup().addTo(map);


// =====================================
// 4. BUTTON CLICK EVENT
// =====================================

locationBtn.addEventListener("click", function () {

    statusText.innerText = "Finding your location...";

    // Prevent multiple clicks
    locationBtn.disabled = true;

    if (!navigator.geolocation) {

        statusText.innerText =
            "Geolocation is not supported by your browser.";

        locationBtn.disabled = false;
        return;
    }

    navigator.geolocation.getCurrentPosition(

        // SUCCESS CALLBACK
        async function (position) {

            const latitude = position.coords.latitude;
            const longitude = position.coords.longitude;

            console.log("Latitude:", latitude);
            console.log("Longitude:", longitude);

            // Move map to user's location
            map.setView([latitude, longitude], 15);

            // Remove previous user marker
            if (userMarker) {
                map.removeLayer(userMarker);
            }

            // Add user marker
            userMarker = L.marker(
                [latitude, longitude]
            ).addTo(map);

            userMarker.bindPopup("You are here!").openPopup();

            // Find nearby cafes
            try {
                await findNearbyCafes(latitude, longitude);
            } finally {
                locationBtn.disabled = false;
            }

        },

        // ERROR CALLBACK
        function (error) {

            console.error("Location error:", error);

            if (error.code === 1) {

                statusText.innerText =
                    "Location permission denied. Please allow location access.";

            } else if (error.code === 2) {

                statusText.innerText =
                    "Your location is unavailable. Please try again.";

            } else if (error.code === 3) {

                statusText.innerText =
                    "Location request timed out. Please try again.";

            } else {

                statusText.innerText =
                    "Unable to get your location.";

            }

            locationBtn.disabled = false;

        },

        // LOCATION OPTIONS
        {
            enableHighAccuracy: false,
            timeout: 15000,
            maximumAge: 60000
        }

    );

});


// =====================================
// 5. FIND NEARBY CAFES USING OVERPASS API
// =====================================

async function findNearbyCafes(latitude, longitude) {

    statusText.innerText = "Searching for nearby cafes...";

    // Search radius in metres
    const radius = 3000;

    // Clear previous cafe markers
    cafeLayer.clearLayers();

    // Overpass API query
    const query = `
        [out:json][timeout:25];

        nwr["amenity"="cafe"]
        (around:${radius},${latitude},${longitude});

        out center;
    `;

    // Alternative Overpass servers
    const servers = [
        "https://overpass.private.coffee/api/interpreter",
        "https://overpass-api.de/api/interpreter",
        "https://overpass.kumi.systems/api/interpreter"
    ];

    let data = null;
    let lastError = null;

    // Try each server until one works
    for (const server of servers) {

        const controller = new AbortController();

        const timeoutId = setTimeout(
            function () {
                controller.abort();
            },
            35000
        );

        try {

            statusText.innerText =
                "Searching nearby cafes...";

            console.log("Trying Overpass server:", server);

            const response = await fetch(server, {

                method: "POST",

                headers: {
                    "Content-Type":
                        "application/x-www-form-urlencoded"
                },

                body: new URLSearchParams({
                    data: query
                }),

                signal: controller.signal

            });

            const responseText = await response.text();

            console.log("Server status:", response.status);

            // Check HTTP error
            if (!response.ok) {

                throw new Error(
                    "Server returned HTTP " + response.status
                );

            }

            // Convert response into JSON
            try {

                data = JSON.parse(responseText);

            } catch (error) {

                throw new Error(
                    "Server returned HTML/XML instead of JSON."
                );

            }

            // Validate response structure
            if (!data || !Array.isArray(data.elements)) {

                throw new Error(
                    "Invalid cafe data received from server."
                );

            }

            console.log("Successful server:", server);

            // Stop trying other servers
            break;

        } catch (error) {

            lastError = error;

            console.warn(
                "Server failed:", server, error.message
            );

        } finally {

            clearTimeout(timeoutId);

        }

    }


    // =====================================
    // 6. HANDLE SERVER FAILURE
    // =====================================

    if (!data) {

        console.error(
            "All Overpass servers failed:",
            lastError
        );

        statusText.innerText =
            "Cafe search is temporarily unavailable. Please try again later.";

        return;

    }


    // =====================================
    // 7. DISPLAY NEARBY CAFES
    // =====================================

    const cafes = data.elements;

    console.log("Nearby cafes:", cafes);

    // If no cafes are found
    if (cafes.length === 0) {

        statusText.innerText =
            "No cafes found within 3 km. Try increasing the search radius.";

        return;

    }

    let displayedCount = 0;

    cafes.forEach(function (cafe) {

        // Get cafe coordinates
        const cafeLat = cafe.lat ?? cafe.center?.lat;
        const cafeLon = cafe.lon ?? cafe.center?.lon;

        // Skip cafes without coordinates
        if (cafeLat == null || cafeLon == null) {
            return;
        }

        // Get cafe name
        const cafeName =
            cafe.tags?.name || "Unnamed Cafe";

        // Calculate distance
        const distance = calculateDistance(
            latitude,
            longitude,
            cafeLat,
            cafeLon
        );

        // Create cafe marker
        const marker = L.marker(
            [cafeLat, cafeLon]
        );

        // Create popup safely
        const popupContent = document.createElement("div");

        const heading = document.createElement("strong");

        heading.textContent = "☕ " + cafeName;

        const distanceText = document.createElement("p");

        distanceText.textContent =
            "Distance: " + distance.toFixed(2) + " km";

        popupContent.appendChild(heading);
        popupContent.appendChild(distanceText);

        marker.bindPopup(popupContent);

        // Add marker to cafe layer
        marker.addTo(cafeLayer);

        displayedCount++;

    });

    // Final status
    statusText.innerText =
        displayedCount + " cafes found within 3 km!";

}


// =====================================
// 8. CALCULATE DISTANCE BETWEEN LOCATIONS
// =====================================

function calculateDistance(lat1, lon1, lat2, lon2) {

    const R = 6371;

    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;

    const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(lat1 * Math.PI / 180) *
        Math.cos(lat2 * Math.PI / 180) *
        Math.sin(dLon / 2) * Math.sin(dLon / 2);

    const c = 2 * Math.atan2(
        Math.sqrt(a),
        Math.sqrt(1 - a)
    );

    return R * c;

}
