import {
  ROOTS, QUALITIES, SCALES, VARIANTS, OPEN_MIDI, PC_NAMES_FLAT,
  chordName, mod12, specFromQuality, diatonicChords, variantSpec,
  collectPatterns, fretNotation, patternLabel, reverseLookup, reverseLookupNotes,
} from "./music.js";
import { playFrets, playNoteAt, playMidi, playProgression, pianoMidisForSpec } from "./audio.js";
import { I18N } from "./i18n.js";
import { createAnalytics } from "./analytics.js";

const $ = (id) => document.getElementById(id);
const store = {
  get(key, fallback) {
    try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; }
    catch { return fallback; }
  },
  set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch {} },
};

// ---- analytics: anonymous allowlisted events (Worker + D1) ----
// Empty endpoint = nothing sent, no visitor ID created. track() callers
// may pass chord names; js/analytics.js drops everything that is not an
// allowlisted coarse property before anything leaves the browser.
const analytics = createAnalytics({
  endpoint: window.GAR_ANALYTICS_ENDPOINT || "",
  localStorage: window.localStorage,
  sessionStorage: window.sessionStorage,
  navigator: window.navigator,
  location: window.location,
  document: window.document,
  innerWidth: window.innerWidth,
  cryptoObj: window.crypto,
  fetchFn: (...args) => window.fetch(...args),
});
function track(event, params = {}) { analytics.track(event, params); }
function renderAnalyticsToggle() {
  const btn = $("analyticsToggle");
  if (!btn) return;
  btn.textContent = t(analytics.optedOut() ? "analyticsOptIn" : "analyticsOptOut");
  btn.setAttribute("aria-pressed", String(analytics.optedOut()));
}
(function initAnalytics() {
  const token = window.GAR_CF_BEACON_TOKEN;
  if (!token) return;
  const s = document.createElement("script");
  s.defer = true;
  s.src = "https://static.cloudflareinsights.com/beacon.min.js";
  s.setAttribute("data-cf-beacon", JSON.stringify({ token }));
  document.head.appendChild(s);
})();

// ---- developer HP link placeholder ----
if (window.GAR_STUDIO_HP_URL) {
  document.querySelectorAll('[data-placeholder="hp"]').forEach((a) => {
    a.href = window.GAR_STUDIO_HP_URL;
    a.removeAttribute("data-placeholder");
    a.removeAttribute("title");
  });
} else {
  document.querySelectorAll('[data-placeholder="hp"]').forEach((a) => {
    a.addEventListener("click", (e) => e.preventDefault());
  });
}

