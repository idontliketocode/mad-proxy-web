/**
 * Mad Proxy — Production Backend
 * Node.js / Express  +  SSE live streaming
 *
 * - Dynamic ISP targeting (BT, Sky, EE, Vodafone, etc.)
 * - Parallel session probing for speed
 * - IP reputation checks (3 sources)
 */

const express = require("express");
const axios = require("axios");
const { SocksProxyAgent } = require("socks-proxy-agent");
const fs = require("fs");
const path = require("path");
const dns = require("dns").promises;

const app = express();
const PORT = process.env.PORT || 3000;
const CFG = path.join(__dirname, "config.json");
const CRED = path.join(__dirname, "madcredentials.json");

const SESSIONS = 120;
const BATCH_SIZE = 12;
const TIMEOUT_MS = 12000;

// ── Config ────────────────────────────────────────────────────────────────────
function loadCfg() {
    try { return JSON.parse(fs.readFileSync(CFG, "utf8")); }
    catch { return {}; }
}
function saveCfg(data) {
    const c = loadCfg();
    Object.assign(c, data);
    fs.writeFileSync(CFG, JSON.stringify(c, null, 2));
}

function loadCreds() {
    try { return JSON.parse(fs.readFileSync(CRED, "utf8")); }
    catch { return []; }
}
function saveCreds(data) {
    fs.writeFileSync(CRED, JSON.stringify(data, null, 2));
}

function loadCredStore() {
    const raw = loadCreds();
    if (Array.isArray(raw)) return { users: raw, scamalytics: null };
    if (raw && typeof raw === "object") {
        const users = Array.isArray(raw.users) ? raw.users : [];
        const sc = raw.scamalytics && typeof raw.scamalytics === "object" ? raw.scamalytics : null;
        return { users, scamalytics: sc };
    }
    return { users: [], scamalytics: null };
}

function saveCredStore(next) {
    const cur = loadCredStore();
    const merged = {
        users: Array.isArray(next.users) ? next.users : cur.users,
        scamalytics: next.scamalytics !== undefined ? next.scamalytics : cur.scamalytics,
    };
    saveCreds(merged);
}

// ── Geo ───────────────────────────────────────────────────────────────────────
function haversine(lat1, lon1, lat2, lon2) {
    const R = 6371;
    const p1 = lat1 * Math.PI / 180, p2 = lat2 * Math.PI / 180;
    const dp = (lat2 - lat1) * Math.PI / 180, dl = (lon2 - lon1) * Math.PI / 180;
    const a = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(a));
}

// ── Middleware ────────────────────────────────────────────────────────────────
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

// ── Routes ────────────────────────────────────────────────────────────────────

app.get("/api/config", (req, res) => res.json(loadCfg()));

app.post("/api/register", (req, res) => {
    const { user, pass } = req.body;
    if (!user || !pass) return res.status(400).json({ error: "Missing fields" });
    const store = loadCredStore();
    if (store.users.find(u => u.user === user)) return res.status(400).json({ error: "User exists" });
    store.users.push({ user, pass });
    saveCredStore({ users: store.users });
    res.json({ ok: true });
});

app.post("/api/login", (req, res) => {
    const { user, pass } = req.body;
    const store = loadCredStore();
    const found = store.users.find(u => u.user === user && u.pass === pass);
    if (!found) return res.status(401).json({ error: "Invalid credentials" });
    res.json({ ok: true });
});

app.post("/api/config", (req, res) => {
    saveCfg(req.body);
    res.json({ ok: true });
});

