require("dotenv").config();

const path = require("path");
const express = require("express");
const session = require("express-session");
const { MongoClient } = require("mongodb");
const { Issuer, generators } = require("openid-client");

const PORT = Number(process.env.PORT) || 8080;
const BASE_URL = (process.env.BASE_URL || `http://localhost:${PORT}`).replace(/\/$/, "");
const IS_PROD = process.env.NODE_ENV === "production";
const CALLBACK_URL = `${BASE_URL}/callback`;
const USE_COGNITO = Boolean(process.env.COGNITO_ISSUER);

if (IS_PROD && (!USE_COGNITO || !process.env.MONGODB_URI || !process.env.SESSION_SECRET)) {
  console.error("Production needs COGNITO_*, MONGODB_URI and SESSION_SECRET environment variables.");
  process.exit(1);
}

const app = express();
app.set("trust proxy", true);
app.use((req, res, next) => {
  if (req.headers["cloudfront-forwarded-proto"] === "https") req.headers["x-forwarded-proto"] = "https";
  next();
});
app.use(express.json({ limit: "100kb" }));
app.use(
  session({
    secret: process.env.SESSION_SECRET || "dev-only-secret",
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: "lax",
      secure: "auto",
      maxAge: 1000 * 60 * 60 * 8,
    },
  })
);

let oidc = null;
let store = null;

async function initAuth() {
  if (!USE_COGNITO) {
    console.log("No COGNITO_ISSUER set: using local demo sign-in (development only).");
    return;
  }
  const issuer = await Issuer.discover(process.env.COGNITO_ISSUER);
  oidc = new issuer.Client({
    client_id: process.env.COGNITO_CLIENT_ID,
    client_secret: process.env.COGNITO_CLIENT_SECRET,
    redirect_uris: [CALLBACK_URL],
    response_types: ["code"],
  });
  console.log(`Cognito ready. Callback URL: ${CALLBACK_URL}`);
}

async function initStore() {
  if (!process.env.MONGODB_URI) {
    console.log("No MONGODB_URI set: sessions are kept in memory (development only).");
    const rows = [];
    store = {
      insert: async (doc) => {
        rows.push({ ...doc, _id: String(rows.length + 1) });
        return String(rows.length);
      },
      findByUser: async (userId) =>
        rows.filter((r) => r.user_id === userId).sort((a, b) => b.start_timestamp.localeCompare(a.start_timestamp)),
    };
    return;
  }
  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  const sessions = client.db("FocusOS").collection("sessions");
  await sessions.createIndex({ user_id: 1, start_timestamp: -1 });
  store = {
    insert: async (doc) => (await sessions.insertOne(doc)).insertedId,
    findByUser: (userId) => sessions.find({ user_id: userId }).sort({ start_timestamp: -1 }).limit(200).toArray(),
  };
  console.log("Connected to MongoDB (FocusOS.sessions).");
}

function requireUser(req, res, next) {
  if (req.session.user) return next();
  if (req.path.startsWith("/api/")) return res.status(401).json({ message: "Sign in first." });
  return res.redirect("/login.html");
}

function startCognito(req, res, page) {
  if (!USE_COGNITO) {
    req.session.user = { id: "demo-user", email: "demo@localhost" };
    return res.redirect("/dashboard.html");
  }
  const state = generators.state();
  const nonce = generators.nonce();
  req.session.oidc = { state, nonce };
  const url = new URL(oidc.authorizationUrl({ scope: "openid email", state, nonce }));
  if (page === "signup") url.pathname = "/signup";
  res.redirect(url.toString());
}

app.get("/login", (req, res) => startCognito(req, res, "login"));
app.get("/signup", (req, res) => startCognito(req, res, "signup"));

app.get("/callback", async (req, res) => {
  if (!USE_COGNITO || !req.session.oidc) return res.redirect("/login.html");
  try {
    const params = oidc.callbackParams(req);
    const tokens = await oidc.callback(CALLBACK_URL, params, req.session.oidc);
    const claims = tokens.claims();
    delete req.session.oidc;
    req.session.regenerate((err) => {
      if (err) return res.redirect("/login.html");
      req.session.user = { id: claims.sub, email: claims.email || "" };
      res.redirect("/dashboard.html");
    });
  } catch (error) {
    console.error("Cognito callback error:", error.message);
    res.redirect("/login.html");
  }
});

app.get("/logout", (req, res) => {
  req.session.destroy(() => {
    if (!USE_COGNITO) return res.redirect("/");
    const url =
      `${process.env.COGNITO_DOMAIN}/logout` +
      `?client_id=${encodeURIComponent(process.env.COGNITO_CLIENT_ID)}` +
      `&logout_uri=${encodeURIComponent(`${BASE_URL}/`)}`;
    res.redirect(url);
  });
});

app.get("/api/me", (req, res) => {
  if (!req.session.user) return res.status(401).json({ signedIn: false });
  res.json({ signedIn: true, email: req.session.user.email });
});

const num = (v, max) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(Math.max(n, 0), max) : 0;
};

app.post("/api/sessions", requireUser, async (req, res) => {
  const b = req.body || {};
  const start = new Date(b.start_timestamp);
  const end = new Date(b.end_timestamp);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) {
    return res.status(400).json({ message: "Invalid start or end time." });
  }
  const incidents = Array.isArray(b.incidents) ? b.incidents.slice(0, 500) : [];
  const doc = {
    session_id: `sess_${Date.now()}`,
    user_id: req.session.user.id,
    goal: String(b.goal || "").slice(0, 200),
    goal_type: String(b.goal_type || "").slice(0, 40),
    date: String(b.date || start.toISOString().slice(0, 10)).slice(0, 10),
    start_timestamp: start.toISOString(),
    end_timestamp: end.toISOString(),
    duration_minutes: num(b.duration_minutes, 1440),
    focus_score: Math.round(num(b.focus_score, 100)),
    distracted_minutes: num(b.distracted_minutes, 1440),
    incident_count: incidents.length,
    incidents: incidents.map((i) => ({
      timestamp: String(i && i.timestamp ? i.timestamp : "").slice(0, 40),
      duration_seconds: num(i && i.duration_seconds, 86400),
    })),
  };
  try {
    const id = await store.insert(doc);
    res.status(201).json({ message: "Session saved", insertedId: id });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Could not save session." });
  }
});

app.get("/api/sessions", requireUser, async (req, res) => {
  try {
    res.json(await store.findByUser(req.session.user.id));
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Could not load sessions." });
  }
});

app.get(["/dashboard.html", "/session.html"], requireUser);
app.use(express.static(path.join(__dirname, "public")));

Promise.all([initAuth(), initStore()])
  .then(() => {
    app.listen(PORT, () => console.log(`FocusOS running at ${BASE_URL} (port ${PORT})`));
  })
  .catch((error) => {
    console.error("Startup failed:", error);
    process.exit(1);
  });
