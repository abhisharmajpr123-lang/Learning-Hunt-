// Serves the Vite build from the Sites asset store, proxies /api/* to the
// Express API on Render, and falls back to index.html so React Router deep
// links work on a hard refresh.
const API_ORIGIN = "https://learn-hunt-api.onrender.com";

export default {
  async fetch(request, env) {
    const { pathname, search } = new URL(request.url);

    if (pathname === "/api" || pathname.startsWith("/api/")) {
      const target = new URL(pathname + search, API_ORIGIN);
      const hasBody = request.method !== "GET" && request.method !== "HEAD";

      return fetch(target, {
        method: request.method,
        headers: request.headers,
        body: hasBody ? request.body : undefined,
        redirect: "manual",
      });
    }

    const response = await env.ASSETS.fetch(request);

    if (response.status !== 404 || request.method !== "GET" || pathname.includes(".")) {
      return response;
    }

    const indexResponse = await env.ASSETS.fetch(
      new Request(new URL("/index.html", request.url), request)
    );

    if (indexResponse.status === 404) {
      return response;
    }

    return new Response(indexResponse.body, {
      status: 200,
      headers: indexResponse.headers,
    });
  },
};
