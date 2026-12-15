// ==UserScript==
// @name         Line Gap - book loader
// @namespace    linegap
// @version      2.4
// @description  Feeds Esports Line Gap: loads PrizePicks from your browser, and passes along the Betr and Pick6 lines your own open tabs already show you.
// @match        https://bitter-firefly-1a33.luke-blasig.workers.dev/*
// @match        https://apps.betr.app/*
// @match        https://pick6.draftkings.com/*
// @match        https://parlayplay.io/*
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

  /* ---------- On a ParlayPlay tab: read the line cards shown on the page ---------- */
  if (host === "parlayplay.io") {
    const ESPORTS = /^(csgo|cs2|cs|lol|league|valorant|val|dota ?2?|cod|call of duty|r6|rainbow ?6|halo|rocket league|apex)$/i;
    const startOf = (txt) => { // "11:00AM", "Wed 8AM", "Wed 4PM"
      const m = String(txt || "").match(/(?:(Sun|Mon|Tue|Wed|Thu|Fri|Sat)\s+)?(\d{1,2})(?::(\d{2}))?\s*(AM|PM)/i); if (!m) return null;
      const now = new Date(), d = new Date(now);
      d.setHours((+m[2] % 12) + (/pm/i.test(m[4]) ? 12 : 0), +(m[3] || 0), 0, 0);
      if (m[1]) d.setDate(d.getDate() + ((["Sun","Mon","Tue","Wed","Thu","Fri","Sat"].indexOf(m[1].slice(0, 3)) - now.getDay() + 7) % 7));
      return d.toISOString();
    };
    function sportNow() { const b = [...document.querySelectorAll("button,[role=button],a")].find((x) => ESPORTS.test((x.innerText || "").trim()) && /active|selected|bg-black|dark/i.test(x.className + " " + (x.getAttribute("aria-pressed") || "") + " " + (x.getAttribute("aria-selected") || ""))); return b ? b.innerText.trim() : null; }
    function readCards() {
      // game chips at the top: "BBL / WROTBERR / 11:00AM"
      const times = {};
      for (const el of document.querySelectorAll("div,button,a")) { const L = (el.innerText || "").split("\n").map((s) => s.trim()).filter(Boolean);
        if (L.length === 3 && /(AM|PM)$/i.test(L[2]) && L[0].length < 20 && L[1].length < 20) times[(L[0] + "@" + L[1]).toLowerCase()] = startOf(L[2]); }
      const lm = [...document.querySelectorAll("div")].filter((d) => { const t = (d.innerText || "").trim(); return t.length < 60 && /^Less\b/.test(t) && /More/.test(t); });
      const leaf = lm.filter((d) => !lm.some((o) => o !== d && d.contains(o)));
      const out = [];
      for (const d of leaf) {
        let c = d; for (let i = 0; i < 6 && c.parentElement; i++) { c = c.parentElement; if (c.innerText.split("\n").filter((s) => s.trim()).length >= 7) break; }
        const L = c.innerText.split("\n").map((s) => s.trim()).filter(Boolean);
        const li = L.findIndex((s) => /^\d+(\.\d+)?$/.test(s)); if (li < 1) continue;
        const name = L[li - 1], line = parseFloat(L[li]), stat = L[li + 1] || "", match = L[li + 2] || "";
        if (!/kill|headshot|assist|death|map/i.test(stat)) continue; // esports props only
        const lessI = L.indexOf("Less"), moreI = L.indexOf("More");
        const mult = (i) => (i >= 0 ? parseFloat(L[i + 1]) : NaN);
        // ParlayPlay doesn't say which maps: one-map lines are small, two-map lines are big
        const two = /headshot/i.test(stat) ? line >= 10 : line >= 20;
        const [a, b] = match.split("@");
        out.push({ name, line, stat: (two ? "Maps 1+2 " : "Map 1 ") + stat, leagueRaw: "CS2",
          team: "", opp: "", match: a && b ? `${a} vs ${b}` : match, start: times[match.toLowerCase()] || null,
          side: lessI >= 0 && moreI >= 0 ? "both" : moreI >= 0 ? "over" : "under",
          overMult: Number.isFinite(mult(moreI)) ? mult(moreI) : null, underMult: Number.isFinite(mult(lessI)) ? mult(lessI) : null });
      }
      return out;
    }
    function save() {
      const rows = readCards(); if (!rows.length) return;
      const cap = GM_getValue("cap:pl") || {}, map = cap.map || {}, now = Date.now();
      for (const r of rows) map[`${r.name}|${r.stat}|${r.match}`] = { ...r, seen: now };
      for (const [k, r] of Object.entries(map)) if (now - r.seen > 8 * 3600e3 || (r.start && Date.parse(r.start) < now - 2 * 3600e3)) delete map[k];
      GM_setValue("cap:pl", { at: now, map });
    }
    // In the background: open the esports board if needed, then flip through its prop tabs (Kills, Headshots)
    let step = 0;
    function cycle() {
      if (!document.hidden) return;
      const btns = [...document.querySelectorAll("button,[role=button],a")];
      const sports = btns.filter((x) => ESPORTS.test((x.innerText || "").trim()) && x.offsetParent !== null);
      const props = btns.filter((x) => /^(Kills|Headshots|Assists|Deaths)$/i.test((x.innerText || "").trim()));
      if (!props.length && sports.length) { sports[0].click(); return; }
      if (props.length) { step = (step + 1) % props.length; props[step].click(); }
      if (sports.length > 1 && step === 0) { const i = (sports.findIndex((s) => s.innerText.trim() === sportNow()) + 1) % sports.length; sports[i].click(); }
    }
    // When the page opens on another sport (it starts on NBA), switch to the esports board once
    let tries = 0;
    const toEsports = setInterval(() => {
      if (++tries > 20) return clearInterval(toEsports);
      const hasCards = [...document.querySelectorAll("button")].some((x) => /^(Kills|Headshots)$/i.test((x.innerText || "").trim()));
      if (hasCards) return clearInterval(toEsports);
      const b = [...document.querySelectorAll("button")].find((x) => ESPORTS.test((x.innerText || "").trim()) && x.offsetParent !== null);
      if (b) { b.click(); clearInterval(toEsports); }
    }, 1000);
    setInterval(save, 3000);
    setInterval(cycle, 5000);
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
  function all() { loadPP(); sendBook("bt"); sendBook("dk"); sendBook("pl"); }
  window.addEventListener("message", (e) => { if (e.source === window && e.data && e.data.type === "linegap-need-pp") all(); });
  GM_addValueChangeListener("cap:bt", () => sendBook("bt"));
  GM_addValueChangeListener("cap:dk", () => sendBook("dk"));
  GM_addValueChangeListener("cap:pl", () => sendBook("pl"));
  const start = () => { send({ type: "linegap-pp-status", status: "installed" }); send({ type: "linegap-addon", version: "2.4" }); all(); };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
