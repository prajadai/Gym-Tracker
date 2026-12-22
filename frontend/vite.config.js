import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react(), {
    name: "offline-workout",
    generateBundle(options, bundle) {
      const assets = Object.keys(bundle).filter(file => /\.(css|js)$/.test(file));
      const version = "nextrep-" + assets.join("/");
      this.emitFile({type:"asset", fileName:"sw.js", source:`
        const version = ${JSON.stringify(version)};
        self.addEventListener("install", event => event.waitUntil(
          caches.open(version).then(cache => cache.addAll(${JSON.stringify(["/", ...assets.map(f => "/" + f)])}))
        ));
        self.addEventListener("activate", event => event.waitUntil(
          caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith("nextrep-") && k !== version).map(k => caches.delete(k))))
            .then(() => self.clients.claim())
        ));
        self.addEventListener("fetch", event => {
          if (event.request.method !== "GET" || new URL(event.request.url).origin !== self.location.origin) return;
          if (event.request.mode === "navigate") event.respondWith(fetch(event.request).catch(() => caches.match("/")));
          else if (new URL(event.request.url).pathname.startsWith("/assets/")) event.respondWith(caches.match(event.request).then(hit => hit || fetch(event.request)));
        });
      `});
    }
  }],
  server: { port: 5173 },
});