// ---- i18n ----
let lang = store.get("gar-lang", "en");
if (!I18N[lang]) lang = "en";
const t = (key) => (I18N[lang] && I18N[lang][key]) || I18N.en[key] || key;
function applyLang() {
  document.documentElement.lang = lang;
  $("langSelect").value = lang;
  document.querySelectorAll("[data-i18n]").forEach((el) => { el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll("[data-i18n-html]").forEach((el) => { el.innerHTML = t(el.dataset.i18nHtml); });
  $("saveName").placeholder = t("namePlaceholder");
  $("saveMemo").placeholder = t("memoPlaceholder");
  $("feedbackClose").setAttribute("aria-label", t("close"));
  $("feedbackClose").title = t("close");
  $("saveClose").setAttribute("aria-label", t("close"));
  $("saveClose").title = t("close");
  $("shareOpen").setAttribute("aria-label", t("share"));
  $("shareOpen").title = t("share");
  $("shareStatus").textContent = "";
  $("sharePrompt").setAttribute("aria-label", t("share"));
  $("sharePromptClose").setAttribute("aria-label", t("close"));
  $("sharePromptClose").title = t("close");
  $("sharePromptStatus").textContent = "";
  renderAnalyticsToggle();
  $("reversePlay").setAttribute("aria-label", t("hearIt"));
  $("reversePlay").title = t("hearIt");
  renderAll();
}
$("langSelect").addEventListener("change", (e) => {
  lang = e.target.value;
  store.set("gar-lang", lang);
  applyLang();
  track("language_switch", { language: lang });
});

// ---- tabs ----
document.querySelectorAll(".tabs [data-tab]").forEach((btn) => {
  btn.addEventListener("click", () => showTab(btn.dataset.tab));
});
function showTab(name) {
  const leavingCompose = !$("panel-compose").hidden && name !== "compose";
  document.querySelectorAll(".tabs [data-tab]").forEach((b) =>
    b.setAttribute("aria-selected", String(b.dataset.tab === name)));
  ["chords", "reverse", "compose", "saved"].forEach((n) => {
    $("panel-" + n).hidden = n !== name;
  });
  // Leaving the sketchpad stops its playback and returns the button to ▶.
  if (leavingCompose) stopComposePlayback();
  track("tab_view", { tab: name });
}

// Play buttons are a ▶ icon; the words live in aria-label / title.
const playBtn = (attrs) =>
  `<button class="play-icon" type="button" ${attrs} aria-label="${t("hearIt")}" title="${t("hearIt")}">▶</button>`;

// + Compose: store the chord, then a four-pointed iridescent star
// (pink / violet / blue / cyan, primogem-like) twinkles slowly across
// to the Compose tab and bursts into sparkles there — "saved, sparkling".
// The screen itself does NOT switch; you stay where you are.
let starSeq = 0;
const starSVG = () => { const id = "garStarGrad" + (++starSeq); return `<svg viewBox="0 0 100 100" aria-hidden="true">
  <defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#ffd7f4"/><stop offset=".28" stop-color="#ff7ad9"/>
    <stop offset=".55" stop-color="#9d7bff"/><stop offset=".8" stop-color="#5aa8ff"/>
    <stop offset="1" stop-color="#7df0ff"/></linearGradient></defs>
  <path d="M50 0 C57 31 69 43 100 50 C69 57 57 69 50 100 C43 69 31 57 0 50 C31 43 43 31 50 0 Z"
    fill="url(#${id})" stroke="rgba(255,255,255,.85)" stroke-width="2"/>
  <path d="M50 22 C54 39 61 46 78 50 C61 54 54 61 50 78 C46 61 39 54 22 50 C39 46 46 39 50 22 Z"
    fill="rgba(255,255,255,.55)"/>
</svg>`; };
function spawnSparkle(x, y, big = false) {
  const s = document.createElement("div");
  s.className = "compose-sparkle" + (big ? " big" : "");
  s.innerHTML = starSVG();
  const drift = () => (Math.random() - .5) * (big ? 110 : 44);
  s.style.left = x + "px";
  s.style.top = y + "px";
  document.body.appendChild(s);
  const anim = s.animate([
    { transform: "translate(-50%,-50%) scale(.2) rotate(0deg)", opacity: 0 },
    { transform: `translate(calc(-50% + ${drift() * .4}px), calc(-50% + ${drift() * .4}px)) scale(1) rotate(70deg)`, opacity: 1, offset: .35 },
    { transform: `translate(calc(-50% + ${drift()}px), calc(-50% + ${drift()}px)) scale(.15) rotate(160deg)`, opacity: 0 },
  ], { duration: big ? 950 : 700, easing: "ease-out" });
  anim.onfinish = () => s.remove();
}
function addToComposeAnimated(sourceEl, spec, frets, instrument, midis = null) {
  putSlot(spec, frets, instrument, midis);
  const tab = document.querySelector('.tabs [data-tab="compose"]');
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!sourceEl || !tab || reduced) return; // stored; stay on this screen
  const from = sourceEl.getBoundingClientRect();
  const to = tab.getBoundingClientRect();
  const x0 = from.left + from.width / 2, y0 = from.top + from.height / 2;
  const x1 = to.left + to.width / 2, y1 = to.top + to.height / 2;
  const cx = (x0 + x1) / 2, cy = Math.min(y0, y1) - 90; // arc up and over
  const star = document.createElement("div");
  star.className = "fly-to-compose";
  star.innerHTML = starSVG() +
    `<span>${chordName(spec)}${spec.bassName && spec.bassPc !== spec.rootPc ? "/" + spec.bassName : ""}</span>`;
  document.body.appendChild(star);
  const DURATION = 1500; // slow, savouring the sparkle
  const start = performance.now();
  let lastSparkle = 0;
  const ease = (p) => p < .5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
  const step = (now) => {
    const p = Math.min(1, (now - start) / DURATION);
    const e = ease(p);
    const x = (1 - e) * (1 - e) * x0 + 2 * (1 - e) * e * cx + e * e * x1;
    const y = (1 - e) * (1 - e) * y0 + 2 * (1 - e) * e * cy + e * e * y1;
    const twinkle = 1 + Math.sin(p * Math.PI * 6) * .14; // shimmer while flying
    const scale = (p < .15 ? .4 + p * 4 : 1) * (p > .85 ? 1 - (p - .85) * 3.4 : 1) * twinkle;
    star.style.left = x + "px";
    star.style.top = y + "px";
    star.style.transform =
      `translate(-50%,-50%) rotate(${Math.sin(p * Math.PI * 2) * 26}deg) scale(${Math.max(.12, scale)})`;
    star.style.opacity = String(p > .92 ? 1 - (p - .92) * 10 : 1);
    if (now - lastSparkle > 95 && p > .04 && p < .96) {
      lastSparkle = now;
      spawnSparkle(x + (Math.random() - .5) * 30, y + (Math.random() - .5) * 30);
    }
    if (p < 1) { requestAnimationFrame(step); return; }
    star.remove();
    for (let i = 0; i < 9; i++) spawnSparkle(x1, y1, true); // burst: saved!
    tab.classList.remove("tab-pulse");
    void tab.offsetWidth;
    tab.classList.add("tab-pulse");
  };
  requestAnimationFrame(step);
}

// ---- instrument per tab (guitar / piano), kept in this browser ----
const instruments = { chords: "guitar", reverse: "guitar", compose: "guitar",
  ...store.get("gar-instruments", {}) };
for (const k of Object.keys(instruments))
  if (instruments[k] !== "piano") instruments[k] = "guitar";
function renderInstrumentToggles() {
  document.querySelectorAll("[data-instrument-for]").forEach((box) => {
    const tab = box.dataset.instrumentFor;
    box.setAttribute("aria-label", t("instrument"));
    box.innerHTML = ["guitar", "piano"].map((inst) =>
      `<button type="button" data-inst="${inst}" aria-pressed="${instruments[tab] === inst}">${t(inst)}</button>`).join("");
    box.querySelectorAll("[data-inst]").forEach((b) =>
      b.addEventListener("click", () => {
        instruments[tab] = b.dataset.inst;
        store.set("gar-instruments", instruments);
        track("instrument_switch", { tab, instrument: instruments[tab] });
        renderAll();
      }));
  });
}

// ---- fretboard diagram (SVG) ----
function diagramSVG(frets, rootPc) {
  const fretted = frets.filter((f) => f > 0);
  const minF = fretted.length ? Math.min(...fretted) : 0;
  const maxF = fretted.length ? Math.max(...fretted) : 0;
  const start = minF <= 1 ? 1 : minF;
  const rows = Math.max(4, maxF - start + 1);
  const W = 108, H = 128, left = 16, top = 22, gw = W - left * 2, gh = H - top - 12;
  const sx = (s) => left + (gw / 5) * s; // s: 0 = low E (left)
  const fy = (r) => top + (gh / rows) * r;
  let out = `<svg class="diagram" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${fretNotation(frets)}">`;
  if (start === 1) out += `<rect x="${left - 2}" y="${top - 4}" width="${gw + 4}" height="4" fill="#eef1f6"/>`;
  else out += `<text x="${left - 6}" y="${top + gh / rows / 2 + 4}" fill="#9aa7ba" font-size="11" text-anchor="end">${start}</text>`;
  for (let r = 0; r <= rows; r++)
    out += `<line x1="${left}" y1="${fy(r)}" x2="${left + gw}" y2="${fy(r)}" stroke="#3a465e" stroke-width="1"/>`;
  for (let s = 0; s < 6; s++)
    out += `<line x1="${sx(s)}" y1="${top}" x2="${sx(s)}" y2="${top + gh}" stroke="#3a465e" stroke-width="${s < 2 ? 2 : 1}"/>`;
  frets.forEach((f, s) => {
    if (f < 0) {
      out += `<text x="${sx(s)}" y="${top - 8}" fill="#9aa7ba" font-size="11" text-anchor="middle">×</text>`;
    } else if (f === 0) {
      out += `<circle cx="${sx(s)}" cy="${top - 11}" r="4" fill="none" stroke="#eef1f6" stroke-width="1.5"/>`;
    } else {
      const pc = mod12(OPEN_MIDI[s] + f);
      const fill = pc === rootPc ? "#f5b942" : "#4cc9c0";
      out += `<circle cx="${sx(s)}" cy="${fy(f - start) + gh / rows / 2}" r="7" fill="${fill}"/>`;
    }
  });
  out += "</svg>";
  return out;
}

// ---- piano keyboard diagram (SVG) ----
const BLACK_PCS = new Set([1, 3, 6, 8, 10]);
function keyboardSVG(midis, rootPc, { compact = false } = {}) {
  // Compact (sketchpad pads): drop the low left-hand bass and show only
  // from the nearby root / right hand up to the chord tones, so the
  // keys stay big enough to read in a small pad.
  let shown = [...midis].sort((a, b) => a - b);
  if (compact && shown.length > 1 && shown[1] - shown[0] >= 7) shown = shown.slice(1);
  const on = new Set(shown);
  let start, end;
  if (compact) {
    start = Math.min(...shown);
    while (BLACK_PCS.has(mod12(start))) start--;   // nearest white key at/below
    end = Math.max(...shown);
    while (BLACK_PCS.has(mod12(end))) end++;       // nearest white key at/above
  } else {
    const lo = Math.min(...midis, 48), hi = Math.max(...midis, 71);
    start = lo - mod12(lo);            // C at or below the lowest note
    end = hi + (11 - mod12(hi));       // B at or above the highest note
  }
  const whites = [];
  for (let m = start; m <= end; m++) if (!BLACK_PCS.has(mod12(m))) whites.push(m);
  const ww = compact ? 26 : 22, H = compact ? 86 : 104, bw = compact ? 16 : 13, bh = compact ? 52 : 62;
  const W = whites.length * ww;
  const whiteX = new Map(whites.map((m, i) => [m, i * ww]));
  let out = `<svg class="diagram keyboard" viewBox="0 0 ${W} ${H}" role="img" aria-label="${shown.map((m) => PC_NAMES_FLAT[mod12(m)]).join(" ")}">`;
  for (const m of whites) {
    const x = whiteX.get(m);
    const fill = on.has(m) ? (mod12(m) === rootPc ? "#f5b942" : "#4cc9c0") : "#eef1f6";
    out += `<rect x="${x + 0.5}" y="1" width="${ww - 1}" height="${H - 2}" rx="3" fill="${fill}" stroke="#9aa7ba"/>`;
    if (mod12(m) === 0)
      out += `<text x="${x + ww / 2}" y="${H - 6}" fill="#5b6a80" font-size="9" text-anchor="middle">C</text>`;
  }
  for (let m = start; m <= end; m++) {
    if (!BLACK_PCS.has(mod12(m))) continue;
    const x = (whiteX.get(m - 1) ?? 0) + ww - bw / 2;
    const fill = on.has(m) ? (mod12(m) === rootPc ? "#f5b942" : "#4cc9c0") : "#141a26";
    out += `<rect x="${x}" y="1" width="${bw}" height="${bh}" rx="2" fill="${fill}" stroke="#000"/>`;
  }
  out += "</svg>";
  return out;
}
// Piano voicings: three right-hand rotations over a root bass.
// Pattern 1 keeps 1-3-5(-7) in the right hand; pattern 2 lifts the
// 1st up an octave (3-5-7-1); pattern 3 also lifts the 3rd
// (5-7-1-3). The right-hand shape itself changes, not just the bass.
function pianoVoicingPattern(spec, rotation, bassPc) {
  const rootVoicing = pianoMidisForSpec(spec);
  const bass = bassPc === undefined || bassPc === spec.rootPc
    ? rootVoicing[0]
    : 40 + ((bassPc - 4 + 12) % 12); // E2..E♭3 range, as in audio.js
  const rightHand = spec.intervals.map((interval, i) => ({
    midi: rootVoicing[i + 1] + (i < rotation ? 12 : 0),
    deg: spec.degNums[i],
  })).sort((a, b) => a.midi - b.midi);
  return {
    midis: [bass, ...rightHand.map((n) => n.midi)],
    degrees: rightHand.map((n) => n.deg),
  };
}
function pianoVoicings(spec) {
  const ordinals = ["", "1st ", "2nd ", "3rd ", "4th ", "5th "];
  const patterns = [];
  const seen = new Set();
  for (let rotation = 0; rotation < Math.min(3, spec.intervals.length); rotation++) {
    const pattern = pianoVoicingPattern(spec, rotation);
    const key = pattern.midis.join(",");
    if (seen.has(key)) continue;
    seen.add(key);
    const name = rotation === 0 ? t("rootPosition")
      : `${ordinals[rotation] || ""}${t("inversionN")}`;
    patterns.push({
      ...pattern,
      label: `${name}<br>${pattern.degrees.join("-")}`,
      bassName: PC_NAMES_FLAT[spec.rootPc],
    });
  }
  return patterns;
}
const toneNamesOf = (spec) =>
  spec.intervals.map((interval) => PC_NAMES_FLAT[mod12(spec.rootPc + interval)]).join(" ");

// ---- shared selects ----
function fillKeySelect(el, value) {
  el.innerHTML = ROOTS.map((r) => `<option value="${r.pc}">${r.name}</option>`).join("");
  el.value = String(value);
}
function fillScaleSelect(el, value) {
  el.innerHTML = SCALES.map((s) => `<option value="${s.id}">${s.label}</option>`).join("");
  el.value = value;
}
const rootNameOf = (pc) => (ROOTS.find((r) => r.pc === pc) || ROOTS[0]).name;
const scaleOf = (id) => SCALES.find((s) => s.id === id) || SCALES[0];

// ================= COMPOSE =================
const compose = {
  bars: store.get("gar-bars", [null, null, null, null, null, null, null, null]),
  selected: 0,
  rootPc: 0,
  qualityId: "maj7",
  voicingFrets: null,
  pianoMidis: null,
  stop: null,
  playingBar: -1,
};
if (!Array.isArray(compose.bars) || compose.bars.length < 2) compose.bars = Array(8).fill(null);
$("barCount").value = String(compose.bars.length);

function editorSpec() {
  const q = QUALITIES.find((x) => x.id === compose.qualityId) || QUALITIES[0];
  return specFromQuality(compose.rootPc, rootNameOf(compose.rootPc), q);
}
function persistBars() { store.set("gar-bars", compose.bars); }

// Long-press drag state for reordering bars (touch + mouse via Pointer Events).
let barDrag = null;

function updatePlayToggle() {
  const btn = $("playToggleBtn");
  if (!btn) return;
  const playing = Boolean(compose.stop);
  btn.setAttribute("aria-pressed", String(playing));
  btn.setAttribute("aria-label", t(playing ? "stop" : "play"));
  btn.title = t(playing ? "stop" : "play");
  $("playToggleIcon").textContent = playing ? "⏸" : "▶";
}

function stopComposePlayback() {
  if (compose.stop) compose.stop();
  compose.stop = null;
  compose.playingBar = -1;
  renderBars();
  updatePlayToggle();
}

function renderBars() {
  if (barDrag && barDrag.active) return; // don't rebuild the DOM mid-drag
  $("editBarNum").textContent = String(compose.selected + 1);
  updatePlayToggle();
  $("barGrid").innerHTML = compose.bars.map((slot, i) => {
    const piano = instruments.compose === "piano";
    const diagram = slot
      ? (piano
        ? keyboardSVG(slot.pianoMidis || pianoMidisForSpec(slot), slot.rootPc, { compact: true })
        : diagramSVG(slot.frets, slot.rootPc))
      : `<span class="bar-diagram-empty" aria-hidden="true"></span>`;
    return `
    <div class="bar ${slot ? "" : "empty"} ${i === compose.selected ? "selected" : ""} ${i === compose.playingBar ? "playing" : ""}"
         data-bar="${i}" role="button" tabindex="0"
         aria-label="${i + 1}: ${slot ? chordName(slot) : t("empty")}">
      <span class="bar-num">${i + 1}</span>
      <span class="bar-diagram">${diagram}</span>
      <span class="bar-chord">${slot ? chordName(slot) + (slot.bassName && slot.bassPc !== slot.rootPc ? "/" + slot.bassName : "") : t("empty")}</span>
      <span class="bar-notation">${slot ? toneNamesOf(slot) : t("tapToAdd")}</span>
      ${slot ? `<button class="bar-clear" type="button" data-clear="${i}" aria-label="${t("emptyBar")}" title="${t("emptyBar")}">✕</button>` : ""}
    </div>`;
  }).join("");

  $("barGrid").querySelectorAll("[data-clear]").forEach((b) => {
    // Keep the clear button fully separate from tap-to-play and dragging.
    b.addEventListener("pointerdown", (e) => e.stopPropagation());
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      compose.bars[Number(b.dataset.clear)] = null;
      persistBars();
      renderBars();
    });
  });

  $("barGrid").querySelectorAll("[data-bar]").forEach((el) => {
    const index = Number(el.dataset.bar);
    const tapBar = () => {
      compose.selected = index;
      const slot = compose.bars[index];
      if (slot) {
        playFrets(slot.frets, instruments.compose, slot, slot.pianoMidis);
        renderBars();
      } else {
        // Empty box: open the chord picker so a first-time user can
        // choose a chord right here instead of hunting for the editor.
        renderBars();
        openBarPicker(index);
      }
    };
    el.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); tapBar(); }
    });
    el.addEventListener("contextmenu", (e) => e.preventDefault());
    // Once the long-press drag is active, stop the page from scrolling
    // under the finger; before that, swipes scroll normally (pan-y).
    el.addEventListener("touchmove", (e) => {
      if (barDrag && barDrag.el === el && barDrag.active) e.preventDefault();
    }, { passive: false });
    el.addEventListener("pointerdown", (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      const drag = {
        index, target: index, active: false, pointerId: e.pointerId,
        startX: e.clientX, startY: e.clientY, el, clone: null, timer: null,
      };
      barDrag = drag;
      // No pointer capture yet: a vertical swipe must stay a page scroll.
      drag.timer = setTimeout(() => {
        if (barDrag !== drag) return;
        drag.active = true;
        const rect = el.getBoundingClientRect();
        drag.offsetX = drag.startX - rect.left;
        drag.offsetY = drag.startY - rect.top;
        const clone = el.cloneNode(true);
        clone.classList.add("bar-drag-clone");
        clone.style.width = rect.width + "px";
        clone.style.height = rect.height + "px";
        clone.style.left = rect.left + "px";
        clone.style.top = rect.top + "px";
        document.body.appendChild(clone);
        drag.clone = clone;
        el.classList.add("drag-source");
        try { el.setPointerCapture(drag.pointerId); } catch {}
        if (navigator.vibrate) navigator.vibrate(15);
      }, 380);
    });
    el.addEventListener("pointermove", (e) => {
      const drag = barDrag;
      if (!drag || drag.el !== el || e.pointerId !== drag.pointerId) return;
      if (!drag.active) {
        // Moved before the long-press fired: treat as scroll/cancel, not a tap.
        if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) > 12) {
          clearTimeout(drag.timer);
          barDrag = null;
        }
        return;
      }
      e.preventDefault();
      drag.clone.style.left = (e.clientX - drag.offsetX) + "px";
      drag.clone.style.top = (e.clientY - drag.offsetY) + "px";
      // Nearest bar centre wins as the drop target.
      let best = drag.index, bestDist = Infinity;
      $("barGrid").querySelectorAll("[data-bar]").forEach((other) => {
        const r = other.getBoundingClientRect();
        const d = Math.hypot(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2));
        if (d < bestDist) { bestDist = d; best = Number(other.dataset.bar); }
      });
      $("barGrid").querySelectorAll("[data-bar]").forEach((other) =>
        other.classList.toggle("drop-target",
          Number(other.dataset.bar) === best && best !== drag.index));
      drag.target = best;
    });
    const finish = (e, cancelled) => {
      const drag = barDrag;
      if (!drag || drag.el !== el || e.pointerId !== drag.pointerId) return;
      clearTimeout(drag.timer);
      barDrag = null;
      if (drag.active) {
        if (drag.clone) drag.clone.remove();
        if (!cancelled && drag.target !== drag.index) {
          const [moved] = compose.bars.splice(drag.index, 1);
          compose.bars.splice(drag.target, 0, moved);
          compose.selected = drag.target;
          persistBars();
        }
        renderBars();
      } else if (!cancelled) {
        tapBar();
      }
    };
    el.addEventListener("pointerup", (e) => finish(e, false));
    el.addEventListener("pointercancel", (e) => finish(e, true));
  });
}

