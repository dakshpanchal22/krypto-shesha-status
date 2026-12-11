// Krypto Shesha project status. Static page, no build step: it reads a plan file from this repo, the terminal's
// commits from GitHub's public API, the terminal's served build from the terminal's own index.html, the collector
// from the worker's /api/health, and pings each venue and source from this browser.
// Every number carries its age or its source. Something not measured says so instead of showing a zero.

const TERMINAL = "https://dakshpanchal22.github.io/crypto-terminal/";
const API = "https://krypto-shesha-api.dakshp5455.workers.dev";
const REPO = "dakshpanchal22/crypto-terminal";
const COMMITS_KEY = "ks.commits.v1";
const COMMITS_TTL = 10 * 60 * 1000;
const HEALTH_KEY = "ks.providerHealth.v1";

const PROVIDERS = [
  ["coingecko", "CoinGecko", "https://api.coingecko.com/api/v3/ping"],
  ["coinpaprika", "CoinPaprika", "https://api.coinpaprika.com/v1/global"],
  ["geckoterminal", "GeckoTerminal", "https://api.geckoterminal.com/api/v2/networks"],
  ["dexscreener", "DexScreener", "https://api.dexscreener.com/token-boosts/latest/v1"],
  ["defillama", "DefiLlama", "https://api.llama.fi/tvl/ethereum"],
  ["deribit", "Deribit", "https://www.deribit.com/api/v2/public/get_time"],
  ["blockscout", "Blockscout (Ethereum)", "https://eth.blockscout.com/api/v2/stats"],
  ["mempool", "mempool.space", "https://mempool.space/api/blocks/tip/height"],
  ["okx", "OKX", "https://www.okx.com/api/v5/public/time"],
  ["coinbase", "Coinbase Exchange", "https://api.exchange.coinbase.com/time"],
  ["binance", "Binance spot (data-api.binance.vision)", "https://data-api.binance.vision/api/v3/ping"],
  ["bitget", "Bitget", "https://api.bitget.com/api/v2/public/time"],
  ["gate", "Gate.io", "https://api.gateio.ws/api/v4/spot/time"],
  ["kraken", "Kraken", "https://api.kraken.com/0/public/Ticker?pair=XBTUSDT"],
  ["kucoin", "KuCoin", "https://api.kucoin.com/api/v1/prices"],
  ["bybit", "Bybit", "https://api.bybit.com/v5/market/tickers?category=spot&symbol=BTCUSDT"],
  ["mexc", "MEXC", "https://api.mexc.com/api/v3/ticker/24hr?symbol=BTCUSDT"],
];

const app = document.getElementById("app");
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const age = (ms) => {
  if (ms === null || ms === undefined) return "never";
  const s = Math.max(0, Math.round((Date.now() - ms) / 1000));
  return s < 90 ? s + "s ago" : s < 5400 ? Math.round(s / 60) + " min ago" : Math.round(s / 3600) + " h ago";
};
const when = (ms) => (ms ? new Date(ms).toLocaleString() : "never");

function section(plan) {
  const card = (cls, title, items, key) => `
    <div class="card ${cls}">
      <h2>${title} <span class="dim">(${items.length})</span></h2>
      ${items.length === 0
        ? '<p class="small dim">Nothing listed here in the plan file.</p>'
        : "<ul>" + items.map((i) => `<li><b>${esc(i.title)}</b><div class="d">${esc(i.evidence ?? i.detail ?? "")}</div></li>`).join("") + "</ul>"}
    </div>`;
  return `
  <div class="card head">
    <h2>Project status</h2>
    <p class="small">${esc(plan.what)}</p>
    <p class="small dim">Focus now: <b>${esc(plan.focus)}</b></p>
    <p class="small dim">Plan file last edited ${esc(when(Date.parse(plan.updated)))}. <a href="${TERMINAL}#/terminal">open the chart terminal</a>.</p>
  </div>
  <div class="grid">
    ${card("done", "Done, deployed and proven", plan.done)}
    ${card("now", "Being worked on now", plan.inProgress)}
    ${card("next", "Next", plan.next)}
    ${card("miss", "Still missing", plan.missing)}
  </div>`;
}

