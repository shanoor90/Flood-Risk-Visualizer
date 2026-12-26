const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');
require('dotenv').config();

// Import Firebase (will log error if key is missing, but server will start)
const { db } = require('./config/firebaseConfig');

const app = express();
const PORT = process.env.PORT || 5000;

// Middleware
app.use(cors());
app.use(bodyParser.json());

// Routes
const riskRoutes = require('./routes/riskRoutes');
const sosRoutes = require('./routes/sosRoutes');
const familyRoutes = require('./routes/familyRoutes');
const locationRoutes = require('./routes/locationRoutes');
const guideRoutes = require('./routes/guideRoutes');

app.use('/api/v1/risk', riskRoutes);
app.use('/api/v1/sos', sosRoutes);
app.use('/api/v1/family', familyRoutes);
app.use('/api/v1/location', locationRoutes);
app.use('/api/v1/guide', guideRoutes);

app.get('/', (req, res) => {
    res.send('Flood Risk Visualizer Backend is Running with 5 Core Features!');
});

// Deprecated example API - keeping for reference if needed
app.get('/api/floods', async (req, res) => {
    try {
        if (!db) throw new Error("Database not initialized");
        const snapshot = await db.collection('floods').get();
        const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        res.json(data);
    } catch (error) {
        res.status(500).json({ error: error.message, hint: "Check if serviceAccountKey.json is valid" });
    }
});

// Helper to pick a non-internal IPv4 address (preferring Wi-Fi)
function getLocalIPv4() {
    const interfaces = require('os').networkInterfaces();
    const wifi = (interfaces['Wi-Fi'] || []).find(iface => iface.family === 'IPv4' && !iface.internal);
    if (wifi) return wifi.address;
    for (const addrs of Object.values(interfaces)) {
        const ipv4 = (addrs || []).find(iface => iface.family === 'IPv4' && !iface.internal);
        if (ipv4) return ipv4.address;
    }
    return 'YOUR_IP';
}

// Start Server
app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server is running on port ${PORT}`);
    console.log(`Network Access: http://${getLocalIPv4()}:${PORT}`);
});
