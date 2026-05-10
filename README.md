# AI Boost Converter Monitoring and Control System

This project is a complete full-stack IoT web application for monitoring and controlling a DC-DC boost converter using:

- `frontend/` - React + Vite
- `backend/` - Node.js + Express
- `embedded/` - ESP32 Arduino firmware
- `database/` - Supabase SQL schema

## Folder Structure

```text
boost covertor/
├── backend/
├── database/
├── embedded/
├── frontend/
└── README.md
```

## Quick Start

1. Create a Supabase project.
2. Run [`database/supabase_schema.sql`](database/supabase_schema.sql) in the Supabase SQL editor.
3. Configure environment variables in:
   - [`backend/.env.example`](backend/.env.example)
   - [`frontend/.env.example`](frontend/.env.example)
4. Install dependencies:
   - `cd backend && npm install`
   - `cd frontend && npm install`
5. Start the backend:
   - `npm run dev`
6. Start the frontend:
   - `npm run dev`
7. Flash the ESP32 with [`embedded/boost_converter_monitor.ino`](embedded/boost_converter_monitor.ino).

## Architecture

- Users authenticate with Supabase Auth.
- The React dashboard uses the Supabase session and calls the Express backend with a Supabase JWT.
- The backend verifies app users with Supabase JWTs, runs the control/ML logic, stores new readings, and returns predictions.
- The ESP32 only posts voltage readings to the backend every 2 seconds and applies the duty cycle returned by the backend.

## AI Model Strategy

The backend currently uses linear regression plus a warmup fallback:

- Warmup mode until enough samples exist
- Linear regression after enough voltage and duty-cycle history is available

Prediction target:

- The backend predicts the duty cycle needed for the current measured voltage using historical readings.

Status rule:

- If voltage is below target -> `Increase Duty Cycle`
- If voltage is above target -> `Reduce Duty Cycle`
- If voltage is within tolerance -> `Stable`

## Setup Guide

Detailed setup instructions are included near the end of this file after the per-folder code overview.

## Backend

- Express API with JWT validation against Supabase
- Protected data retrieval
- Device ingestion endpoint
- AI model training and selection

## Frontend

- Signup page
- Login page
- Protected dashboard
- Session persistence with Supabase
- Auto-refresh every 2 seconds

## Embedded

- Connects ESP32 to Wi-Fi
- Reads analog voltage from GPIO34
- Sends JSON payload to backend every 2 seconds

## Database

- `readings` table
- Row Level Security enabled
- Users can only access their own data

## Step-by-Step Setup Instructions

### 1. Create the Supabase project

Create a new Supabase project and note the following values:

- Project URL
- Anon key
- Service role key

### 2. Run the SQL schema

Open the Supabase SQL editor and run:

- [`database/supabase_schema.sql`](database/supabase_schema.sql)

This creates the `readings` table, enables RLS, and adds policies so users can only access their own rows.

### 3. Configure the backend

Copy `backend/.env.example` to `backend/.env` and update:

- `PORT`
- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `FRONTEND_URL`

### 4. Configure the frontend

Copy `frontend/.env.example` to `frontend/.env` and update:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`
- `VITE_API_BASE_URL`

### 5. Install dependencies

Backend:

```bash
cd backend
npm install
```

Frontend:

```bash
cd frontend
npm install
```

### 6. Start the backend

```bash
cd backend
npm run dev
```

### 7. Start the frontend

```bash
cd frontend
npm run dev
```

### 8. Create a user

Use the signup page in the frontend to create a new user with email and password.

### 9. Create the app user profile

Create the user in Supabase Auth, then make sure the `user_profiles` row exists. The SQL trigger in `database/supabase_schema.sql` creates it automatically for new users.

### 10. Flash the ESP32

Open [`embedded/boost_converter_monitor.ino`](embedded/boost_converter_monitor.ino), update:

- `WIFI_SSID`
- `WIFI_PASSWORD`
- `BACKEND_URL`
- `HEARTBEAT_URL`
- `DEVICE_USER_ID` if you have more than one app user in Supabase

Then upload the sketch to the ESP32.

### 11. Test the flow

1. Sign up or log in.
2. Open the dashboard.
3. Power the ESP32.
4. Watch the dashboard auto-refresh every 2 seconds.

## Hardware Troubleshooting

- If the dashboard is stuck at `16.5 V`, the ESP32 ADC is saturated and GPIO34 is effectively seeing full-scale voltage.
- For a real converter output of `8 V` with a `5.0` divider ratio, GPIO34 should be about `1.6 V`, not `3.3 V`.
- Open Serial Monitor at `115200` and check:
  - `Raw ADC`
  - `GPIO34 Voltage`
  - `Measured Voltage`
  - `Warning: ADC saturated`
- If `Raw ADC` is near `4095`, fix the resistor divider or wiring before trusting the dashboard.
- If the multimeter voltage and serial voltage are close but not exact, tune `VOLTAGE_CALIBRATION_FACTOR`.
- If you have multiple users in Supabase, set `DEVICE_USER_ID` in the ESP32 sketch so readings go to the correct dashboard.

## Mini Project Notes

- This project is set up so the ESP32 does not store a device API key or ML model.
- Unauthenticated device ingestion is limited to local-network requests, which fits the same-Wi-Fi mini project setup.
- For the simplest flow, create one app user first, then start the ESP32.
- For demos without hardware, set `DEMO_MODE=true` in `backend/.env` to generate synthetic stored readings between `DEMO_MIN_VOLTAGE` and `DEMO_MAX_VOLTAGE`.

## Production Notes

- Use HTTPS in production.
- Add real device registration or mutual authentication before exposing device endpoints outside the local network.
- Add server-side rate limiting and stronger input validation for public deployments.
