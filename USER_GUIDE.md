# Mad Proxy User Guide

This guide describes how to use and manage the Mad Proxy tool for high-precision geographical targeting.

## 🔑 Login & Access
1. When you first open the tool, you'll be greeted with a professional login and signup page.
2. Credentials are securely stored in `madcredentials.json`.
3. If you ever need to reset your access, click the **Reset Access** button in the top-right corner of the Stage 2 (Proxy Finder) section.

## 📍 Stage 1: Targeting Location
- **Postcode Entry**: Enter any UK postcode (e.g., `NG23 5LN`, `SW1A 1AA`).
- **Street Address**: Alternatively, type a full street address.
- **Select Your Building**: A professional autocomplete list will appear. Selecting a building name or house number ensures the geofencing is accurate to within meters of that property.

## 🔍 Stage 2: Finding Your Proxy
- **Network Type**: Toggle between **Residential** and **Mobile** using the switch in the header.
- **ISP Selection**: Type the name of the ISP you want (e.g., "Sky", "Virgin Media", "O2"). The autocomplete dropdown will show you available ASN IDs for that provider.
- **Strict Proximity**: The tool will scan all available proxy sessions and automatically assign the one physically closest to the Stage 1 address. Distance and ping metrics are displayed for transparency.

## 🛡️ Stage 3: Reputation Check
- **Automated Scan**: Once assigned, the system automatically triggers a reputation check.
- **Safety Verdict**: Look for the color-coded verdict:
    - **CLEAN (Green)**: High-quality residential IP, safe for all operations.
    - **SUSPECT (Yellow)**: Potentially a hosting or datacenter IP. Proceed with caution.
    - **RISKY (Red)**: Flagged on blacklists or detected as a high-risk proxy.

## ⚙️ Configuration (config.json)
The `config.json` file controls the tool's behavior:
- `PTYPE`: Default network type (`residential` or `mobile`).
- `SESSIONS`: Number of concurrent proxy sessions to probe (Default: 120).
- `BATCH_SIZE`: Speed of scanning (Adjust based on your local network performance).
- `TIMEOUT_MS`: Connection timeout for proxy probing.

---
*For technical support, contact the Mad Systems team.*