app.get("/api/suggest-address/:query", async (req, res) => {
    try {
        const r = await axios.get(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(req.params.query)}&countrycodes=gb&limit=5`, {
            headers: { "User-Agent": "MadProxy/1.0" },
            timeout: 5000
        });
        res.json(r.data.map(d => ({
            display_name: d.display_name,
            lat: d.lat,
            lon: d.lon
        })));
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

app.get("/api/geocode/:query", async (req, res) => {
    let q = req.params.query.trim().toUpperCase();
    const isPostcode = /^[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}$/i.test(q.replace(/\s/g, ''));

    try {
        if (isPostcode) {
            const cleanPc = q.replace(/\s/g, '');
            // 1. Get exact point from postcodes.io
            const pcR = await axios.get(`https://api.postcodes.io/postcodes/${encodeURIComponent(cleanPc)}`, { timeout: 6000 });
            const base = pcR.data.result;

            // 2. Try to find buildings/addresses in OSM. 
            // We search for "building in [postcode]" to force house enumeration if available.
            const osmR = await axios.get(`https://nominatim.openstreetmap.org/search?q=building+in+${encodeURIComponent(q)}&format=json&addressdetails=1&limit=40&countrycodes=gb`, {
                headers: { "User-Agent": "MadProxy/1.0" },
                timeout: 6000
            });

            let addresses = osmR.data.map(loc => ({
                display_name: loc.display_name,
                lat: parseFloat(loc.lat),
                lon: parseFloat(loc.lon),
                admin_district: loc.address.city || loc.address.town || loc.address.suburb || loc.address.village || "",
                admin_county: loc.address.county || "",
                region: loc.address.state || "",
                country: "United Kingdom"
            }));

            // 3. Always include the high-precision postcode centroid as an option
            addresses.unshift({
                display_name: `${q}, ${base.admin_district}, ${base.region}`,
                lat: base.latitude,
                lon: base.longitude,
                admin_district: base.admin_district,
                admin_county: base.admin_county || "",
                region: base.region,
                country: "United Kingdom",
                is_generic: true
            });

            return res.json({ status: 200, results: addresses });
        } else {
            // Address geocoding via Nominatim
            const r = await axios.get(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(q)}&countrycodes=gb&limit=10&addressdetails=1`, {
                headers: { "User-Agent": "MadProxy/1.0" },
                timeout: 8000
            });
            const results = r.data.map(loc => ({
                display_name: loc.display_name,
                lat: parseFloat(loc.lat),
                lon: parseFloat(loc.lon),
                admin_district: loc.address.city || loc.address.town || loc.address.village || loc.address.suburb || "",
                admin_county: loc.address.county || "",
                region: loc.address.state || "",
                country: "United Kingdom"
            }));
            return res.json({ status: 200, results });
        }
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// ── POST /api/find-proxy  →  SSE live stream ──────────────────────────────────
app.post("/api/find-proxy", async (req, res) => {
    const { ptype, lat, lon, targetIsp } = req.body;
    const cfg = loadCfg();
    const user = cfg[`${ptype}_user`] || "";
    const pwd = cfg[`${ptype}_pass`] || "";
    const isp = (targetIsp || "virgin").toLowerCase().trim();

    if (!user || !pwd) {
        res.status(400).json({ error: `No ${ptype} access credentials saved.` });
        return;
    }

    const HOST = "gate.decodo.com";
    const SPORT = "7000";
    const base = user.includes("@") ? user.split("@")[0] : user;
    const latRef = lat || 51.5;
    const lonRef = lon || -0.12;

    // SSE headers
    res.writeHead(200, {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        "Connection": "keep-alive",
        "X-Accel-Buffering": "no",
    });

    const send = (type, data) =>
        res.write(`data: ${JSON.stringify({ type, ...data })}\n\n`);

    const ts = () => new Date().toTimeString().slice(0, 8);
    const log = (msg, tag = "info") => send("log", { msg: `[${ts()}] ${msg}`, tag });

    async function testSession(n, targetAsn = "", targetCity = "") {
        let sessUser = `user-${base}`;
        if (targetAsn) {
            const numAsn = targetAsn.replace(/\D/g, "");
            sessUser += `-asn-${numAsn}`;
        }
        if (targetCity) {
            const cleanCity = targetCity.toLowerCase().replace(/\s+/g, "");
            sessUser += `-city-${cleanCity}`;
        }
        if (!targetAsn && !targetCity) {
            sessUser += `-session-${n}-country-gb`;
        } else {
            sessUser += `-session-${n}`;
        }
        const pUrl = `socks5h://${sessUser}:${pwd}@${HOST}:${SPORT}`;
        const agent = new SocksProxyAgent(pUrl);
        const t0 = Date.now();
        try {
            const r = await axios.get(
                "http://ip-api.com/json/?fields=status,isp,query,lat,lon",
                { httpAgent: agent, timeout: TIMEOUT_MS }
            );
            const ping = Date.now() - t0;
            if (!r.data || r.data.status === "fail") return null;
            return {
                n, sessUser, pUrl,
                ip: r.data.query, isp: r.data.isp,
                lat: r.data.lat, lon: r.data.lon, ping,
            };
        } catch (e) {
            console.error(`[testSession ${n}] Error:`, e.message);
            return { error: e.message };
        }
    }

    // Connectivity test
    log(`Network type  : ${ptype}`);
    log(`Target ISP    : ${targetIsp || "Virgin Media"}`);
    log(`Location bias : ${lat ? `${lat.toFixed(3)}, ${lon.toFixed(3)}` : "London (default)"}`);
    log("── Connectivity test ──");

    const targetAsn = req.body.targetAsn || "";
    const targetCity = req.body.targetCity || "";
    if (targetCity) log(`Target City   : ${targetCity}`);

    const ctest = await testSession(1, targetAsn, targetCity);
    if (!ctest || ctest.error) {
        const err = (ctest && ctest.error) ? ctest.error : "Unknown error";
        log(`✗ Connection failed: ${err}`, "err");
        send("error", { msg: `Connection failed: ${err}\n\nCheck your access credentials and network type.` });
        res.end(); return;
    }
    log(`   OK — exit: ${ctest.ip}  ISP: ${ctest.isp}`, "ok");

    // Parallel session probe
    log(`── Scanning ${SESSIONS} sessions in batches of ${BATCH_SIZE} ──`);
    const candidates = [];
    let tested = 0;

    for (let s = 2; s <= SESSIONS + 1 && candidates.length < 6; s += BATCH_SIZE) {
        const nums = Array.from({ length: Math.min(BATCH_SIZE, SESSIONS + 2 - s) }, (_, i) => s + i);
        const results = await Promise.all(nums.map(n => testSession(n, targetAsn, targetCity)));
        tested += nums.length;

        for (const r of results) {
            if (!r) continue;
            const isTarget = r.isp.toLowerCase().includes(isp);
            log(
                `   S${String(r.n).padStart(2, "0")}: ${r.ip.padEnd(16)} ${r.isp}  (${r.ping}ms)`,
                isTarget ? "ok" : "dim"
            );
            send("progress", { tested, total: SESSIONS });
            if (isTarget) {
                const dist = haversine(latRef, lonRef, r.lat, r.lon);
                candidates.push({ ...r, dist });
                log(`   ✓ Match! ${dist.toFixed(1)} km · ${r.ping}ms`, "ok");
            }
        }
        if (candidates.length >= 6) break;
    }

    if (!candidates.length) {
        log(`✗ No IPs matching "${targetIsp}" found.`, "err");
        send("error", { msg: `No matching IPs found for "${targetIsp}".\n\nTry a different ISP name or switch network type (Residential ↔ Mobile).` });
        res.end(); return;
    }

    // Rank: Prioritize distance if location is provided
    let scored;
    if (latRef && lonRef) {
        // Strict distance priority
        scored = candidates.sort((a, b) => a.dist - b.dist);
    } else {
        // Balance: 60% distance + 40% ping
        const maxDist = Math.max(...candidates.map(c => c.dist)) || 1;
        const maxPing = Math.max(...candidates.map(c => c.ping)) || 1;
        scored = candidates.map(c => ({
            ...c,
            score: (c.dist / maxDist) * 0.6 + (c.ping / maxPing) * 0.4,
        })).sort((a, b) => a.score - b.score);
    }

    const best = scored[0];
    const line = `socks5h://${best.sessUser}:${pwd}@${HOST}:${SPORT}`;

    log("── Best match ──", "ok");
    log(`   ISP      : ${best.isp}`, "ok");
    log(`   Exit IP  : ${best.ip}`, "ok");
    log(`   Distance : ${best.dist.toFixed(1)} km`, "ok");
    log(`   Ping     : ${best.ping}ms`, "ok");

    send("result", {
        line,
        host: HOST, port: SPORT,
        user: best.sessUser,
        password: pwd,
        isp: best.isp,
        ip: best.ip,
        dist: `${best.dist.toFixed(1)} km`,
        ping: `${best.ping}ms`,
        score: `${(best.score * 100).toFixed(0)}/100`,
    });

    res.end();
});

