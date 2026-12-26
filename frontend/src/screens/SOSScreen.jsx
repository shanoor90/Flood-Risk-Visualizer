import React, { useState } from 'react';
import { StyleSheet, View, Text, TouchableOpacity, ScrollView, Alert, Linking } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import * as Battery from 'expo-battery';
import { sosService } from '../services/api';
import { dataService } from '../services/dataService';
import { authService } from '../services/authService';

const DEFAULT_COORDS = { lat: 6.9271, lon: 79.8612 };

async function getQuickLocation() {
    try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== 'granted') return DEFAULT_COORDS;

        const lastKnown = await Location.getLastKnownPositionAsync({});
        if (lastKnown?.coords) {
            return { lat: lastKnown.coords.latitude, lon: lastKnown.coords.longitude };
        }

        let timerId;
        const timeoutPromise = new Promise((_, reject) => {
            timerId = setTimeout(() => reject(new Error('Location timeout')), 3000);
        });
        const loc = await Promise.race([
            Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
            timeoutPromise
        ]);
        clearTimeout(timerId);
        return { lat: loc.coords.latitude, lon: loc.coords.longitude };
    } catch {
        return DEFAULT_COORDS;
    }
}

export default function SOSScreen({ navigation }) {
    const [loading, setLoading] = useState(false);

    const handleTriggerSOS = async () => {
        setLoading(true);
        try {
            const user = authService.getCurrentUser();
            if (!user) {
                Alert.alert("Error", "You must be logged in to trigger SOS.");
                return;
            }

            const [location, rawBattery] = await Promise.all([
                getQuickLocation(),
                Battery.getBatteryLevelAsync().catch(() => null),
            ]);
            const batteryLevel = rawBattery !== null && rawBattery >= 0 ? Math.round(rawBattery * 100) : 'N/A';

            await sosService.triggerSOS({
                userId: user.uid,
                location,
                batteryLevel
            });

            // Also save to Firestore (non-blocking if rules restrict writes)
            dataService.saveSOSAlert({
                userId: user.uid,
                location,
                batteryLevel,
                status: 'active'
            }).catch((e) => console.warn("Firestore SOS backup skipped:", e.message));

            Alert.alert("SOS Triggered", "Emergency contacts have been notified.");
        } catch (error) {
            Alert.alert("SOS Error", error.message);
        } finally {
            setLoading(false);
        }
    };

    return (
        <SafeAreaView style={styles.safeArea}>
            <View style={styles.header}>
                <TouchableOpacity onPress={() => navigation.goBack()}>
                    <MaterialCommunityIcons name="chevron-left" size={32} color="#1e3a8a" />
                </TouchableOpacity>
                <Text style={styles.headerTitle}>Emergency SOS</Text>
                <View style={{ width: 32 }} />
            </View>

            <ScrollView contentContainerStyle={styles.container}>
                <View style={styles.content}>
                    <MaterialCommunityIcons name="alert-decagram" size={100} color="#ef4444" />
                    <Text style={styles.title}>Emergency Assistance</Text>
                    <Text style={styles.desc}>
                        Press the button below to notify your emergency contacts and local authorities with your current location.
                    </Text>

                    <TouchableOpacity 
                        style={[styles.sosButton, loading && styles.disabled]} 
                        onPress={handleTriggerSOS}
                        disabled={loading}
                    >
                        <Text style={styles.sosText}>{loading ? "SENDING..." : "TRIGGER SOS"}</Text>
                    </TouchableOpacity>

                    <View style={styles.secondaryActions}>
                        <TouchableOpacity 
                            style={[styles.actionButton, { backgroundColor: '#3b82f6' }]} 
                            onPress={() => Linking.openURL('tel:0778644924')}
                        >
                            <MaterialCommunityIcons name="phone" size={24} color="#fff" />
                            <Text style={styles.actionButtonText}>Call Emergency</Text>
                        </TouchableOpacity>
                    </View>
                </View>

                <View style={styles.infoBox}>
                    <Text style={styles.infoTitle}>What happens when you trigger SOS?</Text>
                    <Text style={styles.infoText}>• Your real-time location is shared with family members.</Text>
                    <Text style={styles.infoText}>• Emergency services receive a high-priority alert.</Text>
                    <Text style={styles.infoText}>• SMS notifications are sent to your verified contacts.</Text>
                </View>
            </ScrollView>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: '#fff' },
    header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16 },
    headerTitle: { fontSize: 20, fontWeight: 'bold', color: '#1e3a8a' },
    container: { padding: 20 },
    content: { alignItems: 'center', marginVertical: 40 },
    title: { fontSize: 24, fontWeight: 'bold', color: '#1e3a8a', marginTop: 16 },
    desc: { fontSize: 16, color: '#64748b', textAlign: 'center', marginTop: 12, lineHeight: 24 },
    sosButton: { 
        backgroundColor: '#ef4444', 
        width: 200, 
        height: 200, 
        borderRadius: 100, 
        justifyContent: 'center', 
        alignItems: 'center',
        marginTop: 40,
        elevation: 8,
        shadowColor: '#ef4444',
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: 0.3,
        shadowRadius: 15,
    },
    sosText: { color: '#fff', fontSize: 22, fontWeight: 'bold' },
    disabled: { opacity: 0.6 },
    secondaryActions: {
        flexDirection: 'row',
        gap: 12,
        marginTop: 24,
        width: '100%',
        justifyContent: 'center',
    },
    actionButton: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 12,
        paddingHorizontal: 16,
        borderRadius: 12,
        gap: 8,
        elevation: 2,
    },
    actionButtonText: {
        color: '#fff',
        fontWeight: 'bold',
        fontSize: 14,
    },
    infoBox: { backgroundColor: '#fef2f2', padding: 20, borderRadius: 16, marginTop: 20 },
    infoTitle: { fontSize: 16, fontWeight: 'bold', color: '#b91c1c', marginBottom: 10 },
    infoText: { fontSize: 14, color: '#dc2626', marginBottom: 6 },
});
