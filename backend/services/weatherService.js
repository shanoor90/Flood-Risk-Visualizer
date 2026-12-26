const axios = require('axios');

class WeatherService {
    constructor() {
        this.baseUrl = 'https://api.open-meteo.com/v1/forecast';
        this.cache = {}; // Cache map by location keys
        this.inFlight = {}; // Deduplicate concurrent requests per location
        this.CACHE_DURATION = 5 * 60 * 1000; // 5 minutes
    }

    async getWeatherData(lat, lon) {
        const parsedLat = parseFloat(lat);
        const parsedLon = parseFloat(lon);
        const cacheKey = `${parsedLat.toFixed(2)},${parsedLon.toFixed(2)}`;
        const now = Date.now();

        // Check Cache Specific to Location
        if (this.cache[cacheKey] && (now - this.cache[cacheKey].timestamp < this.CACHE_DURATION)) {
            console.log("Serving Weather from Cache for", cacheKey);
            return this.cache[cacheKey].data;
        }

        // Share in-flight request if one is already pending for this location
        if (this.inFlight[cacheKey]) {
            return this.inFlight[cacheKey];
        }

        const requestPromise = (async () => {
            try {
                // Using Open-Meteo (No API key required for non-commercial use)
                // 4s timeout to fail fast and serve stale cache or mock data
                const response = await axios.get(this.baseUrl, {
                    params: {
                        latitude: parsedLat,
                        longitude: parsedLon,
                        current: 'temperature_2m,relative_humidity_2m,rain,wind_speed_10m',
                        daily: 'precipitation_sum',
                        timezone: 'auto'
                    },
                    timeout: 4000
                });

                const elevation = Number(response.data.elevation) || 10;
                const current = response.data.current || {};

                const daily = response.data.daily;
                const dailyRain = Array.isArray(daily?.precipitation_sum)
                    ? daily.precipitation_sum.map(val => Number(val) || 0)
                    : [];
                const totalRain = parseFloat(dailyRain.reduce((sum, val) => sum + val, 0).toFixed(1));
                const rainfall = parseFloat((Number(current.rain) || 0).toFixed(1));
                const stormIntensity = Math.round(Math.min(100, (Number(current.wind_speed_10m) || 0) * 2));
                const dynamicWaterLevel = parseFloat((0.2 + (totalRain / 40)).toFixed(2));

                const weatherData = {
                    temp: current.temperature_2m ?? 0,
                    humidity: Number(current.relative_humidity_2m) || 0,
                    rainfall,
                    stormIntensity,
                    waterLevel: Math.max(0, dynamicWaterLevel),
                    elevation,
                    time: current.time || new Date().toISOString(),
                    forecast: dailyRain,
                    totalRain
                };

                // Update Cache
                this.cache[cacheKey] = { data: weatherData, timestamp: Date.now() };

                console.log("Weather Data Fetched:", weatherData);
                return weatherData;
            } catch (error) {
                console.error("Error fetching weather data (using fallback):", error.message);
                // Prefer stale cached data over mock data if available
                if (this.cache[cacheKey]?.data) {
                    console.log("Serving stale weather cache for", cacheKey);
                    return this.cache[cacheKey].data;
                }
                return this.getMockData();
            } finally {
                delete this.inFlight[cacheKey];
            }
        })();

        this.inFlight[cacheKey] = requestPromise;
        return requestPromise;
    }

    calculateRiskScore(data = {}) {
        const rainInput = Number(data.totalRain ?? data.rainfall) || 0;
        const storm = Number(data.stormIntensity) || 0;
        const hum = Number(data.humidity) || 0;
        const water = Number(data.waterLevel) || 0;
        const elev = Number(data.elevation) || 10;
        const time = data.time || new Date().toISOString();

        // Equation: Risk Score = (Rainfall × 0.5) + (Storm × 0.3) + (Humidity × 0.2)
        const rawScore = (rainInput * 0.5) + (storm * 0.3) + (hum * 0.2);
        const score = Number.isFinite(rawScore) ? rawScore : 0;

        let level = 'LOW';
        let color = '#16a34a';

        if (score > 80) {
            level = 'SEVERE';
            color = '#dc2626';
        } else if (score > 55) {
            level = 'HIGH';
            color = '#ea580c';
        } else if (score > 30) {
            level = 'MODERATE';
            color = '#ca8a04';
        }

        // --- Severe Override Logic ---

        // 1. Water Level Override
        if (water > 2.0) {
            level = 'SEVERE';
            color = '#dc2626';
        }

        // 2. Elevation Awareness Override
        // Logic: If (Rain > 50mm) AND (Elevation is Low < 10m), then (Status = Severe).
        if (rainInput > 50 && elev < 10) {
            level = 'SEVERE';
            color = '#dc2626';
            console.log("Severe Risk Triggered: High Rain + Low Elevation");
        }

        return { score: score.toFixed(2), level, color, lastUpdated: time };
    }

    getMockData() {
        const forecast = [10, 5, 0, 20, 45, 12, 5];
        return {
            temp: 28.5,
            humidity: 78,
            rainfall: 12,
            stormIntensity: 45,
            waterLevel: 1.2,
            elevation: 10,
            time: new Date().toISOString(),
            forecast,
            totalRain: forecast.reduce((sum, val) => sum + val, 0)
        };
    }
}

module.exports = new WeatherService();
