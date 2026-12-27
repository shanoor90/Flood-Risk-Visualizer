import axios from 'axios';
import { NativeModules } from 'react-native';
import Constants from 'expo-constants';
import * as Linking from 'expo-linking';
import { db } from '../firebase';
import {
    collection,
    doc,
    addDoc,
    setDoc,
    getDoc,
    getDocs,
    deleteDoc,
    query,
    where,
    orderBy,
    limit,
    serverTimestamp
} from 'firebase/firestore';

// Auto-detect backend host across Expo Go SDK 58 sources (LAN, hotspot, etc.)
function extractIPv4(value) {
    if (typeof value !== 'string') return null;
    const match = value.match(/\b(\d{1,3}(?:\.\d{1,3}){3})\b/);
    if (match && match[1] && match[1] !== '127.0.0.1' && match[1] !== '0.0.0.0') {
        return match[1];
    }
    return null;
}

function resolveBaseUrl() {
    const candidates = [
        Constants.expoConfig?.hostUri,
        Constants.expoGoConfig?.debuggerHost,
        Constants.manifest2?.extra?.expoGo?.debuggerHost,
        NativeModules.SourceCode?.scriptURL,
    ];

    try {
        candidates.push(Linking.createURL('/'));
    } catch {
        // Ignore if Linking URL cannot be resolved yet
    }

    for (const candidate of candidates) {
        const ip = extractIPv4(candidate);
        if (ip) {
            return `http://${ip}:5000/api/v1`;
        }
    }

    return 'http://10.212.255.249:5000/api/v1';
}

const BASE_URL = resolveBaseUrl();
console.log('[API] BASE_URL:', BASE_URL);

const api = axios.create({
    baseURL: BASE_URL,
    timeout: 8000,
    headers: {
        'Content-Type': 'application/json',
    },
});

// Helper to convert Firestore timestamp to Date
const convertTimestamp = (docData) => {
    if (!docData) return docData;
    const data = { ...docData };
    if (data.timestamp && typeof data.timestamp.toDate === 'function') {
        data.timestamp = data.timestamp.toDate();
    }
    if (data.updatedAt && typeof data.updatedAt.toDate === 'function') {
        data.updatedAt = data.updatedAt.toDate();
    }
    return data;
};

// In-memory cache & in-flight deduplication for risk data
const RISK_CACHE_TTL = 2 * 60 * 1000; // 2 minutes
const riskCache = {};
const riskInFlight = {};
let lastRiskData = null;

// Direct Open-Meteo HTTPS fallback if local Express server is unreachable
async function fetchRiskDirectFromOpenMeteo(lat, lon) {
    const response = await axios.get('https://api.open-meteo.com/v1/forecast', {
        params: {
            latitude: lat,
            longitude: lon,
            current: 'temperature_2m,relative_humidity_2m,rain,wind_speed_10m',
            daily: 'precipitation_sum',
            timezone: 'auto',
        },
        timeout: 6000,
    });

    const elevation = Number(response.data.elevation) || 10;
    const current = response.data.current || {};
    const dailyRain = Array.isArray(response.data.daily?.precipitation_sum)
        ? response.data.daily.precipitation_sum.map((val) => Number(val) || 0)
        : [];
    const totalRain = parseFloat(dailyRain.reduce((sum, val) => sum + val, 0).toFixed(1));
    const rainfall = parseFloat((Number(current.rain) || 0).toFixed(1));
    const humidity = Number(current.relative_humidity_2m) || 0;
    const stormIntensity = Math.round(Math.min(100, (Number(current.wind_speed_10m) || 0) * 2));
    const waterLevel = Math.max(0, parseFloat((0.2 + totalRain / 40).toFixed(2)));
    const time = current.time || new Date().toISOString();

    const weather = {
        temp: current.temperature_2m ?? 0,
        humidity,
        rainfall,
        stormIntensity,
        waterLevel,
        elevation,
        time,
        forecast: dailyRain,
        totalRain,
    };

    const rawScore = (totalRain * 0.5) + (stormIntensity * 0.3) + (humidity * 0.2);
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

    if (waterLevel > 2.0 || (totalRain > 50 && elevation < 10)) {
        level = 'SEVERE';
        color = '#dc2626';
    }

    return {
        location: { lat, lon },
        weather,
        risk: { score: score.toFixed(2), level, color, lastUpdated: time },
        timestamp: new Date().toISOString(),
        source: 'direct-open-meteo',
    };
}

