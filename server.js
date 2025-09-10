const express = require('express');
const bodyParser = require('body-parser');
const cors = require('cors');
const fs = require('fs');
const app = express();
const port = process.env.PORT || 3000;


// Middleware
app.use(bodyParser.json());
app.use(cors());

// Function to read CSV and convert it to JSON
function readCSV(filePath) {
    if (!fs.existsSync(filePath)) return [];
    const data = fs.readFileSync(filePath, 'utf8').split('\n');
    const headers = data[0].split(',');
    const rows = data.slice(1).filter(row => row.trim() !== ''); // Remove empty rows

    return rows.map(row => {
        const values = row.split(',');
        return headers.reduce((obj, header, index) => {
            obj[header.trim()] = values[index]?.trim() || '';
            return obj;
        }, {});
    });
}

// Function to write updated data back to a CSV file
function writeCSV(filePath, data, headers) {
    const csvData = [headers.join(','), ...data.map(row => headers.map(header => row[header]).join(','))].join('\n');
    fs.writeFileSync(filePath, csvData);
}

// --------------------
// Donor and Recipient Endpoints (unchanged)
// --------------------

// POST route for receiving donor data
app.post('/donor', (req, res) => {
    try {
        const donorData = req.body;
        console.log("Received donor data:", donorData);

        if (!donorData.restaurantName || !donorData.foodType || !donorData.quantity || !donorData.location || !donorData.expirationDate || !donorData.priority || !donorData.contactInfo) {
            return res.status(400).json({ success: false, message: 'Missing required donor fields' });
        }

        let donors = readCSV('donor_data.csv');
        donors.push(donorData);

        const donorHeaders = ['restaurantName', 'foodType', 'quantity', 'location', 'expirationDate', 'priority', 'contactInfo'];
        writeCSV('donor_data.csv', donors, donorHeaders);

        res.status(200).json({ success: true, message: 'Donor information submitted successfully!', donor: donorData });
    } catch (error) {
        console.error('Error in /donor route:', error);
        res.status(500).json({ success: false, message: `Error: ${error.message}` });
    }
});

// POST route for receiving recipient data
app.post('/recipient', (req, res) => {
    try {
        const recipientData = req.body;
        console.log("Received recipient data:", recipientData);

        if (!recipientData.organizationName || !recipientData.foodType || !recipientData.recipientLocation || !recipientData.maxCapacity || !recipientData.urgency || !recipientData.contactInfo) {
            return res.status(400).json({ success: false, message: 'Missing required recipient fields' });
        }

        let recipients = readCSV('recipient_data.csv');
        recipients.push(recipientData);

        const recipientHeaders = ['organizationName', 'foodType', 'recipientLocation', 'maxCapacity', 'urgency', 'contactInfo'];
        writeCSV('recipient_data.csv', recipients, recipientHeaders);

        res.status(200).json({ success: true, message: 'Recipient information submitted successfully!', recipient: recipientData });
    } catch (error) {
        console.error('Error in /recipient route:', error);
        res.status(500).json({ success: false, message: `Error: ${error.message}` });
    }
});

// --------------------
// Matching Endpoint with Graph Algorithm
// --------------------

// Define a graph for Chennai towns with predefined distances (adjust these values as needed)
const locationGraph = {
    "Adyar":       { "Anna Nagar": 5, "T. Nagar": 7, "Velachery": 3, "Nungambakkam": 4, "Tambaram": 8, "Mylapore": 6, "Porur": 10, "Ambattur": 9, "Perambur": 8 },
    "Anna Nagar":  { "Adyar": 5, "T. Nagar": 2, "Velachery": 6, "Nungambakkam": 4, "Tambaram": 7, "Mylapore": 5, "Porur": 9, "Ambattur": 8, "Perambur": 7 },
    "T. Nagar":    { "Adyar": 7, "Anna Nagar": 2, "Velachery": 8, "Nungambakkam": 6, "Tambaram": 5, "Mylapore": 4, "Porur": 7, "Ambattur": 6, "Perambur": 5 },
    "Velachery":   { "Adyar": 3, "Anna Nagar": 6, "T. Nagar": 8, "Nungambakkam": 5, "Tambaram": 9, "Mylapore": 7, "Porur": 8, "Ambattur": 10, "Perambur": 9 },
    "Nungambakkam":{ "Adyar": 4, "Anna Nagar": 4, "T. Nagar": 6, "Velachery": 5, "Tambaram": 7, "Mylapore": 3, "Porur": 6, "Ambattur": 5, "Perambur": 4 },
    "Tambaram":    { "Adyar": 8, "Anna Nagar": 7, "T. Nagar": 5, "Velachery": 9, "Nungambakkam": 7, "Mylapore": 6, "Porur": 4, "Ambattur": 3, "Perambur": 5 },
    "Mylapore":    { "Adyar": 6, "Anna Nagar": 5, "T. Nagar": 4, "Velachery": 7, "Nungambakkam": 3, "Tambaram": 6, "Porur": 8, "Ambattur": 7, "Perambur": 6 },
    "Porur":       { "Adyar": 10, "Anna Nagar": 9, "T. Nagar": 7, "Velachery": 8, "Nungambakkam": 6, "Tambaram": 4, "Mylapore": 8, "Ambattur": 3, "Perambur": 4 },
    "Ambattur":    { "Adyar": 9, "Anna Nagar": 8, "T. Nagar": 6, "Velachery": 10, "Nungambakkam": 5, "Tambaram": 3, "Mylapore": 7, "Porur": 3, "Perambur": 5 },
    "Perambur":    { "Adyar": 8, "Anna Nagar": 7, "T. Nagar": 5, "Velachery": 9, "Nungambakkam": 4, "Tambaram": 5, "Mylapore": 6, "Porur": 4, "Ambattur": 5 }
};