function codeShell(plan) {
  return `
  <div class="card" id="code">
    <h2>The code</h2>
    <p class="small">Terminal build being served: <b id="served">reading it off the terminal's own page...</b></p>
    <p class="small dim">Read from the terminal's index.html just now, so it is the build a visitor is running. GitHub Pages rebuilds on every push to main; there is no separate deploy timestamp to read, and this page will not invent one.</p>
    <p class="small">Tests: <b>${plan.tests.count}</b> in ${plan.tests.files} files, recorded ${esc(when(Date.parse(plan.tests.at)))}. <span class="dim">${esc(plan.tests.how)}</span></p>
    <h3>Recent commits</h3>
    <div id="commits"><p class="small dim">Reading the commits from GitHub...</p></div>
  </div>`;
}

function pipelineShell() {
  return `
  <div class="card" id="pipe">
    <h2>The data pipeline</h2>
    <div id="collector"><p class="small dim">Reading the collector's health route...</p></div>
    <h3>Venues and sources, pinged from this browser now</h3>
    <div id="venues"><p class="small dim">Pinging each venue and source...</p></div>
  </div>`;
}

function fixShell(plan) {
  return `
  <div class="card">
    <h2>What broke and what was fixed</h2>
    ${plan.recent.length === 0
      ? '<p class="small dim">Nothing listed in the plan file.</p>'
      : "<ul>" + plan.recent.map((r) => `<li><span class="dim small">${esc(when(Date.parse(r.at)))}</span> ${esc(r.what)}</li>`).join("") + "</ul>"}
  </div>`;
}

async function loadPlan() {
  try {
    const r = await fetch("plan.json", { cache: "no-store" });
    if (!r.ok) throw new Error("HTTP " + r.status);
    return await r.json();
  } catch (e) {
    return null;
  }
}

async function loadCommits() {
  const el = document.getElementById("commits");
  let cached = null;
  try { cached = JSON.parse(localStorage.getItem(COMMITS_KEY) || "null"); } catch { cached = null; }
  const paint = (items, at) => {
    el.innerHTML = "<ol>" + items.map((c) =>
      `<li><a href="${esc(c.url)}" target="_blank" rel="noreferrer"><code>${esc(c.sha)}</code></a> <span class="small">${esc(c.message)}</span> <span class="dim small">${esc(when(Date.parse(c.date)))}</span></li>`).join("") + "</ol>" +
      `<p class="small dim">Cached ${esc(age(at))}; refreshed at most every 10 minutes so the page cannot hammer GitHub's public API.</p>`;
  };
  if (cached && Array.isArray(cached.items) && cached.items.length) {
    paint(cached.items, cached.at);
    if (Date.now() - cached.at < COMMITS_TTL) return;
  }
  try {
    const r = await fetch(`https://api.github.com/repos/${REPO}/commits?per_page=8`, { headers: { accept: "application/vnd.github+json" } });
    if (r.status === 403 || r.status === 429) throw new Error("rate limited by GitHub, which allows 60 unauthenticated reads an hour from one address");
    if (!r.ok) throw new Error("HTTP " + r.status);
    const j = await r.json();
    const items = j.map((c) => ({ sha: String(c.sha).slice(0, 7), message: String(c.commit.message).split("\n")[0], date: c.commit.author.date, url: c.html_url }));
    try { localStorage.setItem(COMMITS_KEY, JSON.stringify({ at: Date.now(), items })); } catch {}
    paint(items, Date.now());
  } catch (e) {
    if (!cached || !cached.items?.length) {
      el.innerHTML = `<p class="small warn">Could not read the commit list: ${esc(e.message)}. Nothing here is a claim about the repository. <button data-retry="commits">Try again</button></p>`;
    } else {
      el.insertAdjacentHTML("beforeend", `<p class="small warn">Could not refresh: ${esc(e.message)}. Showing the cached list above.</p>`);
    }
  }
}

async function loadServedBuild() {
  const el = document.getElementById("served");
  try {
    const r = await fetch(TERMINAL, { cache: "no-store" });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const t = await r.text();
    const m = t.match(/assets\/index-[A-Za-z0-9_-]+\.js/);
    if (!m) throw new Error("no bundle name in the terminal's page");
    el.innerHTML = `<b>${esc(m[0].split("/").pop())}</b> <span class="dim">— read from the terminal's index.html just now.</span>`;
  } catch (e) {
    el.innerHTML = `<span class="warn">could not be read (${esc(e.message)}). This page will not guess it.</span> <button data-retry="served">Try again</button>`;
  }
}

