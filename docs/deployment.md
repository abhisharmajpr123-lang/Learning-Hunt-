# Deploying Learn Hunt (split deployment)

Learn Hunt is a Vite SPA + Node/Express API + MongoDB app. Freebuff Sites (and most
static hosts) cannot run the Node server or MongoDB, so deploy them separately.

## 1. MongoDB

Use a free MongoDB Atlas cluster (or any MongoDB you control). Copy its connection
string into `MONGODB_URI`.

## 2. API (Node/Express) — Render / Railway / Fly

1. Create a web service from this repo.
2. Build command: `npm install`
3. Start command: `npm run server`
4. Set environment variables:
   - `MONGODB_URI` = your Atlas connection string
   - `JWT_SECRET` = a random 32+ character string (`openssl rand -hex 32`)
   - `JWT_EXPIRES_IN` = `1d` (optional)
   - `CLIENT_ORIGIN` = your frontend origin(s), comma-separated
     (e.g. `https://learn-hunt.vercel.app,https://your-custom-domain`)
   - `PORT` = provided by the host (Render sets this automatically)
5. Verify `GET /health` returns `200` with `database: "connected"`.

A Render Blueprint is included as `render.yaml`.

## 3. Frontend (Vite) — Vercel / Netlify / Cloudflare Pages

1. Build command: `npm run build`
2. Output directory: `dist`
3. Set `VITE_API_URL` to your deployed API URL (no trailing slash), e.g.
   `https://learn-hunt-api.onrender.com`
4. SPA fallback is handled by `vercel.json` (Vercel) — for Netlify add a
   `_redirects` file with `/* /index.html 200`.

## 4. After deploy

- Create a developer/teacher account: sign up, then set its role in MongoDB:
  `db.users.updateOne({ email: "you@example.com" }, { $set: { role: "teacher" } })`
- Re-sign in after changing the role.
- Smoke test: sign up → sign in → open a course → watch a lesson → take an assessment.

## CORS note

The API reads `CLIENT_ORIGIN` as a comma-separated list, so staging and production
origins can both be allowed without code changes.