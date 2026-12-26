// src/firebase.js - Main Firebase initialization file
import { initializeApp, getApps, getApp } from "firebase/app";
import { initializeAuth, getAuth, getReactNativePersistence } from "firebase/auth";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { initializeFirestore, getFirestore } from "firebase/firestore";
import { getStorage } from "firebase/storage";

// Firebase project configuration
const firebaseConfig = {
  apiKey: "AIzaSyADQPuW3n7VpxI6jcMyMMj3QPQha8nhVKg",
  authDomain: "flood-c256c.firebaseapp.com",
  projectId: "flood-c256c",
  storageBucket: "flood-c256c.firebasestorage.app",
  messagingSenderId: "104158434227",
  appId: "1:104158434227:web:25fd3d21a812042f21b1c6",
  measurementId: "G-1LEW8994BW"
};

// Initialize Firebase app (safe across Fast Refresh reloads)
const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();

// 🔐 Authentication with Persistence (safe across Fast Refresh reloads)
let authInstance;
try {
  authInstance = initializeAuth(app, {
    persistence: getReactNativePersistence(AsyncStorage)
  });
} catch {
  authInstance = getAuth(app);
}
export const auth = authInstance;

// 📦 Firestore Database (force long polling for React Native / Expo Go stability)
let dbInstance;
try {
  dbInstance = initializeFirestore(app, {
    experimentalForceLongPolling: true
  });
} catch {
  dbInstance = getFirestore(app);
}
export const db = dbInstance;

// ☁️ Storage
export const storage = getStorage(app);

export default app;
