import "./style.css";
import { prepareBoard, renderBoard as paintBoard } from "board-json";
import {
  APP_LINKS,
  LINKS,
  boardModel,
  emptyBoardMessage,
  hasBoardData,
  isValidPayload,
} from "./domain.js";
import {
  BOARD_HEIGHT,
  BOARD_JSON_STYLE,
  BOARD_WIDTH,
  boardJsonFromModel,
} from "./board-json.js";
import {
  authErrorOf,
  authFailureState,
  buildApiUrl,
  buildShareUrl,
  initialAuthState,
} from "./auth.js";

// The aggregate endpoint is public information (it is in the
// widget repository); the token is not. It is delivered by the GAS
// only after Google sign-in or a magic link, and kept in memory.
const PRODUCTION_API_URL =
  "https://script.google.com/macros/s/AKfycbyngGfs0vCjwhU-v6EALKaU-HAoQA4CQl5EzwGyXS-fd_sMKpwPj-XtRmyfCHJldHwYfQ/exec";
const IS_STAGING = import.meta.env.VITE_STAGING === "1";
const API_URL =
  import.meta.env.VITE_GAS_ENDPOINT || (IS_STAGING ? "" : PRODUCTION_API_URL);
const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || "";

// Storage keys are environment-scoped, like the other apps, so a
// staging build never reads or overwrites production sessions.
const key = (base) => (IS_STAGING ? `${base}:staging` : base);
const SESSION_KEY = key("smartboard-session-token");
const SESSION_EXPIRES_KEY = key("smartboard-session-expires-at");
const SHARE_KEY = key("smartboard-share-token");

// The aggregate is cached for 2 minutes in the GAS and each rebuild
// calls every source GAS, so refresh gently: every 5 minutes, and
// when the tab becomes visible again after being hidden that long.
const REFRESH_MS = 5 * 60 * 1000;

const app = document.getElementById("app");

// Prototype switch: ?renderer=board-json draws the same model as a
// Board JSON v1 canvas with transparent link overlays. The DOM
// board stays the default; login/token delivery are unchanged.
const USE_BOARD_JSON =
  new URLSearchParams(window.location.search).get("renderer") === "board-json";
let boardResizeObserver = null;

const state = {
  mode: "none", // "none" | "owner" | "share"
  shareExpired: false,
  loginError: "",
  exchanging: false,
  statusboardToken: "",
  data: null,
  loading: false,
  loadError: "",
  issuedShareUrl: "",
  toolsBusy: false,
  toolsError: "",
  lastLoadedAt: 0,
};

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function link(className, href, label) {
  const node = el("a", className);
  node.href = href;
  node.setAttribute("aria-label", label);
  node.title = label;
  return node;
}