function renderEditor() {
  // root / quality pickers
  $("rootPicker").innerHTML = ROOTS.map((r) =>
    `<button data-root="${r.pc}" aria-pressed="${r.pc === compose.rootPc}">${r.name}</button>`).join("");
  $("rootPicker").querySelectorAll("[data-root]").forEach((b) =>
    b.addEventListener("click", () => { compose.rootPc = Number(b.dataset.root); compose.voicingFrets = null; compose.pianoMidis = null; renderEditor(); }));
  $("qualityPicker").innerHTML = QUALITIES.map((q) =>
    `<button data-quality="${q.id}" aria-pressed="${q.id === compose.qualityId}">${q.label}</button>`).join("");
  $("qualityPicker").querySelectorAll("[data-quality]").forEach((b) =>
    b.addEventListener("click", () => { compose.qualityId = b.dataset.quality; compose.voicingFrets = null; compose.pianoMidis = null; renderEditor(); }));

  // Diatonic buttons: degree + chord colour only (ⅠM, Ⅱm7, …).
  // Tapping one only sounds the chord; it never adds to the pad.
  const keyPc = compose.rootPc; // Root doubles as the key.
  const { chords } = diatonicChords(keyPc, rootNameOf(keyPc), scaleOf($("composeScale").value), true);
  const DEGREE = ["Ⅰ", "Ⅱ", "Ⅲ", "Ⅳ", "Ⅴ", "Ⅵ", "Ⅶ"];
  const colourOf = (suffix) =>
    ({ maj7: "M", mMaj7: "mM7", augmaj7: "augM7", "": "M" })[suffix] ?? suffix;
  $("composeDiatonic").innerHTML = chords.map((c, i) =>
    `<button data-dia="${i}" title="${chordName(c.spec)}" aria-label="${chordName(c.spec)}">${DEGREE[c.degree]}${colourOf(c.spec.suffix)}</button>`).join("");
  $("composeDiatonic").querySelectorAll("[data-dia]").forEach((b) =>
    b.addEventListener("click", () => {
      const diaSpec = chords[Number(b.dataset.dia)].spec;
      const best = collectPatterns(diaSpec).best;
      if (best) playFrets(best.frets, instruments.compose, diaSpec);
    }));

  const spec = editorSpec();
  const { best, patterns } = collectPatterns(spec);
  if (!compose.voicingFrets && best) compose.voicingFrets = best.frets;
  const frets = compose.voicingFrets || [-1, -1, -1, -1, -1, -1];
  const pVoicings = pianoVoicings(spec);
  if (!compose.pianoMidis) compose.pianoMidis = pVoicings[0].midis;
  $("editorDiagram").innerHTML = instruments.compose === "piano"
    ? keyboardSVG(compose.pianoMidis, spec.rootPc)
    : diagramSVG(frets, spec.rootPc);
  $("editorDiagram").setAttribute("aria-label", t("hearIt"));
  for (const [id, key] of [["addToBarBtn", "putInBar"], ["removeBarBtn", "emptyBar"]]) {
    $(id).setAttribute("aria-label", t(key));
    $(id).title = t(key);
  }
  $("editorChordName").textContent = chordName(spec);
  $("editorNotation").textContent = instruments.compose === "piano" ? toneNamesOf(spec) : fretNotation(frets);
  if (instruments.compose === "piano") {
    $("editorVoicings").innerHTML = pVoicings.map((v, i) => `
      <div class="voicing">
        <button type="button" class="voicing-diagram" data-pvoicing="${i}"
          aria-label="${t("hearIt")} ${chordName(spec)}">${keyboardSVG(v.midis, spec.rootPc)}
          <span class="vlabel">${v.label}</span>
        </button>
        ${playBtn(`data-pvoicing="${i}"`)}
      </div>`).join("");
    $("editorVoicings").querySelectorAll("[data-pvoicing]").forEach((b) =>
      b.addEventListener("click", () => {
        compose.pianoMidis = pVoicings[Number(b.dataset.pvoicing)].midis;
        playFrets(frets, "piano", spec, compose.pianoMidis);
        renderEditor();
      }));
  } else {
    $("editorVoicings").innerHTML = patterns.map((v, i) => `
      <div class="voicing">
        <button type="button" class="voicing-diagram" data-voicing="${i}"
          aria-label="${t("hearIt")} ${chordName(spec)}">${diagramSVG(v.frets, spec.rootPc)}
          <span class="vlabel">${patternLabel(v)}<br>${fretNotation(v.frets)}</span>
        </button>
        ${playBtn(`data-voicing="${i}"`)}
      </div>`).join("");
    $("editorVoicings").querySelectorAll("[data-voicing]").forEach((b) =>
      b.addEventListener("click", () => {
        compose.voicingFrets = patterns[Number(b.dataset.voicing)].frets;
        playFrets(compose.voicingFrets);
        renderEditor();
      }));
  }
}