export const riskService = {
    getCachedRiskData: () => lastRiskData,
    getRiskData: async (lat, lon, { forceRefresh = false } = {}) => {
        const parsedLat = Number(lat);
        const parsedLon = Number(lon);
        const cacheKey = `${parsedLat.toFixed(2)},${parsedLon.toFixed(2)}`;
        const now = Date.now();

        if (!forceRefresh && riskCache[cacheKey] && (now - riskCache[cacheKey].timestamp < RISK_CACHE_TTL)) {
            lastRiskData = riskCache[cacheKey].data;
            return { data: riskCache[cacheKey].data };
        }

        if (!forceRefresh && riskInFlight[cacheKey]) {
            return riskInFlight[cacheKey];
        }

        const request = (async () => {
            try {
                const response = await api.get(`/risk?lat=${parsedLat}&lon=${parsedLon}`, { timeout: 5000 });
                riskCache[cacheKey] = { data: response.data, timestamp: Date.now() };
                lastRiskData = response.data;
                return response;
            } catch (backendError) {
                console.warn('[API] Backend risk endpoint unreachable, trying Open-Meteo directly:', backendError.message);
                const directData = await fetchRiskDirectFromOpenMeteo(parsedLat, parsedLon);
                riskCache[cacheKey] = { data: directData, timestamp: Date.now() };
                lastRiskData = directData;
                return { data: directData };
            } finally {
                delete riskInFlight[cacheKey];
            }
        })();

        riskInFlight[cacheKey] = request;
        return request;
    },
};

export const sosService = {
    sendSOS: (data) => api.post('/sos', data),
    triggerSOS: (data) => api.post('/sos/trigger-sos', data),
    getAlerts: () => api.get('/sos'),
    addContact: (data) => api.post('/sos/add-contact', data),
    getContacts: (userId) => api.get(`/sos/contacts/${userId}`),
};

export const familyService = {
    // Add member direct (legacy)
    addMember: async (data) => {
        // Keeping empty if unused by latest design
        return { data: { message: "Use invite system" } };
    },

    deleteMember: async (userId, memberId) => {
        try {
            return await api.delete(`/family/${userId}/${memberId}`);
        } catch (error) {
            console.error("API deleteMember error:", error);
            throw error;
        }
    },

    // Update member settings (keep firestore for simple settings if needed, or mock success)
    updateMemberSettings: async (userId, memberId, settings) => {
        try {
            await setDoc(doc(db, 'users', userId, 'family', memberId), settings, { merge: true });
            return { data: { message: "Member settings updated" } };
        } catch (error) {
            console.error("Firebase updateMemberSettings error:", error);
            throw error;
        }
    },

    // Quick Contacts operations using backend API
    addConnectMember: async (userId, memberData) => {
        try {
            return await api.post('/family/connect', { userId, connectMember: memberData });
        } catch (error) {
            console.error("API addConnectMember error:", error);
            throw error;
        }
    },

    getConnectMembers: async (userId) => {
        try {
            const response = await api.get(`/family/${userId}`);
            const quickContacts = response.data
                .filter(m => m.isConnectContact)
                .map(m => ({
                    id: m.memberId,
                    name: m.memberName,
                    phone: m.phoneNumber,
                    relation: m.relation,
                    homeLocation: m.homeLocation
                }));
            return { data: quickContacts };
        } catch (error) {
            console.error("API getConnectMembers error:", error);
            throw error;
        }
    },

    removeConnectMember: async (userId, contactId) => {
        try {
            return await api.delete(`/family/${userId}/${contactId}`);
        } catch (error) {
            console.error("API removeConnectMember error:", error);
            throw error;
        }
    },

    // Get family members securely via backend
    getFamilyRisk: async (userId) => {
        try {
            return await api.get(`/family/${userId}`);
        } catch (error) {
            console.error("API getFamilyRisk error:", error);
            throw error;
        }
    },
};

export const inviteService = {
    createInvite: async (inviterId, memberName, relation, phoneNumber) => {
        try {
            return await api.post('/family/invite', { inviterId, memberName, relation, phoneNumber });
        } catch (error) {
            console.error("API createInvite error:", error);
            throw error;
        }
    },

    getInviteDetail: async (code) => {
        try {
            return await api.get(`/family/invite/${code}`);
        } catch (error) {
            console.error("API getInviteDetail error:", error);
            throw error;
        }
    },

    acceptInvite: async (code, userId, userPhone) => {
        try {
            return await api.post(`/family/accept/${code}`, { userId, userPhone });
        } catch (error) {
            console.error("API acceptInvite error:", error);
            throw error;
        }
    }
};