async function fetchAction(action, params = {}) {
  const response = await fetch(buildApiUrl(API_URL, { action, ...params }));
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

function authParams() {
  if (state.mode === "owner") {
    return { session_token: localStorage.getItem(SESSION_KEY) || "" };
  }
  return { share_token: sessionStorage.getItem(SHARE_KEY) || "" };
}

function handleAuthFailure() {
  const next = authFailureState(state.mode);
  if (state.mode === "owner") {
    localStorage.removeItem(SESSION_KEY);
    localStorage.removeItem(SESSION_EXPIRES_KEY);
  } else {
    sessionStorage.removeItem(SHARE_KEY);
  }
  state.mode = next.mode;
  state.shareExpired = next.shareExpired;
  state.statusboardToken = "";
  state.data = null;
  state.loading = false;
  render();
}

// Ask the GAS for the aggregate token (signed-in sessions only),
// then load the board data with it. Nothing is shown before that:
// an unauthenticated visitor only ever sees the login gate.
async function loadBoard() {
  if (!API_URL) {
    state.loadError = "APIエンドポイントが未設定です。";
    render();
    return;
  }
  state.loading = true;
  if (!state.data) render();
  try {
    if (!state.statusboardToken) {
      const delivered = await fetchAction("smartboard_token", authParams());
      if (authErrorOf(delivered)) {
        handleAuthFailure();
        return;
      }
      if (!delivered.statusboard_token) throw new Error("no token delivered");
      state.statusboardToken = delivered.statusboard_token;
    }
    const response = await fetch(
      buildApiUrl(API_URL, { token: state.statusboardToken, t: String(Date.now()) })
    );
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const payload = await response.json();
    if (!isValidPayload(payload)) throw new Error("invalid payload");
    const emptyMessage = emptyBoardMessage(payload);
    if (emptyMessage) {
      // A valid payload with every section null (unconfigured
      // staging sources, a fetchAll-level failure, ...) is a load
      // failure, not a board full of "—". Keep the last good board
      // when there is one, and say why it is not updating.
      state.loadError = emptyMessage;
      if (!hasBoardData(state.data)) state.data = payload;
    } else {
      state.data = payload;
      state.loadError = "";
    }
    state.lastLoadedAt = Date.now();
  } catch (err) {
    // Keep the last good board on screen, with the failure shown
    // under it so a stale board is never silent.
    state.loadError = "データを読み込めませんでした。";
  }
  state.loading = false;
  render();
}

async function handleGoogleCredential(response) {
  state.exchanging = true;
  state.loginError = "";
  render();
  try {
    const json = await fetchAction("exchange_session", {
      id_token: response.credential,
    });
    if (authErrorOf(json) || !json.session_token) {
      state.loginError = "このアカウントでは利用できません。";
      return;
    }
    localStorage.setItem(SESSION_KEY, json.session_token);
    localStorage.setItem(SESSION_EXPIRES_KEY, json.expires_at || "");
    state.mode = "owner";
    state.shareExpired = false;
    await loadBoard();
  } catch (err) {
    state.loginError = "ログインに失敗しました。もう一度お試しください。";
  } finally {
    state.exchanging = false;
    render();
  }
}

function renderGoogleButton(root) {
  if (!GOOGLE_CLIENT_ID || !window.google?.accounts?.id) return;
  root.innerHTML = "";
  window.google.accounts.id.initialize({
    client_id: GOOGLE_CLIENT_ID,
    callback: handleGoogleCredential,
  });
  window.google.accounts.id.renderButton(root, {
    theme: "filled_black",
    size: "large",
    shape: "pill",
    text: "signin_with",
  });
}

function loadGoogleScript(root) {
  if (window.google?.accounts?.id) {
    renderGoogleButton(root);
    return;
  }
  const script = document.createElement("script");
  script.src = "https://accounts.google.com/gsi/client";
  script.async = true;
  script.onload = () => renderGoogleButton(root);
  script.onerror = () => {
    state.loginError =
      "Googleログインスクリプトの読み込みに失敗しました。再読み込みしてください。";
    render();
  };
  document.head.appendChild(script);
}

async function issueShare() {
  state.toolsBusy = true;
  state.toolsError = "";
  render();
  try {
    const json = await fetchAction("issue_share", authParams());
    if (authErrorOf(json)) {
      handleAuthFailure();
      return;
    }
    if (!json.share_token) throw new Error("no share token");
    const base = `${window.location.origin}${import.meta.env.BASE_URL}`;
    state.issuedShareUrl = buildShareUrl(base, json.share_token);
  } catch (err) {
    state.toolsError = "マジックリンクを発行できませんでした。";
  } finally {
    state.toolsBusy = false;
    render();
  }
}

async function revokeShare() {
  state.toolsBusy = true;
  state.toolsError = "";
  render();
  try {
    const json = await fetchAction("revoke_share", authParams());
    if (authErrorOf(json)) {
      handleAuthFailure();
      return;
    }
    state.issuedShareUrl = "";
  } catch (err) {
    state.toolsError = "マジックリンクを無効化できませんでした。";
  } finally {
    state.toolsBusy = false;
    render();
  }
}

async function signOut() {
  const sessionToken = localStorage.getItem(SESSION_KEY) || "";
  localStorage.removeItem(SESSION_KEY);
  localStorage.removeItem(SESSION_EXPIRES_KEY);
  sessionStorage.removeItem(SHARE_KEY);
  state.mode = "none";
  state.shareExpired = false;
  state.statusboardToken = "";
  state.data = null;
  state.issuedShareUrl = "";
  render();
  if (sessionToken && API_URL) {
    try {
      await fetchAction("revoke_session", { session_token: sessionToken });
    } catch (err) {
      // The local session is already gone; revocation is best effort.
    }
  }
}

function renderGate() {
  const gate = el("section", "gate");
  if (state.shareExpired) {
    gate.append(el("h1", "", "リンクの有効期限が切れています"));
    gate.append(el("p", "", "新しいマジックリンクを発行するか、Googleでログインしてください。"));
  } else {
    gate.append(el("h1", "", "Googleログインが必要です"));
    gate.append(el("p", "", "Smartboardは本人専用です。"));
  }
  if (state.loginError) gate.append(el("p", "error", state.loginError));
  if (!GOOGLE_CLIENT_ID) {
    gate.append(el("p", "error", "Googleログインが未設定です。"));
  } else {
    const button = el("div", "google-button");
    if (state.exchanging) button.append(el("p", "", "ログイン中です…"));
    gate.append(button);
    loadGoogleScript(button);
  }
  app.replaceChildren(gate);
}

function renderCanvasBoard(model) {
  const { board, links } = boardJsonFromModel(model);
  const wrap = el("section", "board-canvas-wrap");
  wrap.setAttribute("aria-label", "Smartboard");
  const canvas = el("canvas", "board-canvas");
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "Smartboard（board-json描画）");
  wrap.append(canvas);
  for (const item of links) {
    const anchor = link("board-link", item.href, item.label);
    anchor.style.left = `${(item.x / BOARD_WIDTH) * 100}%`;
    anchor.style.top = `${(item.y / BOARD_HEIGHT) * 100}%`;
    anchor.style.width = `${(item.w / BOARD_WIDTH) * 100}%`;
    anchor.style.height = `${(item.h / BOARD_HEIGHT) * 100}%`;
    wrap.append(anchor);
  }
  prepareBoard(board).then((scene) => {
    if (boardResizeObserver) boardResizeObserver.disconnect();
    const paint = () => {
      if (!canvas.isConnected) return;
      paintBoard(canvas, scene, {
        width: wrap.clientWidth,
        height: wrap.clientHeight,
        pixelRatio: window.devicePixelRatio || 1,
        style: BOARD_JSON_STYLE,
      });
    };
    boardResizeObserver = new ResizeObserver(paint);
    boardResizeObserver.observe(wrap);
    paint();
  });
  return wrap;
}

