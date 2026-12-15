// ==UserScript==
// @name         Line Gap - book loader
// @namespace    linegap
// @version      2.2
// @description  Feeds Esports Line Gap: loads PrizePicks from your browser, and passes along the Betr and Pick6 lines your own open tabs already show you.
// @match        https://bitter-firefly-1a33.luke-blasig.workers.dev/*
// @match        https://apps.betr.app/*
// @match        https://pick6.draftkings.com/*
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_addValueChangeListener
// @grant        unsafeWindow
// @connect      api.prizepicks.com
// @connect      partner-api.prizepicks.com
// @run-at       document-start
// ==/UserScript==
(function () {
  const host = location.host;

  /* ---------- On a Betr tab: read the line cards shown on the page ---------- */
  if (host === "apps.betr.app") {
    const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    const when = (s) => {
      const m = s.match(/(Sun|Mon|Tue|Wed|Thu|Fri|Sat),?\s+(\d{1,2}):(\d{2})\s*(AM|PM)/i); if (!m) return null;
      const now = new Date(), d = new Date(now);
      d.setHours((+m[2] % 12) + (/pm/i.test(m[4]) ? 12 : 0), +m[3], 0, 0);
      d.setDate(d.getDate() + ((days.indexOf(m[1].slice(0, 3)) - now.getDay() + 7) % 7));
      if (d < now - 3 * 3600e3) d.setDate(d.getDate() + 7);
      return d.toISOString();
    };
    function readCards() {
      const game = (location.pathname.split("/").pop() || "").toUpperCase();
      const divs = [...document.querySelectorAll("div")].filter((d) => { const t = d.innerText || ""; return t.length < 220 && /\nPlayer\n/.test("\n" + t + "\n") && /(More|Less)/.test(t); });
      const cards = divs.filter((d) => !divs.some((o) => o !== d && d.contains(o)));
      const out = [];
      for (const c of cards) {
        const L = c.innerText.split("\n").map((s) => s.trim()).filter(Boolean);
        const pi = L.indexOf("Player"); if (pi < 1) continue;
        const name = L[pi - 1], meta = L[pi + 1] || "", line = parseFloat(L[pi + 2]), stat = L[pi + 3] || "";
        if (!name || !Number.isFinite(line) || !stat) continue;
        const opp = (meta.match(/^vs\s+(.+?)\s+•/) || [])[1] || "";
        const more = L.some((s) => /^More/.test(s)), less = L.some((s) => /Less$/.test(s));
        out.push({ name, stat, line, leagueRaw: game, opp, start: when(meta), side: more && !less ? "over" : less && !more ? "under" : "both" });
      }
      return out;
    }
    function save() {
      const rows = readCards(); if (!rows.length) return;
      const cap = GM_getValue("cap:bt") || {};
      const map = cap.map || {};
      const now = Date.now();
      for (const r of rows) map[`${r.leagueRaw}|${r.name}|${r.stat}|${r.start}`] = { ...r, seen: now };
      for (const [k, r] of Object.entries(map)) if (now - r.seen > 8 * 3600e3 || (r.start && Date.parse(r.start) < now - 2 * 3600e3)) delete map[k];
      GM_setValue("cap:bt", { at: now, map });
    }
    // While the Betr tab is in the background, step through its prop tabs (Kills Map 1, Headshots...) so every line gets read.
    let chipIdx = 0;
    function nextChip() {
      if (!document.hidden) return;
      const chips = [...document.querySelectorAll('button,[role="button"]')].filter((b) => /^(Kills|Headshots|Assists|Deaths|Fantasy|First|Total|Maps?)\b.{0,30}$/i.test((b.innerText || "").trim()));
      if (!chips.length) return;
      chipIdx = (chipIdx + 1) % chips.length;
      chips[chipIdx].click();
    }
    setInterval(save, 3000);
    setInterval(nextChip, 5000);
    return;
  }

  /* ---------- On a Pick6 tab: remember the lines this page loads ---------- */
  if (host === "pick6.draftkings.com") {
    const book = "dk";
    const looksLikeLines = (t) => t && t.length > 300 && /kill|headshot|assist|fantasy|projection|line/i.test(t.slice(0, 400000));
    function keep(url, opName, text) {
      if (!looksLikeLines(text)) return;
      const cap = GM_getValue("cap:" + book) || { items: {} };
      const k = (opName || String(url).split("?")[0]).slice(0, 120);
      cap.items[k] = { at: Date.now(), text: text.length > 4_000_000 ? text.slice(0, 4_000_000) : text };
      // keep only the 12 newest responses
      const keys = Object.keys(cap.items).sort((a, b) => cap.items[b].at - cap.items[a].at);
      for (const old of keys.slice(20)) delete cap.items[old];
      cap.at = Date.now();
      GM_setValue("cap:" + book, cap);
    }
    const W = unsafeWindow;
    const isData = (url) => book === "bt" ? /graphql/.test(url) : /\/api\/|graphql|pick6/.test(url);
    const opOf = (body) => { try { return JSON.parse(body).operationName || ""; } catch { return ""; } };
    const origFetch = W.fetch;
    W.fetch = async function (input, init) {
      const res = await origFetch.apply(this, arguments);
      try {
        const url = typeof input === "string" ? input : input.url;
        if (isData(url)) res.clone().text().then((t) => keep(url, opOf(init && init.body), t)).catch(() => {});
      } catch {}
      return res;
    };
    // Betr streams its lines over a live connection (WebSocket), so listen there too.
    const WS = W.WebSocket;
    if (WS) {
      const Wrapped = function (url, protocols) {
        const ws = protocols === undefined ? new WS(url) : new WS(url, protocols);
        try {
          ws.addEventListener("message", (ev) => {
            const t = typeof ev.data === "string" ? ev.data : "";
            if (t.length < 1500 || !looksLikeLines(t)) return;
            let k = "ws";
            try { const m = JSON.parse(t); k = "ws:" + (m.id || m.operationName || (m.payload && m.payload.id) || ""); } catch {}
            keep(url, k, t);
          });
        } catch {}
        return ws;
      };
      Wrapped.prototype = WS.prototype;
      for (const c of ["CONNECTING", "OPEN", "CLOSING", "CLOSED"]) Wrapped[c] = WS[c];
      W.WebSocket = Wrapped;
    }
    const XO = W.XMLHttpRequest.prototype.open, XS = W.XMLHttpRequest.prototype.send;
    W.XMLHttpRequest.prototype.open = function (m, u) { this.__lgUrl = u; return XO.apply(this, arguments); };
    W.XMLHttpRequest.prototype.send = function (body) {
      if (isData(this.__lgUrl || "")) this.addEventListener("load", () => { try { keep(this.__lgUrl, opOf(body), this.responseText); } catch {} });
      return XS.apply(this, arguments);
    };
    return;
  }

  /* ---------- On the Line Gap page ---------- */
  const send = (msg) => window.postMessage(msg, "*");
  function sendBook(book) {
    const cap = GM_getValue("cap:" + book);
    if (cap && cap.map) send({ type: "linegap-book", book, at: cap.at, rows: Object.values(cap.map) });
    else if (cap && cap.items) send({ type: "linegap-book", book, at: cap.at, items: Object.values(cap.items).map((i) => i.text) });
    else send({ type: "linegap-book-none", book });
  }
  const xhr = typeof GM_xmlhttpRequest === "function" ? GM_xmlhttpRequest : null;
  let busy = false;
  function get(u) {
    return new Promise((res) => xhr({ method: "GET", url: u, headers: { Accept: "application/json" }, timeout: 30000,
      onload: (r) => res(r.status === 200 ? r.responseText : null), onerror: () => res(null), ontimeout: () => res(null) }));
  }
  async function loadPP() {
    if (busy || !xhr) return; busy = true;
    send({ type: "linegap-pp-status", status: "loading" });
    let text = null;
    for (const u of ["https://api.prizepicks.com/projections?per_page=10000&single_stat=true&game_mode=pickem",
                     "https://partner-api.prizepicks.com/projections?per_page=10000&single_stat=true"]) {
      text = await get(u); if (text && text.includes('"projection"')) break; text = null;
    }
    send(text ? { type: "linegap-pp", text } : { type: "linegap-pp-status", status: "failed" });
    busy = false;
  }
  function all() { loadPP(); sendBook("bt"); sendBook("dk"); }
  window.addEventListener("message", (e) => { if (e.source === window && e.data && e.data.type === "linegap-need-pp") all(); });
  GM_addValueChangeListener("cap:bt", () => sendBook("bt"));
  GM_addValueChangeListener("cap:dk", () => sendBook("dk"));
  const start = () => { send({ type: "linegap-pp-status", status: "installed" }); send({ type: "linegap-addon", version: "2.2" }); all(); };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