// ── POST /api/check-ip  →  5-source reputation check ─────────────────────────
app.post("/api/check-ip", async (req, res) => {
    const { ip } = req.body;
    if (!ip || !/^\d{1,3}(\.\d{1,3}){3}$/.test(ip))
        return res.status(400).json({ error: "Invalid IP address." });

    const results = [];

    async function safeGet(url, opts = {}) {
        try { return await axios.get(url, { timeout: 9000, ...opts }); }
        catch { return null; }
    }

    const store = loadCredStore();
    const scUser = process.env.SCAMALYTICS_USER || store.scamalytics?.user || "";
    const scKey = process.env.SCAMALYTICS_KEY || store.scamalytics?.key || "";

    function pickScore(obj) {
        if (!obj || typeof obj !== "object") return null;
        // Scamalytics v3 commonly nests under { scamalytics: { ... } }
        if (obj.scamalytics && typeof obj.scamalytics === "object") {
            const nested = pickScore(obj.scamalytics);
            if (nested !== null) return nested;
        }
        const candidates = [
            obj.score, obj.risk_score, obj.riskscore, obj.riskScore,
            obj.scamalytics_score, obj.scamalyticsScore,
            obj.fraud_score, obj.fraudScore,
        ];
        for (const c of candidates) {
            const n = typeof c === "string" ? Number(c) : c;
            if (Number.isFinite(n) && n >= 0 && n <= 100) return Math.round(n);
        }
        for (const v of Object.values(obj)) {
            const n = typeof v === "string" ? Number(v) : v;
            if (Number.isFinite(n) && n >= 0 && n <= 100) return Math.round(n);
        }
        return null;
    }

    const [rIpApi, rScamalytics, spamhausZen] = await Promise.all([
        // 1) ip-api.com
        safeGet(`http://ip-api.com/json/${ip}?fields=status,proxy,hosting,mobile,isp,org,country`),
        // 2) Scamalytics
        (async () => {
            if (!scUser || !scKey) return { _err: "Scamalytics not configured" };
            const url = `https://api11.scamalytics.com/v3/${encodeURIComponent(scUser)}/?key=${encodeURIComponent(scKey)}&ip=${encodeURIComponent(ip)}`;
            const r = await safeGet(url);
            if (!r?.data) return { _err: "Unavailable" };
            return r.data;
        })(),
        // 3) Spamhaus DNSBL
        (async () => {
            try {
                const rev = ip.split(".").reverse().join(".");
                const codes = await dns.resolve4(`${rev}.zen.spamhaus.org`);
                return { codes };
            } catch (e) {
                if (e.code === "ENOTFOUND") return { codes: [] };
                return { error: e.code || e.message || "UNKNOWN" };
            }
        })(),
    ]);

    let scores = [];

    // ip-api
    if (rIpApi?.data?.status === "success") {
        const d = rIpApi.data;
        const s = Math.min((d.proxy ? 40 : 0) + (d.hosting ? 25 : 0) + (d.mobile ? 5 : 0), 100);
        results.push({ source: "ip-api.com", score: s, detail: `proxy=${d.proxy} · hosting=${d.hosting} · mobile=${d.mobile}`, isp: d.isp });
        scores.push(s);
    } else results.push({ source: "ip-api.com", score: null, detail: "Unavailable" });

    // Scamalytics
    if (rScamalytics && !rScamalytics._err) {
        const payload = rScamalytics.scamalytics && typeof rScamalytics.scamalytics === "object"
            ? rScamalytics.scamalytics
            : rScamalytics;
        const s = pickScore(payload);
        const risk =
            payload.scamalytics_risk ||
            payload.risk ||
            payload.risk_level ||
            payload.riskLevel ||
            payload.risk_category ||
            payload.riskCategory ||
            "";

        const proxy = payload.scamalytics_proxy && typeof payload.scamalytics_proxy === "object"
            ? payload.scamalytics_proxy
            : payload.proxy && typeof payload.proxy === "object"
                ? payload.proxy
                : payload;

        const flags = [];
        for (const k of ["is_datacenter", "is_vpn", "is_proxy", "is_tor", "is_google", "is_amazon_aws", "is_apple_icloud_private_relay"]) {
            if (k in proxy) flags.push(`${k}=${!!proxy[k]}`);
        }
        results.push({
            source: "Scamalytics",
            score: s,
            detail: s === null
                ? (risk ? `risk=${risk}` : "Unavailable")
                : `${risk ? `risk=${risk}` : "risk=? "}${flags.length ? ` · ${flags.join(" · ")}` : ""}`.trim(),
        });
        if (s !== null) scores.push(s);
    } else {
        results.push({ source: "Scamalytics", score: null, detail: rScamalytics?._err || "Unavailable" });
    }

    // Spamhaus ZEN DNSBL (SBL/CSS/XBL/PBL)
    const zenMap = {
        "127.0.0.2": "SBL",
        "127.0.0.3": "CSS",
        "127.0.0.4": "XBL",
        "127.0.0.10": "PBL",
        "127.0.0.11": "PBL",
    };
    const zenErrMap = {
        "127.255.255.254": "Query via public/open resolver",
        "127.255.255.255": "Excessive number of queries",
    };

    let spamScore = null;
    let spamDetail = "Could not query";

    if (spamhausZen?.error) {
        spamScore = null;
        spamDetail = `Query error: ${spamhausZen.error}`;
    } else {
        const codes = Array.isArray(spamhausZen?.codes) ? spamhausZen.codes : [];
        const errCodes = codes.filter(c => c.startsWith("127.255.255."));
        if (errCodes.length) {
            spamScore = null;
            const uniq = [...new Set(errCodes)];
            spamDetail = uniq.map(c => `${c} (${zenErrMap[c] || "DNSBL error"})`).join(" · ");
        } else if (!codes.length) {
            spamScore = 0;
            spamDetail = "✓ Not listed";
        } else {
            const lists = new Set(codes.map(c => zenMap[c] || `UNKNOWN(${c})`));
            const listingCount = lists.size;
            spamScore = Math.min(listingCount * 10, 100);
            spamDetail = `Listed: ${[...lists].join(", ")} (${listingCount})`;
        }
    }

    results.push({ source: "Spamhaus ZEN DNSBL", score: spamScore, detail: spamDetail });
    if (spamScore !== null) scores.push(spamScore);

    const overall = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null;
    const verdict = overall === null ? "unknown" : overall <= 20 ? "clean" : overall <= 50 ? "suspect" : "risky";

    res.json({ ip, overall, verdict, results });
});

// ── Start ─────────────────────────────────────────────────────────────────────
app.listen(PORT, () => {
    console.log(`\n  🚀  Mad Proxy  →  http://localhost:${PORT}\n`);
});