function renderBoard() {
  const model = boardModel(state.data, new Date());
  if (USE_BOARD_JSON) {
    const nodes = [renderCanvasBoard(model)];
    if (state.loadError) {
      nodes.push(el("p", "owner-tools", state.loadError));
    }
    if (state.mode === "owner") {
      nodes.push(renderOwnerTools());
    }
    app.replaceChildren(...nodes);
    return;
  }
  const board = el("section", "board");
  board.setAttribute("aria-label", "Smartboard");

  const left = el("div", "left");
  const topRow = link("top-row", LINKS.weather, "天気");
  const datePill = el("span", "date-pill");
  datePill.append(el("span", "date-dow", model.header.dow));
  datePill.append(el("span", "date-day", model.header.day));
  topRow.append(datePill);
  const weather = el("span", "weather");
  if (model.weather) {
    weather.append(el("span", "", model.weather.icon));
    weather.append(el("span", "", model.weather.temp));
    weather.append(el("span", "precip", model.weather.precip));
  } else {
    weather.append(el("span", "", model.weatherFallback));
  }
  topRow.append(weather);
  left.append(topRow);

  const events = link("events", LINKS.calendar, "予定");
  if (model.showEventHeading) {
    events.append(el("div", "events-heading", "予定"));
  }
  for (const line of model.eventLines) {
    events.append(el("div", "event-line", line));
  }
  left.append(events);
  board.append(left);

  const right = el("div", "right");
  const snsRow = el("div", "pill-row");
  if (model.snsBadges) {
    for (const sns of model.snsBadges) {
      const pill = link(
        `pill${sns.muted ? "" : " positive"}`,
        sns.url,
        `${sns.label} 未読 ${sns.text}`
      );
      const icon = el("span", "", sns.icon);
      icon.style.color = sns.color;
      pill.append(icon);
      pill.append(el("span", "", sns.text));
      snsRow.append(pill);
    }
  } else {
    const pill = link("pill", LINKS.reader, "SNS未読");
    const badge = el(
      "span",
      `badge${model.snsFallbackBadge.muted ? "" : " positive-badge"}`,
      model.snsFallbackBadge.text
    );
    pill.append(badge);
    snsRow.append(pill);
  }
  right.append(snsRow);

  const assetCard = el("div", "card");
  const assetHalf = link("card-half", LINKS.asset, "資産");
  assetHalf.append(el("span", "cell-label", "資産"));
  assetHalf.append(el("span", "cell-value accent", model.assetText));
  const followerHalf = link("card-half", LINKS.social, "フォロワー数");
  followerHalf.append(el("span", "cell-label", "フォロワー数"));
  followerHalf.append(el("span", "cell-value accent", model.followerText));
  assetCard.append(assetHalf, el("span", "divider"), followerHalf);
  right.append(assetCard);

  const sleepCard = link("card", LINKS.health, "睡眠と歩数");
  const sleepHalf = el("span", "card-half");
  sleepHalf.append(el("span", "cell-label", "睡眠"));
  sleepHalf.append(el("span", "cell-value", model.sleepText));
  const stepsHalf = el("span", "card-half");
  const stepsLabel = el("span", "cell-label");
  stepsLabel.append(el("span", "", "歩数"));
  if (model.sleepStepsDate) {
    stepsLabel.append(el("span", "", model.sleepStepsDate));
  }
  stepsHalf.append(stepsLabel);
  stepsHalf.append(el("span", "cell-value steps", model.stepsText));
  sleepCard.append(sleepHalf, el("span", "divider"), stepsHalf);
  right.append(sleepCard);

  const appRow = el("div", "app-row");
  for (const appLink of APP_LINKS) {
    const pill = link("app-pill", appLink.url, appLink.name);
    pill.style.background = appLink.pill;
    pill.style.color = appLink.color;
    pill.append(el("span", "", appLink.icon));
    appRow.append(pill);
  }
  right.append(appRow);
  board.append(right);

  const nodes = [board];
  if (state.loadError) {
    nodes.push(el("p", "owner-tools", state.loadError));
  }
  if (state.mode === "owner") {
    nodes.push(renderOwnerTools());
  }
  app.replaceChildren(...nodes);
}