async function loadCollector() {
  const el = document.getElementById("collector");
  try {
    const r = await fetch(API + "/api/health", { cache: "no-store" });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const j = await r.json();
    const lr = j.lastRun;
    const lastAge = j.last ? Math.round((Date.now() / 1000 - j.last)) : null;
    el.innerHTML = `
      <p class="small">Collector last ran <b>${esc(lr ? when(lr.ts * 1000) : "never recorded")}</b>${lr ? ` and wrote <b>${lr.ok}</b> symbol${lr.ok === 1 ? "" : "s"}${lr.failed > 0 ? ` <span class="warn">with ${lr.failed} failed</span>` : ", none failed"}${lr.errors && lr.errors.length ? ` <span class="dim">(${esc(lr.errors.join("; "))})</span>` : ""}` : ""}.</p>
      <p class="small">Rows stored: <b>${esc(j.snapshots)}</b>, newest sample ${lastAge === null ? "none" : `<b>${lastAge}s</b> old`}. <span class="dim">A sample older than ten minutes means the collector has stopped.</span></p>
      <p class="small dim">Derivative samples: ${j.deriv && !j.deriv.error ? `${esc(j.deriv.samples)}, newest ${j.deriv.last ? Math.round(Date.now() / 1000 - j.deriv.last) + "s old" : "none"}` : esc(j.deriv?.error ?? "not reported")}. Tracked symbols: ${esc((j.symbols || []).join(", ") || "none reported")}.</p>`;
  } catch (e) {
    el.innerHTML = `<p class="small warn">Could not read the collector's health route (${esc(e.message)}). Nothing here is current. <button data-retry="collector">Try again</button></p>`;
  }
}

function loadHistory() {
  try { return JSON.parse(localStorage.getItem(HEALTH_KEY) || "{}"); } catch { return {}; }
}

async function pingAll() {
  const el = document.getElementById("venues");
  const hist = loadHistory();
  const results = await Promise.all(PROVIDERS.map(async ([id, name, url]) => {
    const at = Date.now();
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 8000);
    try {
      const t0 = performance.now();
      const r = await fetch(url, { signal: ctl.signal, cache: "no-store" });
      return { id, name, at, ok: r.ok, status: r.status, ms: Math.round(performance.now() - t0) };
    } catch {
      return { id, name, at, ok: false, status: null, ms: null };
    } finally { clearTimeout(timer); }
  }));
  for (const r of results) {
    const list = (hist[r.id] || []).concat([r]).slice(-30);
    hist[r.id] = list;
  }
  try { localStorage.setItem(HEALTH_KEY, JSON.stringify(hist)); } catch {}
  const failing = results.filter((r) => !r.ok);
  const rows = results.map((r) => {
    const lastOk = (hist[r.id] || []).slice().reverse().find((x) => x.ok);
    return `<tr class="${r.ok ? "" : "badrow"}"><td>${esc(r.name)}</td><td class="dim">${esc(age(r.at))}</td><td>${r.ok ? `answered${r.ms !== null ? ` in ${r.ms} ms` : ""}` : r.status === 429 ? "rate limited" : "no answer"}</td><td class="dim">${lastOk ? esc(age(lastOk.at)) : "never in this browser"}</td></tr>`;
  }).join("");
  el.innerHTML = `
    <p class="small">${failing.length === 0
      ? '<span class="dim">Every source answered on the last check. That is one check from this browser, not a claim about the venue\'s global status.</span>'
      : `<span class="warn">${failing.length} of ${results.length} did not answer on the last check: ${esc(failing.map((f) => f.name).join(", "))}.</span> <button data-retry="venues">Check again</button>`}</p>
    <div class="wrap"><table><thead><tr><th>Source</th><th>Last check</th><th>Answer</th><th>Last success</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

async function boot() {
  const plan = await loadPlan();
  if (!plan) {
    app.innerHTML = `<div class="card"><p class="small warn">Could not read the plan file from this repo, so this page has nothing to say about the project. <button data-retry="boot">Try again</button></p></div>`;
    return;
  }
  app.innerHTML = section(plan) + codeShell(plan) + pipelineShell() + fixShell(plan);
  loadServedBuild();
  loadCommits();
  loadCollector();
  pingAll();
}

document.addEventListener("click", (e) => {
  const t = e.target.closest("[data-retry]");
  if (!t) return;
  const what = t.getAttribute("data-retry");
  if (what === "boot") boot();
  if (what === "served") loadServedBuild();
  if (what === "commits") loadCommits();
  if (what === "collector") loadCollector();
  if (what === "venues") pingAll();
});

boot();
