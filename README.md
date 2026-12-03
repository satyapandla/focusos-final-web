# FocusOS

**Stop doomscrolling. Stay on what you said you'd do.**

FocusOS is a web app that uses your webcam to notice when you look down at your phone during a study or work session. If your head stays tilted down for a few seconds, FocusOS shows an alert and reminds you out loud of the goal you set: *"Stop scrolling. You said you'd finish your essay."* Each session is saved, so you can see your focus score and distractions over time on your dashboard.

**Live site:** https://d2eaopioxg15a2.cloudfront.net

Built by Team 1 for IT 390 at George Mason University.

---

## Features

- **Webcam focus detection in the browser.** Face tracking runs on your own device with MediaPipe. Video never leaves your computer.
- **Personal calibration.** Each session starts by learning your normal head position, so the app works whatever your camera angle or posture.
- **Voice reminders.** When you drift, FocusOS says your goal out loud using the browser's built-in speech. No API key needed.
- **Live session stats.** Session time, focused time, distraction count and a live focus score.
- **Dashboard.** Your past sessions, average focus score and distraction history, filtered by today, this week or this month.
- **Accounts.** Sign up and sign in with Amazon Cognito. Each user only sees their own sessions.

## How it works

1. **Set a goal** on the Focus Session page (for example, "finish my essay") and click **Start Session**.
2. **Calibration.** The camera turns on and FocusOS averages your head angle over the first 60 frames. Look at your screen during this step.
3. **Tracking.** MediaPipe FaceLandmarker finds 478 points on your face. FocusOS measures head pitch from the nose (point 1) and chin (point 152).
4. **Alert.** If your head tilts more than **15°** below your baseline for **3 seconds**, FocusOS shows an alert and speaks your goal. Each alert is logged as a distraction.
5. **Save.** When you click **End Session**, the camera turns off and a summary is saved:

   ```
   focus score = 100 × (1 − distracted time ÷ total time)
   ```

Only the session summary (goal, start and end times, focus score, distracted minutes and distraction timestamps) is sent to the server. No images or video are uploaded or stored.

## Tech stack

| Part | Technology |
|---|---|
| Frontend | HTML, CSS, JavaScript |
| Focus detection | MediaPipe Tasks Vision (FaceLandmarker), runs in the browser |
| Voice | Web Speech API (`speechSynthesis`) |
| Backend | Node.js, Express |
| Sign-in | Amazon Cognito (OpenID Connect, `openid-client`) |
| Database | MongoDB Atlas |
| Hosting | AWS Elastic Beanstalk with Amazon CloudFront for HTTPS |

## Project structure

```
FocusOS/
├── server.js           Express server: sign-in, session API, page protection
├── package.json
├── .env.example        Template for your environment variables
├── public/
│   ├── index.html      Home page
│   ├── features.html
│   ├── about.html
│   ├── login.html      Sign in / create account
│   ├── session.html    Focus Session page (camera)
│   ├── camera.js       Focus detection engine
│   ├── dashboard.html  Your sessions and stats
│   ├── dashboard.js    Loads your sessions from the API
│   ├── script.js       Shared page behavior
│   └── style.css
└── README.md
```

## Run it locally