function renderOwnerTools() {
  const tools = el("div", "owner-tools");
  const issue = el("button", "", "マジックリンクを発行");
  issue.type = "button";
  issue.disabled = state.toolsBusy;
  issue.addEventListener("click", issueShare);
  const revoke = el("button", "", "マジックリンクを無効化");
  revoke.type = "button";
  revoke.disabled = state.toolsBusy;
  revoke.addEventListener("click", revokeShare);
  const out = el("button", "", "サインアウト");
  out.type = "button";
  out.disabled = state.toolsBusy;
  out.addEventListener("click", signOut);
  tools.append(issue, revoke, out);
  if (state.issuedShareUrl) {
    const input = el("input");
    input.readOnly = true;
    input.value = state.issuedShareUrl;
    input.setAttribute("aria-label", "マジックリンク");
    input.addEventListener("focus", () => input.select());
    tools.append(input);
    tools.append(el("span", "note", "1か月有効です。再発行すると前のリンクは無効になります。"));
  }
  if (state.toolsError) tools.append(el("span", "error", state.toolsError));
  return tools;
}

function render() {
  if (state.mode === "none") {
    renderGate();
  } else if (state.loading && !state.data && !state.loadError) {
    // Before the first load lands (auth exchange included) the
    // board would be all "—", which reads as broken data. Show
    // that it is loading instead; an expired magic link then
    // lands on the gate without flashing an empty board.
    const gate = el("section", "gate");
    gate.append(el("p", "", "読み込み中です…"));
    app.replaceChildren(gate);
  } else {
    renderBoard();
  }
}

function init() {
  // Restore the original path after the GitHub Pages 404 fold.
  if (window.location.search.startsWith("?/")) {
    const path = window.location.search
      .slice(2)
      .split("&")
      .map((part) => part.replace(/~and~/g, "&"))
      .join("?");
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}${path}${window.location.hash}`
    );
  }
  if (IS_STAGING) {
    const banner = el("div", "staging-banner", "ステージング環境です");
    document.body.prepend(banner);
  }
  const initial = initialAuthState({
    hash: window.location.hash,
    sessionToken: localStorage.getItem(SESSION_KEY) || "",
    sessionExpiresAt: localStorage.getItem(SESSION_EXPIRES_KEY) || "",
    shareToken: sessionStorage.getItem(SHARE_KEY) || "",
    nowMs: Date.now(),
  });
  if (initial.clearSession) {
    localStorage.removeItem(SESSION_KEY);
    localStorage.removeItem(SESSION_EXPIRES_KEY);
    if (initial.expiredSession && initial.mode === "none") {
      state.loginError = "ログインの有効期限が切れました。再度ログインしてください。";
    }
  }
  if (initial.storeShareToken) {
    sessionStorage.setItem(SHARE_KEY, initial.storeShareToken);
  }
  if (initial.clearHash) {
    window.history.replaceState(
      null,
      "",
      window.location.pathname + window.location.search
    );
  }
  state.mode = initial.mode;
  render();
  if (state.mode !== "none") loadBoard();
  setInterval(() => {
    if (state.mode !== "none" && !document.hidden) loadBoard();
  }, REFRESH_MS);
  document.addEventListener("visibilitychange", () => {
    if (
      state.mode !== "none" &&
      !document.hidden &&
      Date.now() - state.lastLoadedAt >= REFRESH_MS
    ) {
      loadBoard();
    }
  });
}

init();
