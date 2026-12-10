# 🌊 Flood Risk Visualizer

A comprehensive mobile application designed to visualize flood risks, enable rapid emergency SOS alerts, track location history for recovery, and provide offline survival guidance.

Built for environmental safety using **React Native (Expo)** and **Node.js**.

---

## 👥 Project Team

This project was collaboratively developed by a team of four Computer Engineering undergraduates from the **University of Sri Jayewardenepura, Sri Lanka**.

| Index Number | Team Member |
|:---|:---|
| 23/ENG/133 | S. Shanoorzan |
| 23/ENG/132 | B. Shangeeth |
| 23/ENG/139 | K. Tharmeegan |
| 23/ENG/090 | Panchalingam K. |

---

## 🚀 Getting Started

### 1. Prerequisites

Make sure you have the following installed:

- **Node.js** (v18 or higher recommended)
- **npm** or **yarn**
- **Expo Go** app (installed on your iOS or Android device)

### 2. Installation

From the project root directory, run the following command to install dependencies for all components:

```bash
npm run install:all
```

### 3. Running the Application

#### A. Run Full Stack (Recommended)

To start both the backend and frontend simultaneously, use:

```bash
npm run start:all
```

#### B. Run Components Separately

**Backend Server:**

```bash
cd backend
npm run dev
```

**Frontend (Mobile App Bundler):**

```bash
cd frontend
npx expo start --go
```

### 4. Open on Mobile

1. Ensure your computer and mobile device are connected to the same Wi-Fi network.
2. Start the Expo development server.
3. Scan the QR code displayed in your terminal using the Expo Go app on Android or the camera app on iOS.
4. Open the application on your mobile device.

---

## 📂 Project Structure

```text
Flood-Risk-Visualizer/
│
├── backend/
│   └── Node.js & Express server
│
├── frontend/
│   └── React Native (Expo) mobile application
│
└── README.md
```

---

## 🛠 Features Overview

### 1. Flood Risk Visualization

Calculates flood risk using localized weather data from the **Open-Meteo API** and a Sri Lankan risk calculation formula.

**Risk Calculation Formula:**

```text
Risk Score = (Rainfall × 0.5) +
             (Storm Intensity × 0.3) +
             (Humidity × 0.2)
```

**Critical Safety Override:**

- If the water level exceeds **2.0 metres**, the flood risk is automatically classified as **SEVERE**.

The application provides risk classifications:

- LOW
- MODERATE
- HIGH
- SEVERE

### 2. SOS Emergency System

Provides a rapid emergency alert mechanism through:

- One-touch emergency alert broadcasting.
- Automatic capture of GPS coordinates and timestamp.
- Inclusion of the current local flood risk level.
- SMS fallback when the device is offline.

### 3. Family Connection Dashboard

Allows users to stay connected with family members through a Safety Circle.

- Create and manage a Safety Circle.
- Monitor flood risks at the locations of family members.
- Access location-related safety information.

### 4. Last Known Location Tracking

Supports location history and recovery-related tracking.

- Periodic GPS backups to the backend server.
- Maintains last known location information.
- Supports temporal analysis of user paths for recovery mapping.

### 5. Offline Survival Guide

Provides essential emergency information even without an internet connection.

- Embedded medical and emergency directory.
- Access to survival guidance without internet connectivity.
- Supports users during network disruptions and emergency situations.

---

## 🧰 Technologies Used

| Category | Technologies |
|:---|:---|
| Mobile Frontend | React Native, Expo |
| Backend | Node.js, Express.js |
| Weather Data | Open-Meteo API |
| Location Services | Device GPS |
| Communication | SMS Fallback |
| Data Management | Backend API |

---

## 📡 Configuration

### Backend IP Address

When testing the application on a physical mobile device, ensure that the `BASE_URL` in:

```text
frontend/src/services/api.js
```

matches your computer's local IP address.

**Current configuration:**

```javascript
http://10.34.9.167:5000/api/v1
```

**Important:** Replace this IP address with the current local IP address of your computer when connecting through a different Wi-Fi network.

---

## 🤝 Contributing

We welcome improvements and contributions to the project.

1. **Pull the latest changes:**

   ```bash
   git pull origin main
   ```

2. **Create a feature branch:**

   ```bash
   git checkout -b feature/your-feature-name
   ```

3. **Make your changes** and commit them with a descriptive message:

   ```bash
   git add .
   git commit -m "Add your feature description"
   ```

4. **Push your branch:**

   ```bash
   git push origin feature/your-feature-name
   ```

---

## 🎯 Project Goal

The main goal of Flood Risk Visualizer is to improve flood preparedness and emergency response by combining flood risk visualization, location tracking, family connectivity, emergency SOS alerts, and offline survival guidance in a single mobile application.

---

**Stay Safe and Stay Connected. 🌊**
