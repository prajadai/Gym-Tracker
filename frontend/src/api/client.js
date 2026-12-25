const apiRoot = (import.meta.env.VITE_API_URL || "http://localhost:8000").replace(/\/+$/, "");
const API_BASE = apiRoot.endsWith("/api/v1") ? apiRoot : `${apiRoot}/api/v1`;
const TOKEN_KEY = "nextrep_token";
const STICKER_KEY = "nextrep_sticker";
const fitnessStickers = ["💪", "🏋️", "🏃", "🚴", "🥊", "🏊", "🧘", "🤸", "🧗", "🏅", "👟", "🏆"];

function pickSticker() {
  return fitnessStickers[Math.floor(Math.random() * fitnessStickers.length)];
}

let refreshing;
let expiryTimer = null;
let onSessionExpiredCallback = null;

function decodeJwtPayload(token) {
  try {
    const base64Url = token.split(".")[1];
    if (!base64Url) return null;
    const base64 = base64Url.replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(base64));
  } catch {
    return null;
  }
}

void fetch(apiRoot.replace(/\/api\/v1$/, "") + "/").catch(() => {});

export const Api = {
  set onSessionExpired(fn) {
    onSessionExpiredCallback = fn;
  },

  getToken() {
    return localStorage.getItem(TOKEN_KEY);
  },

  owner() {
    return decodeJwtPayload(this.getToken())?.sub;
  },

  async renew() {
    const secret = localStorage.getItem("nextrep_refresh");
    if (!secret) return false;
    if (!refreshing) refreshing = (async () => {
      const response = await fetch(API_BASE + "/auth/refresh", {
        method: "POST", headers: {"Content-Type": "application/json"},
        body: JSON.stringify({refresh_token: secret})
      });
      if (response.status === 401) return false;
      if (!response.ok) throw new Error("Could not reconnect. Try again.");
      const data = await response.json();
      if (secret !== localStorage.getItem("nextrep_refresh")) return false;
      localStorage.setItem(TOKEN_KEY, data.access_token);
      return true;
    })().finally(() => { refreshing = null; });
    return refreshing;
  },

  getSticker() {
    const sticker = localStorage.getItem(STICKER_KEY);
    return fitnessStickers.includes(sticker) ? sticker : fitnessStickers[0];
  },

  setToken(token) {
    localStorage.setItem(STICKER_KEY, pickSticker());
    localStorage.setItem(TOKEN_KEY, token);
    this._scheduleExpiryLogout(token);
  },

  clearToken() {
    const secret = localStorage.getItem("nextrep_refresh");
    localStorage.removeItem("nextrep_refresh");
    if (secret) fetch(API_BASE + "/auth/logout", {method: "POST", headers: {"Content-Type": "application/json"},
      body: JSON.stringify({refresh_token: secret}), keepalive: true}).catch(() => {});
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(STICKER_KEY);
    if (expiryTimer) {
      clearTimeout(expiryTimer);
      expiryTimer = null;
    }
  },

  isAdmin() {
    return decodeJwtPayload(this.getToken())?.is_admin === true;
  },

  isTokenValid() {
    const token = this.getToken();
    if (!token) return false;
    const payload = decodeJwtPayload(token);
    if (!payload || !payload.exp) return true;
    if (localStorage.getItem("nextrep_refresh")) return true;
    return payload.exp * 1000 > Date.now();
  },

  _scheduleExpiryLogout(token) {
    if (expiryTimer) clearTimeout(expiryTimer);
    if (localStorage.getItem("nextrep_refresh")) return;
    const payload = decodeJwtPayload(token);
    if (!payload || !payload.exp) return;

    const msRemaining = payload.exp * 1000 - Date.now();
    if (msRemaining <= 0) {
      this.clearToken();
      if (onSessionExpiredCallback) onSessionExpiredCallback();
      return;
    }

    expiryTimer = setTimeout(() => {
      this.clearToken();
      if (onSessionExpiredCallback) onSessionExpiredCallback();
    }, msRemaining);
  },

  async request(path, options = {}, retried = false) {
    const headers = { ...(options.headers || {}) };
    if (!(options.body instanceof FormData) && !headers["Content-Type"]) {
      headers["Content-Type"] = "application/json";
    }

    const token = this.getToken();
    if (token) {
      headers["Authorization"] = `Bearer ${token}`;
    }

    const started = performance.now();
    const res = await fetch(`${API_BASE}${path}`, { ...options, headers });

    if (path === "/auth/login") {
      const cohort = res.headers.get("X-Login-Cohort") || "unknown";
      performance.measure("nextrep.login." + cohort, {start: started, end: performance.now()});
    }
    if (token && token !== this.getToken() && !path.startsWith("/auth/")) {
      if (decodeJwtPayload(token)?.sub !== this.owner()) throw new Error("Account changed.");
      if (res.status === 401 && !retried) return this.request(path, options, true);
    }
    if (res.status === 401 && token && token === this.getToken() && !path.startsWith("/auth/login")) {
      if (!retried && await this.renew()) return this.request(path, options, true);
      if (token !== this.getToken()) throw new Error("Session changed.");
      this.clearToken();
      if (onSessionExpiredCallback) onSessionExpiredCallback();
      throw new Error("Session expired. Please log in again.");
    }

    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = text;
    }

    if (!res.ok) {
      const detail =
        (data && typeof data === "object" && (data.detail || data.message)) ||
        `Request failed (${res.status})`;
      throw Object.assign(new Error(typeof detail === "string" ? detail : JSON.stringify(detail)), {status: res.status});
    }

    return data;
  },

  // --- Auth ---
  async login(email, password) {
    const form = new URLSearchParams();
    form.append("username", email.trim());
    form.append("password", password);

    const data = await this.request("/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form,
    });
    if (data?.access_token) {
      if (data.refresh_token) localStorage.setItem("nextrep_refresh", data.refresh_token);
      this.setToken(data.access_token);
    }
    return data;
  },

  sendSignupCode(email) {
    return this.request("/auth/signup-code", {
      method: "POST",
      body: JSON.stringify({ email }),
    });
  },

  verifySignupCode(email, code) {
    return this.request("/auth/verify-code", {
      method: "POST",
      body: JSON.stringify({ email, code }),
    });
  },

  register(email, username, password, verificationToken) {
    return this.request("/auth/register", {
      method: "POST",
      body: JSON.stringify({ email, username, password, verification_token: verificationToken }),
    });
  },

  // --- Sessions ---
  listSessions() {
    return this.listPages("/sessions/");
  },

  mergeSessions(targetId, sourceId) {
    return this.request(`/sessions/${targetId}/merge/${sourceId}`, { method: "POST" });
  },

  deleteSession(sessionId) {
    return this.request(`/sessions/${sessionId}`, { method: "DELETE" });
  },

  deleteSet(sessionId, setId) {
    return this.request(`/workout-sets/${sessionId}/${setId}`, { method: "DELETE" });
  },

  getSession(sessionId) {
    return this.request(`/sessions/${sessionId}`);
  },

  createSession(date, notes, name) {
    return this.request("/sessions/", {
      method: "POST",
      body: JSON.stringify({ date, notes: notes || null, name: name?.trim() || null }),
    });
  },

  // --- Exercises ---
  listExercises() {
    return this.listPages("/exercises/");
  },

  async listPages(path) {
    const records = [];
    const limit = 100;
    while (true) {
      const page = await this.request(`${path}?skip=${records.length}&limit=${limit}`);
      records.push(...page);
      if (page.length < limit) return records;
    }
  },

  createExercise(name, muscleGroup) {
    return this.request("/exercises/", {
      method: "POST",
      body: JSON.stringify({ name, muscle_group: muscleGroup || null }),
    });
  },

  // --- Workout Sets ---
  createSet(sessionId, payload) {
    return this.request(`/workout-sets/${sessionId}`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  // --- Analytics & AI Coach ---
  getExerciseProgress(exerciseId) {
    return this.request(`/analytics/progress/${exerciseId}`);
  },

  getExerciseRecommendation(exerciseId) {
    return this.request(`/analytics/recommendation/${exerciseId}`);
  },
};