function putSlot(spec, frets, instrument = instruments.compose, midis = null) {
  const chosen = frets || (collectPatterns(spec).best || {}).frets || [-1, -1, -1, -1, -1, -1];
  compose.bars[compose.selected] = { ...spec, frets: [...chosen],
    ...(midis ? { pianoMidis: [...midis] } : {}) };
  persistBars();
  playFrets(chosen, instrument, spec, midis);
  track("chord_add", { chord: chordName(spec), instrument });
  analytics.shareStats({ chords: [chordName(spec)] });
  if (compose.selected < compose.bars.length - 1) compose.selected++;
  renderBars();
}

// ---- Empty-bar chord picker popup ----
// Tapping an Empty box opens this: diatonic suggestions for the current
// key, plus Root / Quality chips. Every tap sounds the chord; the big
// button files it into that bar. Shares state with the Edit bar editor.
let barPickerBar = null;
function closeBarPicker() {
  barPickerBar = null;
  $("barPicker").hidden = true;
  $("barPicker").innerHTML = "";
  $("barPickerBackdrop").hidden = true;
}
function openBarPicker(index) {
  barPickerBar = index;
  renderBarPicker();
}
function renderBarPicker() {
  if (barPickerBar === null) return;
  const box = $("barPicker");
  const spec = editorSpec();
  const best = collectPatterns(spec).best;
  const frets = best ? best.frets : [-1, -1, -1, -1, -1, -1];
  const midis = pianoVoicings(spec)[0].midis;
  const piano = instruments.compose === "piano";
  const { chords } = diatonicChords(compose.rootPc, rootNameOf(compose.rootPc),
    scaleOf($("composeScale").value), true);
  const DEGREE = ["Ⅰ", "Ⅱ", "Ⅲ", "Ⅳ", "Ⅴ", "Ⅵ", "Ⅶ"];
  $("barPickerBackdrop").hidden = false;
  box.hidden = false;
  box.innerHTML = `
    <button type="button" class="chord-detail-close" data-picker-close="1"
      aria-label="${t("close")}" title="${t("close")}">✕</button>
    <h3 id="barPickerTitle">${t("pickChord").replace("{n}", String(barPickerBar + 1))}</h3>
    <p class="note">${t("pickChordHint")}</p>
    <p class="picker-label">${t("diatonic")}</p>
    <div class="chip-row">
      ${chords.map((c, i) => `<button data-picker-dia="${i}"
        aria-pressed="${chordName(c.spec) === chordName(spec)}">${DEGREE[c.degree]} ${chordName(c.spec)}</button>`).join("")}
    </div>
    <p class="picker-label" style="margin-top:14px">${t("root")} = ${t("key")}</p>
    <div class="chip-row">
      ${ROOTS.map((r) => `<button data-picker-root="${r.pc}"
        aria-pressed="${r.pc === compose.rootPc}">${r.name}</button>`).join("")}
    </div>
    <p class="picker-label" style="margin-top:14px">${t("quality")}</p>
    <div class="chip-row">
      ${QUALITIES.map((q) => `<button data-picker-quality="${q.id}"
        aria-pressed="${q.id === compose.qualityId}">${q.label}</button>`).join("")}
    </div>
    <div class="bar-picker-preview">
      <button type="button" class="voicing-diagram" data-picker-hear="1"
        aria-label="${t("hearIt")} ${chordName(spec)}">
        ${piano ? keyboardSVG(midis, spec.rootPc) : diagramSVG(frets, spec.rootPc)}
      </button>
      <div>
        <p class="chord-name-big">${chordName(spec)}</p>
        <p class="notation">${piano ? toneNamesOf(spec) : fretNotation(frets)}</p>
        <button type="button" class="primary bar-picker-put" data-picker-put="1">${t("putInBar")}</button>
      </div>
    </div>`;
  const hear = () => playFrets(frets, instruments.compose, spec, piano ? midis : null);
  box.querySelector("[data-picker-close]").addEventListener("click", closeBarPicker);
  box.querySelector("[data-picker-hear]").addEventListener("click", hear);
  box.querySelectorAll("[data-picker-dia]").forEach((b) =>
    b.addEventListener("click", () => {
      const dia = chords[Number(b.dataset.pickerDia)].spec;
      compose.rootPc = dia.rootPc;
      const q = QUALITIES.find((x) => x.suffix === dia.suffix);
      if (q) compose.qualityId = q.id;
      compose.voicingFrets = null; compose.pianoMidis = null;
      const diaBest = collectPatterns(dia).best;
      if (diaBest) playFrets(diaBest.frets, instruments.compose, dia,
        piano ? pianoVoicings(dia)[0].midis : null);
      renderEditor(); renderBarPicker();
    }));
  box.querySelectorAll("[data-picker-root]").forEach((b) =>
    b.addEventListener("click", () => {
      compose.rootPc = Number(b.dataset.pickerRoot);
      compose.voicingFrets = null; compose.pianoMidis = null;
      renderEditor(); renderBarPicker();
      const s = editorSpec(); const bb = collectPatterns(s).best;
      if (bb) playFrets(bb.frets, instruments.compose, s,
        piano ? pianoVoicings(s)[0].midis : null);
    }));
  box.querySelectorAll("[data-picker-quality]").forEach((b) =>
    b.addEventListener("click", () => {
      compose.qualityId = b.dataset.pickerQuality;
      compose.voicingFrets = null; compose.pianoMidis = null;
      renderEditor(); renderBarPicker();
      const s = editorSpec(); const bb = collectPatterns(s).best;
      if (bb) playFrets(bb.frets, instruments.compose, s,
        piano ? pianoVoicings(s)[0].midis : null);
    }));
  box.querySelector("[data-picker-put]").addEventListener("click", () => {
    const target = barPickerBar;
    closeBarPicker();
    compose.selected = target;
    putSlot(spec, frets, instruments.compose, piano ? midis : null);
  });
}
$("barPickerBackdrop").addEventListener("click", closeBarPicker);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && barPickerBar !== null) closeBarPicker();
});