// Dijkstra’s algorithm to compute the shortest distance between two locations in our graph
function dijkstra(graph, start, end) {
    const distances = {};
    const visited = {};

    // Initialize distances for each node
    for (let node in graph) {
        distances[node] = Infinity;
    }
    distances[start] = 0;

    while (true) {
        let minNode = null;
        // Find the unvisited node with the smallest distance
        for (let node in distances) {
            if (!visited[node] && (minNode === null || distances[node] < distances[minNode])) {
                minNode = node;
            }
        }

        if (minNode === null || minNode === end) break;

        visited[minNode] = true;

        for (let neighbor in graph[minNode]) {
            const alt = distances[minNode] + graph[minNode][neighbor];
            if (alt < distances[neighbor]) {
                distances[neighbor] = alt;
            }
        }
    }

    return distances[end];
}

// POST route for matching donors and recipients using the graph algorithm
app.post('/match', (req, res) => {
    try {
        let donors = readCSV('donor_data.csv');
        let recipients = readCSV('recipient_data.csv');
        const matches = [];

        // For each donor, try to match with the nearest recipient (greedy approach)
        for (let donor of donors) {
            donor.foodType = donor.foodType || '';
            donor.location = donor.location || '';
            donor.quantity = parseInt(donor.quantity, 10);

            // Skip if no available quantity or no food type specified
            if (donor.quantity <= 0 || donor.foodType === '') continue;

            // While this donor still has food available
            while (donor.quantity > 0) {
                let bestCandidate = null;
                let bestDistance = Infinity;
                let bestCandidateIndex = -1;

                // Find the nearest recipient that matches the food type and has capacity
                for (let i = 0; i < recipients.length; i++) {
                    let recipient = recipients[i];
                    recipient.foodType = recipient.foodType || '';
                    recipient.recipientLocation = recipient.recipientLocation || '';
                    recipient.maxCapacity = parseInt(recipient.maxCapacity, 10);

                    // Check if food type matches and the recipient can still accept food
                    if (recipient.foodType.toLowerCase() !== donor.foodType.toLowerCase() || recipient.maxCapacity <= 0) continue;

                    // Compute shortest distance using Dijkstra's algorithm
                    const distance = dijkstra(locationGraph, donor.location, recipient.recipientLocation);
                    if (distance < bestDistance) {
                        bestDistance = distance;
                        bestCandidate = recipient;
                        bestCandidateIndex = i;
                    }
                }

                // If no matching recipient is found, break out of the loop for this donor
                if (bestCandidate === null) break;

                // Transfer as much as possible
                const transferQuantity = Math.min(donor.quantity, bestCandidate.maxCapacity);
                donor.quantity -= transferQuantity;
                bestCandidate.maxCapacity -= transferQuantity;

                matches.push({
                    Donor: donor.restaurantName || 'Anonymous Donor',
                    Recipient: bestCandidate.organizationName,
                    FoodType: donor.foodType,
                    QuantityTransferred: transferQuantity,
                    RecipientLocation: bestCandidate.recipientLocation,
                    DonorContact: donor.contactInfo,
                    RecipientContact: bestCandidate.contactInfo,
                    ExpirationDate: donor.expirationDate,
                    Priority: donor.priority,
                    Distance: bestDistance
                });
            }
        }

        if (matches.length == 0) {
            return res.status(200).json({ success: false, message: 'No matches found' });
        }

        // Save matches to CSV
        const matchesFilePath = 'matches.csv';
        const matchesHeaders = ['Donor', 'FoodType', 'QuantityTransferred', 'Recipient', 'RecipientLocation', 'DonorContact', 'RecipientContact', 'ExpirationDate', 'Priority', 'Distance'];
        writeCSV(matchesFilePath, matches, matchesHeaders);

        res.status(200).json({ success: true, matches });
    } catch (error) {
        console.error('Error in /match route:', error);
        res.status(500).json({ success: false, message: 'An error occurred during matching.' });
    }
});

// Endpoint to fetch match data
app.get('/get-matches', (req, res) => {
    const matchesFilePath = 'matches.csv';

    if (!fs.existsSync(matchesFilePath)) {
        return res.status(404).json({ success: false, message: 'No matches found yet.' });
    }

    const matches = readCSV(matchesFilePath);
    res.status(200).json({ success: true, matches });
});

// Start the server
app.listen(port, () => {
    console.log(`Server is running on http://localhost:${port}`);
});
