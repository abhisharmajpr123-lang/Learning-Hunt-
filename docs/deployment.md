# Deploying Learn Hunt

Learn Hunt runs as two services plus a database:

| Piece | Host | URL |
| --- | --- | --- |
| Frontend (Vite SPA) | Freebuff Sites | https://learn-hunt-dhdt5v.freebuff.site |
| API (Node/Express) | Render, free instance, Singapore | https://learn-hunt-api.onrender.com |
| Database | MongoDB Atlas, free M0, AWS Mumbai | `cluster0.ecac7ap.mongodb.net` |

## How the pieces connect

The SPA is built with no hardcoded API URL. In production it calls `/api/...`
on its own origin, and the Sites worker (`deploy/worker.js`) proxies those
requests to the Render API. That keeps the browser on one origin, so no CORS
configuration is needed in production and the API host is not exposed to
clients.

`deploy/worker.js` also serves `index.html` for unknown paths, so React Router
deep links survive a hard refresh.

Locally nothing changes: `npm run dev` still calls `http://localhost:4000`.

## API on Render

- Service `learn-hunt-api`, from `abhisharmajpr123-lang/Learning-Hunt-`.
- Build command `npm install`, start command `npm run server`.
- Health check path `/health`.
- Environment variables: `MONGODB_URI`, `JWT_SECRET` (32+ chars),
  `JWT_EXPIRES_IN=1d`, `CLIENT_ORIGIN`.
- `CLIENT_ORIGIN` is only needed for direct browser access to the API (local
  dev, or tools like curl from a browser). The deployed SPA does not use it.
  It accepts a comma-separated list.
- Free instances sleep after inactivity, so the first request after a quiet
  period can take 30-60 seconds. The frontend proxy waits for it.

Pushing to `main` redeploys the API automatically.

## Frontend on Freebuff Sites

The build output in `dist/` plus `deploy/worker.js` are uploaded using
`sites.manifest.json`. To ship a frontend change:

```bash
npm run build
# deploy the workspace with sites.manifest.json to the "Learn Hunt" site
```

Deploying only uploads static files; it does not rebuild. Always run
`npm run build` first.

## Database

Atlas project **Project 0**, cluster **Cluster0** (M0, Atlas 8.0). Database
name: `learnhunt`.

- Database user: `abhisharmajpr123_db_user`.
- Network access: `0.0.0.0/0` (Render's outbound IPs are not fixed), plus the
  developer's own IP.

## First-run setup

1. Sign up in the app with the account that should administer the site.
2. Promote it in Atlas (Browse Collections → `learnhunt.users`) or with mongosh:

   ```js
   db.users.updateOne({ email: "you@example.com" }, { $set: { role: "developer" } })
   ```

3. Sign out and back in so the new role lands in the session.

## Smoke test

- `GET https://learn-hunt-api.onrender.com/health` → `database: "connected"`.
- Load the frontend, sign up, sign in, open a course, watch a lesson.
- Take an assessment and check it appears under progress.

## Notes

- `vercel.json` is kept for anyone who prefers Vercel; the live deployment does
  not use it.
- `render.yaml` describes the API service as a Blueprint if it ever needs to be
  recreated.