// ---- Whimsy: a chord drops in on a whim, but along real harmonic flow ----
// Classic progression patterns and functional motion (T -> SD -> D -> T)
// guide the choice in the current key/scale; now and then a tritone
// substitute or a borrowed colour sneaks in for the whimsy.
const WHIMSY_PATTERNS = [
  [0, 4, 5, 3], // I-V-vi-IV
  [1, 4, 0],    // ii-V-I
  [5, 3, 0, 4], // vi-IV-I-V
  [0, 5, 3, 4], // I-vi-IV-V
  [5, 1, 4, 0], // vi-ii-V-I
  [0, 3, 4, 0], // I-IV-V-I
  [3, 4, 2, 5], // IV-V-iii-vi (deceptive)
  [0, 2, 3, 4], // I-iii-IV-V
];
const WHIMSY_FUNCTION = { T: [0, 2, 5], SD: [1, 3], D: [4, 6] };
function whimsyFunctionOf(degree) {
  for (const [fn, degs] of Object.entries(WHIMSY_FUNCTION))
    if (degs.includes(degree)) return fn;
  return "T";
}
function pickWeighted(candidates) {
  // candidates: [degree, weight][]
  const total = candidates.reduce((sum, [, w]) => sum + w, 0);
  let roll = Math.random() * total;
  for (const [degree, w] of candidates) {
    roll -= w;
    if (roll <= 0) return degree;
  }
  return candidates[candidates.length - 1][0];
}
function whimsyChord(chords, target) {
  const degreeOf = (slot) => {
    if (!slot) return null;
    const found = chords.find((c) => c.spec.rootPc === slot.rootPc);
    return found ? found.degree : null;
  };
  let prev = null;
  for (let i = target - 1; i >= 0; i--) if (compose.bars[i]) { prev = compose.bars[i]; break; }
  let next = null;
  for (let i = target + 1; i < compose.bars.length; i++) if (compose.bars[i]) { next = compose.bars[i]; break; }
  const prevDegree = degreeOf(prev);
  const nextDegree = degreeOf(next);
  const weights = new Map();
  const add = (degree, w) => {
    if (degree === null || degree === undefined) return;
    weights.set(degree, (weights.get(degree) || 0) + w);
  };
  if (prevDegree === null) {
    // Opening chord: mostly tonic, sometimes vi / IV / ii to start a loop.
    add(0, 5); add(5, 2); add(3, 1.5); add(1, 1);
    for (const pattern of WHIMSY_PATTERNS) add(pattern[target % pattern.length], 0.6);
  } else {
    // Follow classic patterns wherever the previous degree appears.
    for (const pattern of WHIMSY_PATTERNS) {
      pattern.forEach((degree, i) => {
        if (degree === prevDegree) add(pattern[(i + 1) % pattern.length], 3);
      });
    }
    // Functional motion: T -> SD/D, SD -> D, D -> T (rarely deceptive).
    const fn = whimsyFunctionOf(prevDegree);
    if (fn === "T") { WHIMSY_FUNCTION.SD.forEach((d) => add(d, 1.6)); WHIMSY_FUNCTION.D.forEach((d) => add(d, 1.2)); add(5, 0.8); }
    if (fn === "SD") { WHIMSY_FUNCTION.D.forEach((d) => add(d, 2.4)); add(0, 0.7); }
    if (fn === "D") { add(0, 3.2); add(5, 1.1); add(3, 0.35); }
    add(prevDegree, compose.bars.length <= 3 ? 0.02 : 0.15); // repeating is possible, just unlikely
  }
  // Short loops (2-3 bars): the last bar should feel like it lands,
  // so lean tonic / submediant there unless a dominant is resolving.
  if (compose.bars.length <= 3 && target === compose.bars.length - 1
      && prevDegree !== null && whimsyFunctionOf(prevDegree) !== "D") {
    add(0, 2.2); add(5, 0.9);
  }
  if (compose.bars.length <= 3 && target === 0 && nextDegree === 0) {
    add(4, 2.2); add(1, 1.0); // ii-V or V into the tonic next door
  }
  // If the next filled bar is tonic, lean dominant so it resolves into it.
  if (nextDegree === 0) { add(4, 2.5); add(1, 0.8); }
  if (nextDegree !== null && prevDegree === null) add(nextDegree, 0.2);
  const degree = pickWeighted([...weights.entries()]);
  const chord = chords.find((c) => c.degree === degree) || chords[0];
  let spec = chord.spec;
  // A little whimsy: ~15% of the time, colour outside the plain flow.
  const roll = Math.random();
  if (prevDegree !== null && roll < 0.15 && degree === 4) {
    spec = variantSpec(chord, "sub"); // tritone substitute of the dominant
  } else if (prevDegree !== null && roll < 0.1 && degree === 3) {
    const q = QUALITIES.find((x) => x.id === "m7");
    if (q) spec = specFromQuality(spec.rootPc, spec.rootName, q); // borrowed iv
  } else if (roll < 0.12 && (spec.suffix === "maj7" || spec.suffix === "")) {
    spec = variantSpec(chord, "add9");
  } else if (roll < 0.12 && spec.suffix === "m7") {
    spec = variantSpec(chord, "m9");
  }
  return spec;
}
$("whimsyBtn").addEventListener("click", () => {
  const { chords } = diatonicChords(compose.rootPc, rootNameOf(compose.rootPc),
    scaleOf($("composeScale").value), true);
  if (!chords.length) return;
  const emptyIdx = compose.bars.findIndex((b) => !b);
  const target = emptyIdx >= 0 ? emptyIdx
    : Math.floor(Math.random() * compose.bars.length);
  const spec = whimsyChord(chords, target);
  const best = collectPatterns(spec).best;
  const piano = instruments.compose === "piano";
  const midis = piano ? pianoVoicings(spec)[0].midis : null;
  compose.bars[target] = { ...spec,
    frets: best ? [...best.frets] : [-1, -1, -1, -1, -1, -1],
    ...(midis ? { pianoMidis: [...midis] } : {}) };
  compose.selected = target;
  persistBars();
  if (best) playFrets(best.frets, instruments.compose, spec, midis);
  track("whimsy", { chord: chordName(spec) });
  renderBars();
  const el = $("barGrid").querySelector(`[data-bar="${target}"]`);
  if (el) {
    el.classList.add("whimsy-pop");
    setTimeout(() => el.classList.remove("whimsy-pop"), 700);
  }
});

$("addToBarBtn").addEventListener("click", () => putSlot(editorSpec(), compose.voicingFrets, instruments.compose, instruments.compose === "piano" ? compose.pianoMidis : null));
const hearEditorChord = () => { if (compose.voicingFrets) playFrets(compose.voicingFrets, instruments.compose, editorSpec(), compose.pianoMidis); };
$("editorDiagram").addEventListener("click", hearEditorChord);
$("editorChordName").addEventListener("click", hearEditorChord);
$("editorChordName").style.cursor = "pointer";
$("editorDiagram").addEventListener("keydown", (e) => {
  if ((e.key === "Enter" || e.key === " ") && compose.voicingFrets) {
    e.preventDefault();
    playFrets(compose.voicingFrets, instruments.compose, editorSpec(), compose.pianoMidis);
  }
});
$("removeBarBtn").addEventListener("click", () => {
  compose.bars[compose.selected] = null; persistBars(); renderBars();
});
$("clearBtn").addEventListener("click", () => {
  compose.bars = compose.bars.map(() => null); persistBars(); renderBars();
});
$("barCount").addEventListener("change", (e) => {
  const n = Number(e.target.value);
  compose.bars = Array.from({ length: n }, (_, i) => compose.bars[i] || null);
  if (compose.selected >= n) compose.selected = n - 1;
  persistBars(); renderBars();
});
$("composeScale").addEventListener("change", renderEditor);

$("playToggleBtn").addEventListener("click", () => {
  if (compose.stop) {
    stopComposePlayback();
    return;
  }
  track("progression_play", { bars: compose.bars.length });
  compose.stop = playProgression(compose.bars, {
    instrument: instruments.compose,
    tempo: Number($("tempo").value) || 120,
    loop: () => $("loopToggle").checked,
    clickOn: () => $("clickToggle").checked,
    onBar: (i) => { compose.playingBar = i; renderBars(); },
    onEnd: () => { compose.playingBar = -1; compose.stop = null; renderBars(); },
  });
  updatePlayToggle();
});

// saved progressions (localStorage only, no account)
function savedItems() { return store.get("gar-saved", []); }
function renderSaved() {
  const items = savedItems();
  $("savedList").innerHTML = items.length ? items.map((item, i) => `
    <li>
      <button type="button" class="saved-main" data-hear-saved="${i}" aria-label="${t("hearIt")} ${escapeHtml(item.name)}">
        <div class="sname">${escapeHtml(item.name)}</div>
        <div class="smeta">${new Date(item.createdAt).toLocaleDateString()} · ${item.bars.map((b) => b ? chordName(b) : "—").join(" ")}</div>
        ${item.memo ? `<div class="smeta">${escapeHtml(item.memo)}</div>` : ""}
      </button>
      <div class="sactions">
        <button data-load="${i}">${t("load")}</button>
        <button data-del="${i}">${t("delete")}</button>
      </div>
    </li>`).join("")
    : `<li class="note">${t("savedEmpty")}</li>`;
  $("savedList").querySelectorAll("[data-hear-saved]").forEach((b) =>
    b.addEventListener("click", () => {
      const item = savedItems()[Number(b.dataset.hearSaved)];
      if (!item) return;
      if (compose.stop) compose.stop();
      compose.playingBar = -1;
      compose.stop = playProgression(item.bars, {
        instrument: instruments.compose,
        tempo: Number($("tempo").value) || 120,
        loop: () => false,
        clickOn: () => false,
        onBar: () => {},
        onEnd: () => { compose.stop = null; updatePlayToggle(); },
      });
      updatePlayToggle();
    }));
  $("savedList").querySelectorAll("[data-load]").forEach((b) =>
    b.addEventListener("click", () => {
      const item = savedItems()[Number(b.dataset.load)];
      if (!item) return;
      compose.bars = item.bars.map((x) => x ? { ...x, frets: [...x.frets], ...(x.pianoMidis ? { pianoMidis: [...x.pianoMidis] } : {}) } : null);
      $("barCount").value = String(compose.bars.length);
      compose.selected = 0; persistBars(); renderBars(); showTab("compose");
      track("progression_load", {});
    }));
  $("savedList").querySelectorAll("[data-del]").forEach((b) =>
    b.addEventListener("click", () => {
      const items2 = savedItems();
      items2.splice(Number(b.dataset.del), 1);
      store.set("gar-saved", items2);
      renderSaved();
    }));
}
function setSaveOpen(open) {
  $("saveDialog").hidden = !open;
  $("saveBackdrop").hidden = !open;
  if (open) {
    $("saveStatus").textContent = "";
    $("saveName").focus();
  }
}
$("quickSaveBtn").addEventListener("click", () => setSaveOpen(true));
$("saveClose").addEventListener("click", () => setSaveOpen(false));
$("saveBackdrop").addEventListener("click", () => setSaveOpen(false));
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !$("saveDialog").hidden) setSaveOpen(false);
});
$("saveForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const name = $("saveName").value.trim() || compose.bars.map((b) => b ? chordName(b) : "—").join(" ");
  const items = savedItems();
  items.unshift({
    name, memo: $("saveMemo").value.trim(), createdAt: Date.now(),
    bars: compose.bars.map((b) => b ? { ...b, frets: [...b.frets], ...(b.pianoMidis ? { pianoMidis: [...b.pianoMidis] } : {}) } : null),
  });
  store.set("gar-saved", items);
  $("saveName").value = ""; $("saveMemo").value = "";
  track("progression_save", { saved_count: items.length });
  const barChords = compose.bars.filter(Boolean).map((b) => chordName(b));
  analytics.shareStats({ chords: barChords,
    progression: $("shareStatsOptIn").checked ? barChords : null });
  renderSaved();
  setSaveOpen(false);
  const tab = document.querySelector('.tabs [data-tab="saved"]');
  if (tab) {
    tab.classList.remove("tab-pulse");
    void tab.offsetWidth;
    tab.classList.add("tab-pulse");
  }
});

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

