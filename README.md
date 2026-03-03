# Mad Proxy – Web UI

Mad Proxy is a Node.js + Express web app that helps you:

- Look up UK locations by postcode
- Find residential or mobile proxy endpoints near that location
- Run IP reputation checks across multiple sources (including Scamalytics)

The frontend is a static single page (`public/index.html`) served by an Express server (`server.js`).

## Local development

```bash
npm install
npm start
```

Then open `http://localhost:3000` in your browser.

## Deployment overview

This app is designed to be easy to deploy to platforms like Render or Railway:

- `server.js` serves the static frontend and exposes `/api/*` endpoints.
- The server listens on `process.env.PORT || 3000` so it works on most PaaS providers.
- Secrets such as Scamalytics API credentials and proxy credentials should be provided via environment variables on the host:
  - `SCAMALYTICS_USER`
  - `SCAMALYTICS_KEY`

For production, create a web service on your chosen platform that:

- Runs `npm install` as the build command
- Runs `npm start` as the start command
- Sets the environment variables above

# Mad Proxy - Professional Address-to-Proxy Matching System

Mad Proxy is a high-performance, professional tool designed for ultra-precise geographical proxy targeting. It allows users to enter a UK address or postcode and instantly find the nearest residential or mobile proxy session with street-level accuracy.

## 🚀 Key Features

- **Royal Mail Style Lookup**: Advanced UK postcode and address geocoding with property-level expansion.
- **Micro-Proximity Matching**: Sophisticated Haversine distance calculations to find proxies closest to a specific building.
- **Multi-Source Reputation Engine**: 3-source IP integrity check (Scamalytics risk score, Spamhaus blacklist, ip-api signals).
- **Stealth UI**: Premium glassmorphism design with dynamic animations and a mobile-first responsive layout.
- **Secure Access**: Integrated credential management with `madcredentials.json` encryption support.

## 🛠 Tech Stack

- **Backend**: Node.js, Express, Axios, SocksProxyAgent.
- **Frontend**: Vanilla JS (High performance), CSS3 (Glassmorphism & Keyframes), HTML5 Semantic structure.
- **Data Engines**: OpenStreetMap (Geocoding), Postcodes.io (Centroids), ip-api, Scamalytics, Spamhaus.

## 📦 Installation

1. Ensure Node.js is installed.
2. Navigate to the `web` directory.
3. Install dependencies:
   ```bash
   npm install
   ```
4. Start the server:
   ```bash
   npm start
   ```
5. Access the dashboard at `http://localhost:3000`.

## 🔐 Scamalytics setup (recommended)

Scamalytics is queried **server-side** so your API key is never exposed to the browser.

Set environment variables before starting:

- `SCAMALYTICS_USER`
- `SCAMALYTICS_KEY`

Alternatively, you can store Scamalytics credentials in `madcredentials.json` under the `scamalytics` key.

## 📖 Usage Flow

### Stage 1: Postcode Location
Type a UK postcode or partial address. Select the specific property from the professional autocomplete dropdown. The system will lock in the exact GPS coordinates.

### Stage 2: Proxy Finder
Select your network type (Residential or Mobile) and choose an ISP (e.g., Virgin Media, EE, O2). The system scans 120+ active sessions and ranks them based on **strict geographical proximity** to your Stage 1 location.

### Stage 3: Integrity Check
Once a proxy is assigned, the system automatically runs a reputation scan across 3 sources (ip-api, Scamalytics, Spamhaus ZEN). Spamhaus ZEN scoring is intentionally low-severity and is based on how many ZEN datasets are hit (1 listing → 10/100, 2 → 20/100, etc.). View the overall safety verdict (Clean/Suspect/Risky) before proceeding.

## 🔑 Login persistence

After you log in, the UI will remain logged in across refresh until you click **Logout** (top-right of the main card).

---
*Created by Mad Systems for Professional Network Operations.*