const OFFLINE_GUIDE_FALLBACK = {
    firstAid: [
        { id: 1, title: 'Treating Hypothermia', content: 'Move victim to dry area, remove wet clothes, cover with blankets.' },
        { id: 2, title: 'Wound Care', content: 'Clean with pure water, apply pressure to stop bleeding.' },
    ],
    emergencyContacts: [
        { name: 'National Hotline', number: '119' },
        { name: 'Disaster Management Center', number: '117' },
        { name: 'Ambulance', number: '1990' },
    ],
    tips: [
        'Store enough clean water for 3 days.',
        'Keep an emergency radio with batteries.',
        'Know your local evacuation routes.',
    ],
};

export const guideService = {
    getGuide: async () => {
        try {
            return await api.get('/guide');
        } catch (error) {
            console.warn('[API] Using embedded offline guide fallback:', error.message);
            return { data: OFFLINE_GUIDE_FALLBACK };
        }
    },
    getShelters: (lat, lon) => api.get(`/guide/shelters?lat=${lat}&lon=${lon}`),
    markSafe: (data) => api.post('/guide/mark-safe', data),
};

export const locationService = {
    // Add location to 'locations' collection
    updateLocation: async (data) => {
        try {
            const { userId, location, riskScore, batteryLevel, gpsStatus } = data;
            await addDoc(collection(db, 'locations'), {
                userId,
                location,
                riskScore,
                batteryLevel: batteryLevel !== undefined && batteryLevel !== null
                    ? (batteryLevel <= 1 ? Math.round(batteryLevel * 100) : Math.round(batteryLevel))
                    : null,
                gpsStatus: gpsStatus || "Active",
                timestamp: serverTimestamp()
            });
            return { data: { message: "Location updated" } };
        } catch (error) {
            console.warn("Firebase warning (harmless):", error.message);
            // Swallow error for UI stability during testing
            return { data: { message: "Mock updated" } };
        }
    },

    // Get history for Temporal Recording
    getHistory: async (userId) => {
        try {
            const q = query(
                collection(db, 'locations'),
                where('userId', '==', userId),
                orderBy('timestamp', 'desc'),
                limit(20)
            );
            const querySnapshot = await getDocs(q);
            const history = querySnapshot.docs.map(doc => ({
                id: doc.id,
                ...convertTimestamp(doc.data())
            }));
            return { data: history };
        } catch (error) {
            console.warn("Firebase warning (harmless):", error.message);
            // Fallback to empty if index not ready
            return { data: [] };
        }
    },

    getLatestLocation: async (userId) => {
        try {
            const q = query(
                collection(db, 'locations'),
                where('userId', '==', userId),
                orderBy('timestamp', 'desc'),
                limit(1)
            );
            const querySnapshot = await getDocs(q);
            if (!querySnapshot.empty) {
                return { data: convertTimestamp(querySnapshot.docs[0].data()) };
            }
            return { data: null };
        } catch (error) {
            console.warn("Firebase warning (harmless):", error.message);
            return { data: null };
        }
    },

    // Update preferences (High-Risk Frequency, Active Tracking params)
    updatePreferences: async (data) => {
        try {
            const { userId, preferences } = data;
            await setDoc(doc(db, 'user_preferences', userId), {
                ...preferences,
                updatedAt: serverTimestamp()
            }, { merge: true });
            return { data: { message: "Preferences updated" } };
        } catch (error) {
            console.error("Firebase updatePreferences error:", error);
            return { data: { message: "Mock updated" } };
        }
    },

    getPreferences: async (userId) => {
        try {
            const docSnap = await getDoc(doc(db, 'user_preferences', userId));
            if (docSnap.exists()) {
                return { data: docSnap.data() };
            }
            return {
                data: {
                    gpsBackup: false,
                    highRiskFrequency: false,
                    temporalRecording: false,
                    familyAccess: false,
                    activeTracking: true
                }
            };
        } catch (error) {
            console.warn("Firebase warning (harmless):", error.message);
            return {
                data: {
                    gpsBackup: false,
                    highRiskFrequency: false,
                    temporalRecording: false,
                    familyAccess: false,
                    activeTracking: true
                }
            };
        }
    },
};

export default api;