// ================= CHORDS =================
const chordsState = { detail: null, variant: "base" };
function renderChords() {
  const keyPc = Number($("chordKey").value || 0);
  const scale = scaleOf($("chordScale").value);
  const seventh = $("seventhToggle").checked;
  const { scaleNotes, chords } = diatonicChords(keyPc, rootNameOf(keyPc), scale, seventh);
  $("scaleNotes").textContent = `${rootNameOf(keyPc)} ${scale.label}: ${scaleNotes.map((n) => n.name).join("  ")}`;
  $("diatonicGrid").innerHTML = chords.map((c, i) => {
    const best = collectPatterns(c.spec).best;
    const frets = best ? best.frets : [-1, -1, -1, -1, -1, -1];
    return `<div class="dcard">
      <button type="button" class="dcard-main" data-hear="${i}"
        aria-label="${t("hearIt")} ${chordName(c.spec)}">
        <span class="roman">${c.roman}</span>
        <span class="dname">${chordName(c.spec)}</span>
        ${instruments.chords === "piano" ? keyboardSVG(pianoMidisForSpec(c.spec), c.spec.rootPc) : diagramSVG(frets, c.spec.rootPc)}
      </button>
      <div class="dactions">
        ${playBtn(`data-hear="${i}"`)}
        <button data-detail="${i}">${t("voicings")}</button>
        <button data-add="${i}">${t("addToCompose")}</button>
      </div>
    </div>`;
  }).join("");
  $("diatonicGrid").querySelectorAll("[data-hear]").forEach((b) =>
    b.addEventListener("click", () => {
      const hearSpec = chords[Number(b.dataset.hear)].spec;
      const best = collectPatterns(hearSpec).best;
      if (best) playFrets(best.frets, instruments.chords, hearSpec);
    }));
  $("diatonicGrid").querySelectorAll("[data-detail]").forEach((b) =>
    b.addEventListener("click", () => {
      chordsState.detail = chords[Number(b.dataset.detail)];
      chordsState.variant = "base";
      renderChordDetail();
    }));
  $("diatonicGrid").querySelectorAll("[data-add]").forEach((b) =>
    b.addEventListener("click", () => {
      const addSpec = chords[Number(b.dataset.add)].spec;
      const midis = instruments.chords === "piano" ? pianoMidisForSpec(addSpec) : null;
      addToComposeAnimated(b.closest(".dcard") || b, addSpec, null, instruments.chords, midis);
    }));
  renderChordDetail();
}

function inversionSpecs(spec) {
  // Slash chords: same tones, each chord tone as the bass.
  return spec.intervals.map((interval, i) => {
    const bassPc = mod12(spec.rootPc + interval);
    return {
      ...spec,
      bassPc,
      bassName: PC_NAMES_FLAT[bassPc],
      degNum: spec.degNums[i],
    };
  }).filter((x) => x.degNum !== 1);
}
function voicingsForBass(spec, bassPc) {
  // Reuse the pattern search by treating the bass tone as a fake root set:
  // search patterns of the chord, then keep shapes whose lowest note is bassPc,
  // falling back to all patterns when none qualify.
  const { patterns } = collectPatterns(spec);
  const lowestPc = (frets) => {
    for (let s = 0; s < 6; s++) if (frets[s] >= 0) return mod12(OPEN_MIDI[s] + frets[s]);
    return null;
  };
  const match = patterns.filter((v) => lowestPc(v.frets) === bassPc);
  return match.length ? match : patterns.slice(0, 2);
}

function closeChordDetail() {
  chordsState.detail = null;
  renderChordDetail();
}
function renderChordDetail() {
  const box = $("chordDetail");
  const backdrop = $("chordDetailBackdrop");
  const chord = chordsState.detail;
  if (!chord) { box.hidden = true; box.innerHTML = ""; backdrop.hidden = true; return; }
  const spec = variantSpec(chord, chordsState.variant);
  const { patterns } = collectPatterns(spec);
  const inversions = inversionSpecs(spec);
  const piano = instruments.chords === "piano";
  const pVoicings = pianoVoicings(spec);
  // One variation card: tapping the diagram (or ▶) sounds it,
  // + Compose files that exact shape into Compose.
  const card = (diagram, label, hearAttrs, addAttrs) => `
    <div class="voicing">
      <button type="button" class="voicing-diagram" ${hearAttrs}
        aria-label="${t("hearIt")} ${chordName(spec)}">${diagram}
        <span class="vlabel">${label}</span>
      </button>
      <div class="voicing-actions">
        ${playBtn(hearAttrs)}
        <button type="button" class="add-compose" ${addAttrs}>${t("addToCompose")}</button>
      </div>
    </div>`;
  backdrop.hidden = false;
  box.hidden = false;
  box.innerHTML = `
    <button type="button" class="chord-detail-close" data-close-detail="1"
      aria-label="${t("close")}" title="${t("close")}">✕</button>
    <h3 id="chordDetailTitle" data-hear-detail="1" style="cursor:pointer" title="${t("hearIt")}">${chord.roman} — ${chordName(spec)}</h3>
    <div class="variant-row">
      ${VARIANTS.map((v) => `<button data-variant="${v.id}" aria-pressed="${v.id === chordsState.variant}">${v.id === "sub" ? t("substitute") : v.label}</button>`).join("")}
      <button data-add-detail="1" class="primary">${t("addToCompose")}</button>
    </div>
    <p class="picker-label">${t("voicings")}</p>
    <div class="voicing-row">
      ${piano
        ? pVoicings.map((v, i) => card(keyboardSVG(v.midis, spec.rootPc), v.label,
            `data-pvhear="${i}"`, `data-pvadd="${i}"`)).join("")
        : patterns.map((v, i) => card(diagramSVG(v.frets, spec.rootPc),
            `${patternLabel(v)}<br>${fretNotation(v.frets)}`,
            `data-vhear="${i}"`, `data-vadd="${i}"`)).join("")}
    </div>
    <p class="picker-label" style="margin-top:18px">${t("inversions")}</p>
    <div class="voicing-row">
      ${inversions.map((inv) => {
        const invSpec = { ...spec, bassPc: inv.bassPc, bassName: inv.bassName };
        if (piano) {
          return card(keyboardSVG(pianoVoicingPattern(spec, spec.degNums.indexOf(inv.degNum), inv.bassPc).midis, spec.rootPc),
            `${chordName(spec)}/${inv.bassName}`,
            `data-ihear="${inv.bassPc}"`, `data-iadd="${inv.bassPc}"`);
        }
        const v = voicingsForBass(spec, inv.bassPc)[0];
        return v ? card(diagramSVG(v.frets, spec.rootPc),
          `${chordName(spec)}/${inv.bassName}<br>${fretNotation(v.frets)}`,
          `data-ihear="${inv.bassPc}"`, `data-iadd="${inv.bassPc}"`) : "";
      }).join("")}
    </div>`;
  box.querySelector("[data-close-detail]").addEventListener("click", closeChordDetail);
  box.querySelector("[data-hear-detail]").addEventListener("click", () => {
    const best = collectPatterns(spec).best;
    if (best) playFrets(best.frets, instruments.chords, spec);
  });
  box.querySelectorAll("[data-variant]").forEach((b) =>
    b.addEventListener("click", () => { chordsState.variant = b.dataset.variant; renderChordDetail(); }));
  const hearGuitar = (i) => playFrets(patterns[i].frets);
  const hearPiano = (i) => playFrets([], "piano", spec, pVoicings[i].midis);
  box.querySelectorAll("[data-vhear]").forEach((b) =>
    b.addEventListener("click", () => hearGuitar(Number(b.dataset.vhear))));
  box.querySelectorAll("[data-pvhear]").forEach((b) =>
    b.addEventListener("click", () => hearPiano(Number(b.dataset.pvhear))));
  box.querySelectorAll("[data-ihear]").forEach((b) =>
    b.addEventListener("click", () => {
      const bassPc = Number(b.dataset.ihear);
      if (piano) {
        const rotation = Math.max(0, spec.intervals.findIndex(
          (interval) => mod12(spec.rootPc + interval) === bassPc));
        playFrets([], "piano", spec, pianoVoicingPattern(spec, rotation, bassPc).midis);
        return;
      }
      const v = voicingsForBass(spec, bassPc)[0];
      if (v) playFrets(v.frets);
    }));
  // + Compose from the popup: close it, then fly from where the card was.
  const addFromPopup = (sourceEl, addSpec, frets, midis) => {
    const rectEl = sourceEl.closest(".voicing") || sourceEl;
    const anchor = document.createElement("span");
    const r = rectEl.getBoundingClientRect();
    anchor.style.cssText = `position:fixed;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;pointer-events:none`;
    document.body.appendChild(anchor);
    closeChordDetail();
    addToComposeAnimated(anchor, addSpec, frets, instruments.chords, midis);
    setTimeout(() => anchor.remove(), 900);
  };
  box.querySelectorAll("[data-vadd]").forEach((b) =>
    b.addEventListener("click", () =>
      addFromPopup(b, spec, patterns[Number(b.dataset.vadd)].frets, null)));
  box.querySelectorAll("[data-pvadd]").forEach((b) =>
    b.addEventListener("click", () =>
      addFromPopup(b, spec, null, pVoicings[Number(b.dataset.pvadd)].midis)));
  box.querySelectorAll("[data-iadd]").forEach((b) =>
    b.addEventListener("click", () => {
      const bassPc = Number(b.dataset.iadd);
      const invSpec = { ...spec, bassPc, bassName: PC_NAMES_FLAT[bassPc] };
      if (piano) {
        const rotation = Math.max(0, spec.intervals.findIndex(
          (interval) => mod12(spec.rootPc + interval) === bassPc));
        addFromPopup(b, invSpec, null, pianoVoicingPattern(spec, rotation, bassPc).midis);
      } else {
        const v = voicingsForBass(spec, bassPc)[0];
        addFromPopup(b, invSpec, v ? v.frets : null, null);
      }
    }));
  const addBtn = box.querySelector("[data-add-detail]");
  if (addBtn) addBtn.addEventListener("click", () =>
    addFromPopup(addBtn, spec, null, piano ? pianoMidisForSpec(spec) : null));
}
$("chordDetailBackdrop").addEventListener("click", closeChordDetail);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && chordsState.detail) closeChordDetail();
});
$("chordKey").addEventListener("change", renderChords);
$("chordScale").addEventListener("change", renderChords);
$("seventhToggle").addEventListener("change", renderChords);

