# FocusOS

One Node.js/Express app that serves the FocusOS website, signs users in with Amazon Cognito, runs the camera engine on the Focus Session page, and saves sessions to MongoDB Atlas.

```
public/            website (index, session, dashboard, login, features, about)
public/camera.js   camera engine (MediaPipe, runs in the browser)
public/dashboard.js loads the signed-in user's sessions
server.js          login (Cognito), /api/sessions (MongoDB), page protection
```

## Run locally

```
npm install
npm start
```

Open http://localhost:8080.

- With **no `.env` file**, the app runs in demo mode: "Sign In" logs you in as a demo user and sessions are kept in memory. Good for testing the camera and dashboard.
- For the real thing, copy `.env.example` to `.env` and fill in the MongoDB and Cognito values. Never commit `.env`.

For Cognito on localhost, add `http://localhost:8080/callback` to the app client's **Allowed callback URLs** and `http://localhost:8080/` to **Allowed sign-out URLs**.

## API

| Method | Route | What it does |
|---|---|---|
| GET | /login | Sends the user to Cognito sign-in |
| GET | /signup | Sends the user to Cognito's create-account page |
| GET | /callback | Cognito returns here; the user is signed in |
| GET | /logout | Signs out of the app and Cognito |
| GET | /api/me | Who is signed in |
| POST | /api/sessions | Saves a session for the signed-in user |
| GET | /api/sessions | The signed-in user's sessions, newest first |

`/session.html`, `/dashboard.html` and `/api/sessions` require sign-in. The server sets `user_id` from the Cognito login, so users only ever see their own sessions.

## Deploy on AWS

The camera and Cognito both need **HTTPS**. Elastic Beanstalk's free address is HTTP only, so CloudFront goes in front of it to provide an `https://….cloudfront.net` address.

1. **Zip the app.** Zip the contents of this folder without `node_modules` or `.env` (package.json must be at the top level of the zip).
2. **Elastic Beanstalk.** Create a Standard environment: Node.js platform, Web server, **Single instance**, upload the zip.
3. **Environment properties.** In the environment: Configuration, Updates, monitoring and logging, Environment properties. Add `NODE_ENV=production`, `SESSION_SECRET`, `MONGODB_URI`, `COGNITO_ISSUER`, `COGNITO_DOMAIN`, `COGNITO_CLIENT_ID`, `COGNITO_CLIENT_SECRET`. Leave `BASE_URL` for step 5.
4. **CloudFront.** Create a distribution with origin = the Elastic Beanstalk domain, protocol **HTTP only**, viewer protocol **Redirect HTTP to HTTPS**, allowed methods **GET, HEAD, OPTIONS, PUT, POST, PATCH, DELETE**, cache policy **CachingDisabled**, origin request policy **AllViewerAndCloudFrontHeaders-2022-06**.
5. **BASE_URL.** Set `BASE_URL=https://YOUR-ID.cloudfront.net` in the Elastic Beanstalk environment properties.
6. **Cognito.** In the app client, add `https://YOUR-ID.cloudfront.net/callback` to Allowed callback URLs and `https://YOUR-ID.cloudfront.net/` to Allowed sign-out URLs.
7. **MongoDB Atlas.** Network Access: add the Elastic Beanstalk instance's Elastic IP.
8. Open the CloudFront address and sign in.
