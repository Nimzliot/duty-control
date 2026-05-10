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
- The backend verifies the token, trains a lightweight regression model from the user's past readings, stores new readings, and returns predictions.
- The ESP32 posts voltage readings to the backend every 2 seconds.

## AI Model Strategy

The backend uses intelligent model selection instead of a single fixed model:

- Linear data: Linear Regression
- Nonlinear data: Decision Tree Regressor
- Higher-accuracy path for richer datasets: Random Forest Regressor

Prediction target:

- The next expected voltage is predicted from the current voltage using historical user readings.

Status rule:

- If `voltage < predicted_voltage` -> `Increase Voltage`
- Otherwise -> `Stable`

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
- `DEVICE_API_KEY`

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
- `DEVICE_API_KEY`

Then upload the sketch to the ESP32.

### 11. Test the flow

1. Sign up or log in.
2. Open the dashboard.
3. Power the ESP32.
4. Watch the dashboard auto-refresh every 2 seconds.

## Production Notes

- Move `DEVICE_API_KEY` into a proper device registration table for multi-device deployments.
- Use HTTPS in production.
- Rotate API keys regularly.
- Add server-side rate limiting and input validation for public deployments.