// ================= REVERSE =================
const reverse = { frets: [-1, -1, -1, -1, -1, -1], pianoMidis: [], candidate: null };
const REVERSE_FRETS = 12;
// Piano keyboard size for Name a shape: medium / large / full (88 keys).
// Medium and large scroll sideways. Full is split into two stacked rows
// (high notes on top, low notes below) so all 88 keys fit the screen
// width on a phone instead of hiding behind a long horizontal scroll.
const PIANO_RANGES = {
  medium: { start: 48, end: 72, minWidth: 560 },   // C3..C5
  large: { start: 36, end: 84, minWidth: 880 },    // C2..C6
  full: { start: 21, end: 108, minWidth: 0 },      // A0..C8, all 88 keys
};
let reversePianoSize = store.get("gar-reverse-piano-size", "medium");
if (!PIANO_RANGES[reversePianoSize]) reversePianoSize = "medium";
let pianoScrollToCenter = false; // set on size change, not on every tap
function renderReversePianoSize() {
  const box = $("reversePianoSize");
  box.hidden = instruments.reverse !== "piano";
  if (box.hidden) return;
  box.setAttribute("aria-label", t("pianoSize"));
  box.innerHTML = ["medium", "large", "full"].map((size) =>
    `<button type="button" data-piano-size="${size}" aria-pressed="${reversePianoSize === size}">${t("size" + size[0].toUpperCase() + size.slice(1))}</button>`).join("");
  box.querySelectorAll("[data-piano-size]").forEach((b) =>
    b.addEventListener("click", () => {
      if (reversePianoSize === b.dataset.pianoSize) return;
      reversePianoSize = b.dataset.pianoSize;
      store.set("gar-reverse-piano-size", reversePianoSize);
      track("piano_size_switch", { size: reversePianoSize });
      pianoScrollToCenter = true;
      renderReverse();
    }));
}
function renderReverse() {
  $("reverseNote").textContent =
    instruments.reverse === "piano" ? t("reverseNotePiano") : t("reverseNote");
  renderReversePianoSize();
  if (instruments.reverse === "piano") {
    renderReversePiano();
  } else {
    renderReverseGuitar();
  }
  renderReverseResult();
}
function pianoBoardHTML(start, end, minWidth, extraClass = "") {
  const whites = [];
  for (let m = start; m <= end; m++) if (!BLACK_PCS.has(mod12(m))) whites.push(m);
  const whiteW = 100 / whites.length;
  const noteLabel = (m) => PC_NAMES_FLAT[mod12(m)] + (Math.floor(m / 12) - 1);
  let html = `<div class="piano-board ${extraClass}"${minWidth ? ` style="min-width:${minWidth}px"` : ""}>`;
  whites.forEach((m) => {
    const on = reverse.pianoMidis.includes(m);
    html += `<button type="button" class="white-key ${on ? "on" : ""}" data-midi="${m}" aria-pressed="${on}" aria-label="${noteLabel(m)}"><span>${mod12(m) === 0 ? noteLabel(m) : ""}</span></button>`;
  });
  for (let m = start; m <= end; m++) {
    if (!BLACK_PCS.has(mod12(m))) continue;
    const left = whites.filter((w) => w < m).length * whiteW;
    const on = reverse.pianoMidis.includes(m);
    html += `<button type="button" class="black-key ${on ? "on" : ""}" style="left:${left}%;width:${whiteW * 0.58}%" data-midi="${m}" aria-pressed="${on}" aria-label="${noteLabel(m)}"></button>`;
  }
  return html + "</div>";
}
function renderReversePiano() {
  const { start: START, end: END, minWidth } = PIANO_RANGES[reversePianoSize];
  const board = $("reverseBoard");
  const prevScroll = board.scrollLeft;
  if (reversePianoSize === "full") {
    // 88 keys in two rows of 44: F4..C8 on top, A0..E4 below.
    board.innerHTML = `<div class="piano-board-stack">
      <div class="piano-row-label"><span>F4</span><span>C8</span></div>
      ${pianoBoardHTML(65, 108, 0, "full-row")}
      <div class="piano-row-label"><span>A0</span><span>E4</span></div>
      ${pianoBoardHTML(21, 64, 0, "full-row")}
    </div>`;
    board.scrollLeft = 0;
    pianoScrollToCenter = false;
  } else {
    const whites = [];
    for (let m = START; m <= END; m++) if (!BLACK_PCS.has(mod12(m))) whites.push(m);
    board.innerHTML = pianoBoardHTML(START, END, minWidth);
    if (pianoScrollToCenter) {
      // Land on middle C (or the selected notes) after widening the range.
      const focus = reverse.pianoMidis.length
        ? reverse.pianoMidis.reduce((a, b) => a + b, 0) / reverse.pianoMidis.length
        : 60;
      const frac = whites.filter((w) => w < focus).length / whites.length;
      board.scrollLeft = Math.max(0, board.scrollWidth * frac - board.clientWidth / 2);
      pianoScrollToCenter = false;
    } else {
      board.scrollLeft = prevScroll; // re-rendering must not jump the scroll
    }
  }
  board.querySelectorAll("[data-midi]").forEach((b) =>
    b.addEventListener("click", () => {
      const m = Number(b.dataset.midi);
      if (reverse.pianoMidis.includes(m)) {
        reverse.pianoMidis = reverse.pianoMidis.filter((x) => x !== m);
      } else {
        reverse.pianoMidis.push(m);
        playMidi(m);
      }
      renderReverse();
    }));
}
function renderReverseGuitar() {
  const rows = [];
  // header row: fret numbers
  let header = `<div></div>`;
  for (let f = 0; f <= REVERSE_FRETS; f++)
    header += `<div style="text-align:center;color:var(--muted);font-size:12px">${f === 0 ? "open" : f}</div>`;
  rows.push(header);
  for (let s = 5; s >= 0; s--) { // display 1st string on top
    let row = `<div style="align-self:center;color:var(--muted);font-size:12px">${["6th","5th","4th","3rd","2nd","1st"][s]}</div>`;
    for (let f = 0; f <= REVERSE_FRETS; f++) {
      const on = reverse.frets[s] === f;
      const pc = mod12(OPEN_MIDI[s] + f);
      row += `<button class="cell ${on ? "on" : ""} ${f === 0 ? "open-string" : ""}" data-string="${s}" data-fret="${f}" aria-pressed="${on}">${PC_NAMES_FLAT[pc]}</button>`;
    }
    rows.push(row);
  }
  $("reverseBoard").innerHTML =
    `<div class="reverse-grid" style="grid-template-columns:44px repeat(${REVERSE_FRETS + 1},1fr)">${rows.join("")}</div>`;
  $("reverseBoard").querySelectorAll("[data-string]").forEach((b) =>
    b.addEventListener("click", () => {
      const s = Number(b.dataset.string), f = Number(b.dataset.fret);
      if (reverse.frets[s] === f) reverse.frets[s] = -1;
      else { reverse.frets[s] = f; playNoteAt(s, f); }
      renderReverse();
    }));
}
function renderReverseResult() {
  const result = instruments.reverse === "piano"
    ? reverseLookupNotes(reverse.pianoMidis)
    : reverseLookup(reverse.frets);
  reverse.candidate = result.candidates[0] || null;
  const box = $("reverseResult");
  if (!result.candidates.length) {
    box.innerHTML = `<p class="note">${t("notes")}: ${result.noteNames.join(" ") || "—"} · ${t("noCandidate")}</p>`;
    return;
  }
  track("reverse_lookup", { chord: result.candidates[0].displayName, instrument: instruments.reverse });
  analytics.shareStats({ chords: [result.candidates[0].displayName] });
  box.innerHTML = `<p class="note">${t("notes")}: ${result.noteNames.join(" ")}</p>` +
    result.candidates.map((c, i) => `
      <div class="candidate">
        <button type="button" class="candidate-main" data-hear-candidate="${i}"
          aria-label="${t("hearIt")} ${c.displayName}">
          <span class="cname">${c.displayName}</span>
          <span class="ctones"> ${c.tones.map((tone) => `${tone.name}(${tone.degree})`).join(" ")}</span>
          <span class="ctones">${c.exact ? t("exact") : `${t("omitted")}: ${c.missingLabels.join(", ")}`}</span>
        </button>
        <button data-use="${i}">${t("sendToCompose")}</button>
      </div>`).join("");
  box.querySelectorAll("[data-hear-candidate]").forEach((b) =>
    b.addEventListener("click", () => {
      if (instruments.reverse === "piano") {
        playFrets([], "piano", null, [...reverse.pianoMidis].sort((a, b2) => a - b2));
      } else {
        playFrets(reverse.frets);
      }
    }));
  box.querySelectorAll("[data-use]").forEach((b) =>
    b.addEventListener("click", () => {
      const c = result.candidates[Number(b.dataset.use)];
      const source = b.closest(".candidate") || b;
      if (instruments.reverse === "piano") {
        addToComposeAnimated(source, c.spec, null, "piano",
          [...reverse.pianoMidis].sort((a, b2) => a - b2));
      } else {
        addToComposeAnimated(source, c.spec, reverse.frets, "guitar");
      }
      // Stay on Reverse lookup; the star motion shows it was added.
    }));
}
$("reverseClear").addEventListener("click", () => {
  reverse.frets = [-1, -1, -1, -1, -1, -1];
  reverse.pianoMidis = [];
  renderReverse();
});
$("reversePlay").addEventListener("click", () => {
  if (instruments.reverse === "piano") {
    playFrets([], "piano", null, [...reverse.pianoMidis].sort((a, b) => a - b));
  } else {
    playFrets(reverse.frets);
  }
});
$("reverseToCompose").addEventListener("click", (event) => {
  if (!reverse.candidate) return;
  if (instruments.reverse === "piano") {
    addToComposeAnimated(event.currentTarget, reverse.candidate.spec, null, "piano",
      [...reverse.pianoMidis].sort((a, b) => a - b));
  } else {
    addToComposeAnimated(event.currentTarget, reverse.candidate.spec,
      reverse.frets, "guitar");
  }
  // Stay on Reverse lookup; the star motion shows it was added.
});