You need [Node.js](https://nodejs.org) 20 or newer.

```bash
git clone https://github.com/YOUR-USERNAME/YOUR-REPO.git
cd YOUR-REPO
npm install
npm start
```

Open http://localhost:8080.

### Demo mode (no setup)

If there's no `.env` file, FocusOS runs in **demo mode**:

- **Sign In** logs you in as a demo user, with no Cognito account needed.
- Sessions are kept in memory and disappear when the server stops.

Demo mode is the quickest way to try the camera and the dashboard.

### Full mode (real accounts and database)

1. Copy `.env.example` to `.env`.
2. Fill in your values:

   | Variable | What it is |
   |---|---|
   | `PORT` | Port to run on (default `8080`) |
   | `BASE_URL` | The address the app is reached at, for example `http://localhost:8080` |
   | `SESSION_SECRET` | A long random string used to sign login cookies |
   | `MONGODB_URI` | Your MongoDB Atlas connection string |
   | `COGNITO_ISSUER` | `https://cognito-idp.<region>.amazonaws.com/<user-pool-id>` |
   | `COGNITO_DOMAIN` | Your Cognito domain, for example `https://<prefix>.auth.<region>.amazoncognito.com` |
   | `COGNITO_CLIENT_ID` | The Cognito app client ID |
   | `COGNITO_CLIENT_SECRET` | The Cognito app client secret |

3. In your Cognito app client, add:
   - Allowed callback URL: `http://localhost:8080/callback`
   - Allowed sign-out URL: `http://localhost:8080/`
4. Run `npm start`.

To make a random `SESSION_SECRET`:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

> **Never commit your `.env` file.** It's already listed in `.gitignore`.

The camera only works on `localhost` or an `https://` address. Browsers block it on plain `http://` sites.

## API

| Method | Route | What it does |
|---|---|---|
| GET | `/login` | Sends the user to the Cognito sign-in page |
| GET | `/signup` | Sends the user to the Cognito create-account page |
| GET | `/callback` | Cognito returns here after sign-in |
| GET | `/logout` | Signs the user out of the app and Cognito |
| GET | `/api/me` | Who is signed in |
| POST | `/api/sessions` | Saves a finished session for the signed-in user |
| GET | `/api/sessions` | The signed-in user's sessions, newest first |

`/session.html`, `/dashboard.html` and `/api/sessions` require sign-in. The server sets `user_id` from the Cognito login, never from the browser, so users can't read or write anyone else's sessions.

### Session document (MongoDB `FocusOS.sessions`)

```json
{
  "session_id": "sess_1764280000000",
  "user_id": "cognito-user-sub",
  "goal": "finish my essay",
  "goal_type": "study",
  "date": "2026-11-27",
  "start_timestamp": "2026-11-27T19:00:00.000Z",
  "end_timestamp": "2026-11-27T19:45:00.000Z",
  "duration_minutes": 45,
  "focus_score": 88,
  "distracted_minutes": 5.4,
  "incident_count": 3,
  "incidents": [
    { "timestamp": "2026-11-27T19:12:03.000Z", "duration_seconds": 3 }
  ]
}
```

## Deploy on AWS

The live site runs on **AWS Elastic Beanstalk** (Node.js, single instance) with **Amazon CloudFront** in front of it. CloudFront provides the HTTPS address that the camera and Cognito both need.

1. **Zip the app** without `node_modules` or `.env`. `package.json` must be at the top level of the zip.
2. **Elastic Beanstalk:** create a Node.js web server environment (single instance) and upload the zip.
3. **Environment properties:** add `NODE_ENV=production`, `SESSION_SECRET`, `MONGODB_URI` and the four `COGNITO_*` values.
4. **CloudFront:** create a distribution with:
   - Origin: your Elastic Beanstalk domain, protocol **HTTP only**
   - Viewer protocol policy: **Redirect HTTP to HTTPS**
   - Allowed methods: **GET, HEAD, OPTIONS, PUT, POST, PATCH, DELETE**
   - Cache policy: **CachingDisabled**
   - Origin request policy: **AllViewerAndCloudFrontHeaders-2022-06**
5. **BASE_URL:** set it to your CloudFront address, for example `https://xxxx.cloudfront.net`.
6. **Cognito:** add `https://xxxx.cloudfront.net/callback` as a callback URL and `https://xxxx.cloudfront.net/` as a sign-out URL.
7. **MongoDB Atlas:** under Network Access, allow the Elastic Beanstalk instance's IP address.

In production mode the server won't start unless the Cognito, MongoDB and session settings are all present.

## Privacy

- Video is processed in your browser and is never uploaded or saved.
- The camera is only on while a session is running, and turns off when you end it.
- Only session summaries are stored, tied to your account.

## Roadmap

- Edit and delete past sessions from the dashboard
- Posture (slouching) detection
- Custom alert thresholds and voice options
- Weekly focus reports

## Team

IT 390, Team 1, George Mason University

| Name | Role |
|---|---|
| Satya Pandla | Product Owner and Scrum Master; camera engine, integration and AWS deployment |
| Harleen | Backend, MongoDB connection and Cognito sign-in |
| Yasmin | Web development. Frontend for final website. |
| Lorien | Web development. Frontend for final website. |
| Mario  | Business Development. Prepare statistics & market value for project. |
