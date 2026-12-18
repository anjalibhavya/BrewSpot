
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

const cafeLayer = L.layerGroup().addTo(map);


// =====================================
// 4. BUTTON CLICK EVENT
// =====================================

locationBtn.addEventListener("click", function () {

    statusText.innerText = "Finding your location...";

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

            map.setView([latitude, longitude], 15);

            if (userMarker) {
                map.removeLayer(userMarker);
            }

            userMarker = L.marker(
                [latitude, longitude]
            ).addTo(map);

            userMarker.bindPopup("You are here!").openPopup();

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

    const radius = 3000;

    cafeLayer.clearLayers();

    const query = `
        [out:json][timeout:25];
        nwr["amenity"="cafe"]
        (around:${radius},${latitude},${longitude});
        out center;
    `;

    // Overpass backup servers
    const servers = [
        "https://overpass-api.de/api/interpreter",
        "https://overpass.kumi.systems/api/interpreter",
        "https://overpass.private.coffee/api/interpreter"
    ];

    let data = null;
    let lastError = null;

    // Try each server one by one
    for (const server of servers) {

        const controller = new AbortController();

        const timeoutId = setTimeout(() => {
            controller.abort();
        }, 60000);

        try {

            statusText.innerText =
                "Connecting to cafe search server...";

            console.log("Trying server:", server);

            const response = await fetch(server, {

                method: "POST",

                headers: {
                    "Content-Type": "application/x-www-form-urlencoded",
                    "Accept": "application/json"
                },

                body: new URLSearchParams({
                    data: query
                }),

                signal: controller.signal

            });

            // Check server response
            if (!response.ok) {
                throw new Error(
                    "HTTP error: " + response.status
                );
            }

            const responseText = await response.text();

            // Convert response into JSON
            try {
                data = JSON.parse(responseText);
            } catch {
                throw new Error(
                    "Server did not return valid JSON."
                );
            }

            // Validate received data
            if (!data || !Array.isArray(data.elements)) {
                throw new Error(
                    "Invalid cafe data received."
                );
            }

            console.log("Server connected successfully:", server);

            break;

        } catch (error) {

            lastError = error;

            console.warn(
                "Server failed:", server, error.message
            );

            data = null;

        } finally {

            clearTimeout(timeoutId);

        }

    }


    // =====================================
    // 6. HANDLE SERVER FAILURE
    // =====================================

    if (!data) {

        console.error("All servers failed:", lastError);

        statusText.innerText =
            "Cafe search is temporarily unavailable. Please try again later.";

        return;

    }


    // =====================================
    // 7. DISPLAY NEARBY CAFES
    // =====================================

    const cafes = data.elements;

    console.log("Nearby cafes:", cafes);

    if (cafes.length === 0) {

        statusText.innerText =
            "No cafes found within 3 km. Try increasing the search radius.";

        return;

    }

    let displayedCount = 0;

    cafes.forEach(function (cafe) {

        const cafeLat = cafe.lat ?? cafe.center?.lat;
        const cafeLon = cafe.lon ?? cafe.center?.lon;

        if (cafeLat == null || cafeLon == null) {
            return;
        }

        const cafeName =
            cafe.tags?.name || "Unnamed Cafe";

        const distance = calculateDistance(
            latitude,
            longitude,
            cafeLat,
            cafeLon
        );

        const marker = L.marker(
            [cafeLat, cafeLon]
        );

        const popupContent = document.createElement("div");

        const heading = document.createElement("strong");

        heading.textContent = "☕ " + cafeName;

        const distanceText = document.createElement("p");

        distanceText.textContent =
            "Distance: " + distance.toFixed(2) + " km";

        popupContent.appendChild(heading);
        popupContent.appendChild(distanceText);

        marker.bindPopup(popupContent);

        marker.addTo(cafeLayer);

        displayedCount++;

    });

    statusText.innerText =
        displayedCount > 0
            ? displayedCount + " cafes found within 3 km!"
            : "No cafes with valid locations were found.";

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