// ================= SHARE (❤, top right) =================
// Liked it? Share it. Phones get the native share sheet; everywhere else
// gets X / Threads / copy-link choices. URL is the current page, so this
// works before and after launch.
function shareData() {
  return { title: "GAR CHORD LAB", text: t("shareText"), url: location.href };
}
function setShareMenuOpen(open) {
  $("shareMenu").hidden = !open;
  $("shareOpen").setAttribute("aria-expanded", String(open));
  if (open) $("shareStatus").textContent = "";
}
// Share prompt bookkeeping: shown once, and never again after a share.
const SHARE_PROMPT_KEY = "gar-share-prompt-done";
function markSharePromptDone() {
  store.set(SHARE_PROMPT_KEY, true);
  $("sharePrompt").hidden = true;
}
// Returns "shared", "aborted", or "unavailable" (caller shows choices).
async function tryNativeShare() {
  const data = shareData();
  if (!navigator.share || (navigator.canShare && !navigator.canShare(data)))
    return "unavailable";
  try {
    await navigator.share(data);
    track("share", { method: "native" });
    markSharePromptDone();
    return "shared";
  } catch (e) {
    if (e && e.name === "AbortError") return "aborted"; // user closed the sheet
    return "unavailable"; // fall through to choices
  }
}
$("shareOpen").addEventListener("click", async () => {
  if (await tryNativeShare() === "unavailable")
    setShareMenuOpen($("shareMenu").hidden);
});
document.querySelectorAll("[data-share]").forEach((btn) => {
  btn.addEventListener("click", async () => {
    const { text, url } = shareData();
    const kind = btn.dataset.share;
    track("share", { method: kind });
    store.set(SHARE_PROMPT_KEY, true); // shared: never prompt again
    if (kind === "x") {
      window.open("https://x.com/intent/post?text=" + encodeURIComponent(text) +
        "&url=" + encodeURIComponent(url), "_blank", "noopener");
      setShareMenuOpen(false);
      $("sharePrompt").hidden = true;
    } else if (kind === "threads") {
      window.open("https://www.threads.net/intent/post?text=" +
        encodeURIComponent(text + "\n" + url), "_blank", "noopener");
      setShareMenuOpen(false);
      $("sharePrompt").hidden = true;
    } else if (kind === "copy") {
      let copied = false;
      try { await navigator.clipboard.writeText(url); copied = true; }
      catch {
        const ta = document.createElement("textarea");
        ta.value = url; ta.style.position = "fixed"; ta.style.opacity = "0";
        document.body.appendChild(ta); ta.select();
        try { copied = document.execCommand("copy"); } catch {}
        ta.remove();
      }
      if (copied) {
        $("shareStatus").textContent = t("linkCopied");
        if (!$("sharePrompt").hidden) {
          $("sharePromptStatus").textContent = t("linkCopied");
          setTimeout(() => { $("sharePrompt").hidden = true; }, 1400);
        }
      }
    }
  });
});
document.addEventListener("click", (e) => {
  if (!$("shareMenu").hidden && !e.target.closest(".share-wrap"))
    setShareMenuOpen(false);
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !$("shareMenu").hidden) {
    setShareMenuOpen(false);
    $("shareOpen").focus();
  }
});

// ---- share prompt: once, after ~3 minutes of visible use ----
// Time in a hidden tab does not count. Closing it, or sharing by any
// route, records done in this browser and it never appears again.
(function initSharePrompt() {
  if (store.get(SHARE_PROMPT_KEY, false)) return;
  const NEED_MS = 3 * 60 * 1000;
  let activeMs = 0;
  let visibleSince = document.visibilityState === "visible" ? Date.now() : null;
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      visibleSince = Date.now();
    } else if (visibleSince !== null) {
      activeMs += Date.now() - visibleSince;
      visibleSince = null;
    }
  });
  const timer = setInterval(() => {
    if (store.get(SHARE_PROMPT_KEY, false)) { clearInterval(timer); return; }
    const total = activeMs + (visibleSince !== null ? Date.now() - visibleSince : 0);
    if (total < NEED_MS) return;
    if (!$("panel-feedback").hidden) return; // don't stack on the feedback modal
    clearInterval(timer);
    store.set(SHARE_PROMPT_KEY, true); // shown once, whatever happens next
    $("sharePrompt").hidden = false;
    track("share_prompt_show", {});
  }, 1000);
})();
$("sharePromptClose").addEventListener("click", () => {
  track("share_prompt_close", {});
  markSharePromptDone();
});
$("sharePromptShare").addEventListener("click", async () => {
  track("share_prompt_click", {});
  if (await tryNativeShare() === "unavailable")
    $("sharePromptChoices").hidden = false;
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !$("sharePrompt").hidden) markSharePromptDone();
});

// ================= FEEDBACK =================
// Opened from the header's top-right button, not a tab.
function setFeedbackOpen(open) {
  $("panel-feedback").hidden = !open;
  $("feedbackBackdrop").hidden = !open;
  if (open) { track("feedback_open", {}); $("fbMessage").focus(); }
}
$("feedbackOpen").addEventListener("click", () => setFeedbackOpen(true));
$("analyticsToggle").addEventListener("click", () => {
  analytics.setOptOut(!analytics.optedOut());
  renderAnalyticsToggle();
});
$("feedbackClose").addEventListener("click", () => setFeedbackOpen(false));
$("feedbackBackdrop").addEventListener("click", () => setFeedbackOpen(false));
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !$("panel-feedback").hidden) setFeedbackOpen(false);
});
// Web3Forms: with no access key configured, nothing is sent and the
// message is kept in this browser only.
$("feedbackForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const payload = {
    category: $("fbCategory").value,
    name: $("fbName").value.trim(),
    message: $("fbMessage").value.trim(),
    lang, createdAt: new Date().toISOString(),
  };
  if (!payload.message) return;
  const endpoint = window.GAR_FEEDBACK_ENDPOINT;
  const accessKey = window.GAR_WEB3FORMS_ACCESS_KEY;
  const keepLocal = () => {
    const items = store.get("gar-feedback-local", []);
    items.unshift(payload);
    store.set("gar-feedback-local", items);
  };
  if (!endpoint || !accessKey) {
    keepLocal();
    $("fbStatus").textContent = t("fbStoredLocal");
    $("fbMessage").value = "";
    return;
  }
  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Accept": "application/json" },
      body: JSON.stringify({
        access_key: accessKey,
        subject: "GAR CHORD LAB feedback (" + payload.category + ")",
        from_name: payload.name || "GAR CHORD LAB visitor",
        ...payload,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.success === false) throw new Error(String(res.status));
    $("fbStatus").textContent = t("fbSent");
    $("fbMessage").value = "";
    track("feedback_send", { category: payload.category });
  } catch {
    keepLocal();
    $("fbStatus").textContent = t("fbFailed");
  }
});

// ---- init ----
fillScaleSelect($("composeScale"), "major");
fillKeySelect($("chordKey"), 0);
fillScaleSelect($("chordScale"), "major");
function renderAll() {
  renderInstrumentToggles();
  renderBars();
  renderEditor();
  renderSaved();
  renderChords();
  renderReverse();
}
applyLang();
track("page_view", {});
