import { TTSManager } from "./tts/tts-manager.js";
import { BrowserTTSEngine } from "./tts/browser-tts.js";
import { PiperTTSEngine } from "./tts/piper-tts.js";

(() => {
  "use strict";

  const LEVELS = ["1", "2", "3", "4", "5", "6", "7-9"];
  const LEVEL_FILES = LEVELS.map((lvl) => `./data/hsk3_level_${lvl}.json`);
  const DATA_CACHE_NAME = "hsk3-data-v2026-11-7";
  const BATCH_SIZE = 60;

  const STORAGE_KEYS = {
    bookmarks: "hsk3_bookmarks_v1",
    theme: "hsk3_theme_v1",
    voice: "hsk3_voice_v1",
    rate: "hsk3_rate_v1",
    script: "hsk3_script_v1",
    srs: "hsk3_srs_v1",
    srsStats: "hsk3_srs_stats_v1",
    ttsEngine: "hsk3_tts_engine_v1"
  };

  const browserEngine = new BrowserTTSEngine();
  const piperEngine = new PiperTTSEngine();
  const ttsManager = new TTSManager({ fallbackEngineId: "browser", preferredEngineId: "browser" });
  ttsManager.registerEngine(browserEngine);
  ttsManager.registerEngine(piperEngine);

  const DAY_MS = 24 * 60 * 60 * 1000;
  const LEVEL_UNLOCK_RATIO = 0.7;

  const state = {
    allWords: [],
    filteredWords: [],
    visibleCount: BATCH_SIZE,
    loadedLevels: new Set(),
    activeLevel: "all",
    query: "",
    pos: "",
    topic: "",
    register: "",
    change: "",
    script: "both",
    sort: "no",
    bookmarksOnly: false,
    hidePinyin: false,
    hideEnglish: false,
    bookmarks: new Set(),
    dialogIndex: -1,
    dialogCloze: false,
    voices: [],
    selectedVoiceURI: "",
    speechRate: 0.95,
    deferredInstallPrompt: null,
    activeSpeakBtn: null,
    toastTimer: null,
    // Listening practice / SRS
    srs: {},
    srsStats: { totalReviews: 0, easyByDay: {} },
    listenCard: null,
    listenLastCardId: null,
    listenShowPinyin: false,
    listenShowEnglish: false,
    listenShowingStats: false
  };

  const el = {};

  const SVG_SPEAK = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/></svg>`;
  const SVG_STAR = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`;

  function cacheElements() {
    const ids = [
      "listenModeBtn", "cacheStatusBtn", "cacheStatusText", "cacheStatusShort",
      "installBtn", "themeToggleBtn", "settingsBtn",
      "searchForm", "searchInput", "clearSearchBtn", "toggleFiltersBtn", "advancedFilters",
      "levelTabs", "posFilter", "topicFilter", "registerFilter", "changeFilter",
      "scriptFilter", "sortFilter", "resultsSummary", "bookmarksOnlyBtn", "bookmarkCount",
      "togglePinyinBtn", "toggleEnglishBtn", "resetFiltersBtn", "loadingBanner",
      "loadingText", "vocabGrid", "emptyState", "emptyResetBtn", "loadMoreWrap",
      "loadMoreBtn", "wordDialog", "dialogMeta", "dialogBookmarkBtn", "dialogCloseBtn",
      "dialogHanzi", "dialogTraditional", "dialogPinyin", "dialogPinyinNum",
      "dialogSpeakWordBtn", "dialogSpeakSlowBtn", "dialogCopyHanziBtn", "dialogCopyPinyinBtn", "dialogEn",
      "dialogPosRow", "dialogExampleSection", "dialogClozeBtn", "dialogSpeakExampleBtn",
      "dialogSpeakExampleSlowBtn", "dialogExampleZh", "dialogExamplePinyin", "dialogExampleEn",
      "dialogToneList", "dialogChars", "dialogTagsSection", "dialogTags",
      "dialogPrevBtn", "dialogNextBtn", "dialogIndex",
      "settingsDialog", "settingsCloseBtn", "swDetailText", "cacheGrid",
      "refreshCacheBtn", "piperToggle", "piperStatusBadge", "piperStatusText",
      "piperProgressWrap", "piperProgressBar", "piperDownloadBtn", "piperPurgeBtn",
      "voiceWarning", "voiceSelect", "rateSlider", "rateValue",
      "testVoiceBtn", "toast",
      "listenDialog", "listenLevelPill", "listenStatsToggleBtn", "listenStatsToggleLabel",
      "listenCloseBtn", "listenPracticeView", "listenQueueInfo", "listenLevelProgress",
      "listenCard", "listenWave", "listenPrompt", "listenPinyinBox", "listenPinyinText",
      "listenEnglishBox", "listenEnglishText", "listenSpeakBtn", "listenRevealPinyinBtn",
      "listenRevealEnglishBtn", "listenDontKnowBtn", "listenEasyBtn", "listenEasyInterval",
      "listenStatsView", "statTotalReviews", "statSeenCards", "statEasyPct", "statMissPct",
      "statRatioCaption", "ratioEasyBar", "ratioMissBar", "statChartTotal",
      "statChartContainer", "statLevelsList", "listenExportBtn", "listenImportBtn",
      "listenImportInput", "listenResetStatsBtn"
    ];
    for (const id of ids) {
      el[id] = document.getElementById(id);
    }
  }

  function loadPreferences() {
    try {
      const savedBookmarks = JSON.parse(localStorage.getItem(STORAGE_KEYS.bookmarks) || "[]");
      state.bookmarks = new Set(Array.isArray(savedBookmarks) ? savedBookmarks : []);
    } catch {
      state.bookmarks = new Set();
    }

    try {
      const savedSrs = JSON.parse(localStorage.getItem(STORAGE_KEYS.srs) || "{}");
      state.srs = savedSrs && typeof savedSrs === "object" ? savedSrs : {};
    } catch {
      state.srs = {};
    }

    try {
      const savedStats = JSON.parse(localStorage.getItem(STORAGE_KEYS.srsStats) || "{}");
      state.srsStats = {
        totalReviews: Number(savedStats.totalReviews) || 0,
        easyByDay: savedStats.easyByDay && typeof savedStats.easyByDay === "object" ? savedStats.easyByDay : {}
      };
    } catch {
      state.srsStats = { totalReviews: 0, easyByDay: {} };
    }

    const savedTheme = localStorage.getItem(STORAGE_KEYS.theme);
    const prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
    const theme = savedTheme || (prefersDark ? "dark" : "light");
    document.documentElement.setAttribute("data-theme", theme);

    const savedScript = localStorage.getItem(STORAGE_KEYS.script);
    if (savedScript && ["both", "simplified", "traditional"].includes(savedScript)) {
      state.script = savedScript;
      el.scriptFilter.value = savedScript;
    }

    const savedRate = parseFloat(localStorage.getItem(STORAGE_KEYS.rate));
    if (!Number.isNaN(savedRate) && savedRate >= 0.5 && savedRate <= 1.25) {
      state.speechRate = savedRate;
      el.rateSlider.value = String(savedRate);
      el.rateValue.textContent = `${savedRate.toFixed(2).replace(/\.00$/, "")}×`;
    }

    state.selectedVoiceURI = localStorage.getItem(STORAGE_KEYS.voice) || "";
    browserEngine.setVoiceURI(state.selectedVoiceURI);

    const savedEngine = localStorage.getItem(STORAGE_KEYS.ttsEngine);
    if (savedEngine === "piper") {
      ttsManager.setPreferredEngineId("piper");
    } else {
      ttsManager.setPreferredEngineId("browser");
    }
    updateBookmarkCount();
  }

  function saveBookmarks() {
    try {
      localStorage.setItem(STORAGE_KEYS.bookmarks, JSON.stringify([...state.bookmarks]));
    } catch {
      // ignore quota errors
    }
    updateBookmarkCount();
  }

  function updateBookmarkCount() {
    el.bookmarkCount.textContent = String(state.bookmarks.size);
  }

  function stripPinyin(str) {
    if (!str) return "";
    return str
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/ü/g, "v")
      .replace(/[^a-z0-9\s]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function prepareWord(w) {
    const pinyinPlain = stripPinyin(w.pinyin);
    const pinyinCompact = pinyinPlain.replace(/\s+/g, "");
    const pinyinNumPlain = (w.pinyin_numbered || "").toLowerCase();
    const pinyinNumCompact = pinyinNumPlain.replace(/\s+/g, "");
    const tagsStr = Array.isArray(w.topic_tags) ? w.topic_tags.join(" ").toLowerCase() : "";
    const enLower = (w.en || "").toLowerCase();

    w._pinyinPlain = pinyinPlain;
    w._pinyinCompact = pinyinCompact;
    w._pinyinNumCompact = pinyinNumCompact;
    w._enLower = enLower;
    w._tagsLower = tagsStr;
    w._exampleZh = w.example_zh || "";
    w._levelOrder = w.level === "7-9" ? 7 : Number(w.level);
    w._len = (w.hanzi || "").length;
    return w;
  }

  function levelLabel(lvl) {
    return lvl === "7-9" ? "HSK 7–9" : `HSK ${lvl}`;
  }

  function changeBadgeInfo(change) {
    switch (change) {
      case "new":
        return { text: "New", cls: "badge-new", title: "New in HSK 3.0" };
      case "level_down":
        return { text: "Moved ↓", cls: "badge-move", title: "Moved from a higher HSK 2.0 level" };
      case "level_up":
        return { text: "Moved ↑", cls: "badge-move", title: "Moved from a lower HSK 2.0 level" };
      default:
        return null;
    }
  }

  async function loadAllData() {
    el.loadingBanner.classList.remove("hidden");
    el.loadingText.textContent = "Loading HSK 1 vocabulary…";

    // Load Level 1 first for instant display
    try {
      await fetchAndAppendLevel("1");
      populateDynamicFilters();
      applyFilters();
      updateLevelCounts();
      el.loadingText.textContent = "Loading HSK 2–9 vocabulary in background…";
    } catch (err) {
      el.loadingText.textContent = "Could not load HSK JSON files. Ensure you are serving via HTTP/HTTPS.";
      showToast("Failed to load HSK data files.");
      return;
    }

    // Load remaining levels concurrently
    const remaining = LEVELS.slice(1);
    const results = await Promise.allSettled(remaining.map((lvl) => fetchAndAppendLevel(lvl)));

    const failed = results.filter((r) => r.status === "rejected").length;
    if (failed > 0) {
      showToast(`Loaded with ${failed} level file error(s).`);
    }

    // Keep consistent syllabus order
    state.allWords.sort((a, b) => a.no - b.no);
    populateDynamicFilters();
    updateLevelCounts();
    applyFilters();
    el.loadingBanner.classList.add("hidden");
    updateCacheStatusUI();
  }

  async function fetchAndAppendLevel(lvl) {
    const res = await fetch(`./data/hsk3_level_${lvl}.json`);
    if (!res.ok) throw new Error(`HTTP ${res.status} for level ${lvl}`);
    const payload = await res.json();
    const list = Array.isArray(payload) ? payload : payload.vocabulary || [];
    for (let i = 0; i < list.length; i++) {
      state.allWords.push(prepareWord(list[i]));
    }
    state.loadedLevels.add(lvl);
  }

  function updateLevelCounts() {
    const counts = { "1": 0, "2": 0, "3": 0, "4": 0, "5": 0, "6": 0, "7-9": 0 };
    for (const w of state.allWords) {
      const k = String(w.level);
      if (k in counts) counts[k]++;
    }
    const allEl = document.getElementById("count-all");
    if (allEl) allEl.textContent = state.allWords.length.toLocaleString();
    for (const lvl of LEVELS) {
      const node = document.getElementById(`count-${lvl}`);
      if (node) node.textContent = counts[lvl].toLocaleString();
    }
  }

  function populateDynamicFilters() {
    const posSet = new Set();
    const topicSet = new Set();

    for (const w of state.allWords) {
      if (Array.isArray(w.pos_en)) {
        for (const p of w.pos_en) posSet.add(p);
      }
      if (Array.isArray(w.topic_tags)) {
        for (const t of w.topic_tags) topicSet.add(t);
      }
    }

    const currentPos = el.posFilter.value;
    const posList = [...posSet].sort();
    el.posFilter.innerHTML = `<option value="">All parts of speech</option>` +
      posList.map((p) => `<option value="${escapeAttr(p)}">${escapeHtml(capitalize(p))}</option>`).join("");
    if (posSet.has(currentPos)) el.posFilter.value = currentPos;

    const currentTopic = el.topicFilter.value;
    const topicList = [...topicSet].sort();
    el.topicFilter.innerHTML = `<option value="">All topics (${topicList.length})</option>` +
      topicList.map((t) => `<option value="${escapeAttr(t)}">${escapeHtml(capitalize(t))}</option>`).join("");
    if (topicSet.has(currentTopic)) el.topicFilter.value = currentTopic;
  }

  function matchesQuery(w, rawQuery, plainQuery, compactQuery) {
    if (!rawQuery) return true;
    if (w.hanzi && w.hanzi.includes(rawQuery)) return true;
    if (w.traditional && w.traditional.includes(rawQuery)) return true;
    if (w.pinyin && w.pinyin.toLowerCase().includes(rawQuery)) return true;
    if (plainQuery && w._pinyinPlain.includes(plainQuery)) return true;
    if (compactQuery && w._pinyinCompact.includes(compactQuery)) return true;
    if (compactQuery && w._pinyinNumCompact.includes(compactQuery)) return true;
    if (w._enLower.includes(rawQuery)) return true;
    if (w._tagsLower.includes(rawQuery)) return true;
    if (w._exampleZh.includes(rawQuery)) return true;
    return false;
  }

  function applyFilters() {
    const rawQuery = state.query.trim().toLowerCase();
    const plainQuery = stripPinyin(rawQuery);
    const compactQuery = plainQuery.replace(/\s+/g, "");

    const filtered = state.allWords.filter((w) => {
      if (state.activeLevel !== "all" && String(w.level) !== state.activeLevel) return false;
      if (state.bookmarksOnly && !state.bookmarks.has(w.id)) return false;
      if (state.pos && (!Array.isArray(w.pos_en) || !w.pos_en.includes(state.pos))) return false;
      if (state.topic && (!Array.isArray(w.topic_tags) || !w.topic_tags.includes(state.topic))) return false;
      if (state.register && w.register !== state.register) return false;
      if (state.change && w.change !== state.change) return false;
      if (!matchesQuery(w, rawQuery, plainQuery, compactQuery)) return false;
      return true;
    });

    if (state.sort === "pinyin") {
      filtered.sort((a, b) => a._pinyinPlain.localeCompare(b._pinyinPlain) || a.no - b.no);
    } else if (state.sort === "length") {
      filtered.sort((a, b) => a._len - b._len || a.no - b.no);
    } else if (state.sort === "level") {
      filtered.sort((a, b) => a._levelOrder - b._levelOrder || a.no - b.no);
    } else {
      filtered.sort((a, b) => a.no - b.no);
    }

    state.filteredWords = filtered;
    state.visibleCount = BATCH_SIZE;
    renderResults();
    updateResetVisibility();
  }

  function updateResetVisibility() {
    const hasFilters = Boolean(
      state.query.trim() ||
      state.activeLevel !== "all" ||
      state.pos ||
      state.topic ||
      state.register ||
      state.change ||
      state.bookmarksOnly ||
      state.sort !== "no"
    );
    el.resetFiltersBtn.classList.toggle("hidden", !hasFilters);
  }

  function renderResults() {
    const total = state.filteredWords.length;
    const shown = Math.min(total, state.visibleCount);

    if (state.allWords.length === 0) {
      el.resultsSummary.textContent = "Loading vocabulary…";
      return;
    }

    const levelSuffix = state.activeLevel === "all" ? "" : ` in ${levelLabel(state.activeLevel)}`;
    el.resultsSummary.textContent = total === 0
      ? `No matching words${levelSuffix}`
      : `Showing ${shown.toLocaleString()} of ${total.toLocaleString()} word${total === 1 ? "" : "s"}${levelSuffix}`;

    el.vocabGrid.innerHTML = "";
    el.vocabGrid.classList.toggle("hide-pinyin", state.hidePinyin);
    el.vocabGrid.classList.toggle("hide-english", state.hideEnglish);

    if (total === 0) {
      el.emptyState.classList.remove("hidden");
      el.loadMoreWrap.classList.add("hidden");
      return;
    }

    el.emptyState.classList.add("hidden");
    const frag = document.createDocumentFragment();
    for (let i = 0; i < shown; i++) {
      frag.appendChild(createWordCard(state.filteredWords[i], i));
    }
    el.vocabGrid.appendChild(frag);

    if (shown < total) {
      const remaining = total - shown;
      el.loadMoreWrap.classList.remove("hidden");
      el.loadMoreBtn.textContent = `Show ${Math.min(BATCH_SIZE, remaining)} more (${remaining.toLocaleString()} remaining)`;
    } else {
      el.loadMoreWrap.classList.add("hidden");
    }
  }

  function appendMoreResults() {
    const total = state.filteredWords.length;
    const start = state.visibleCount;
    const end = Math.min(total, start + BATCH_SIZE);
    if (start >= end) return;

    const frag = document.createDocumentFragment();
    for (let i = start; i < end; i++) {
      frag.appendChild(createWordCard(state.filteredWords[i], i));
    }
    el.vocabGrid.appendChild(frag);
    state.visibleCount = end;

    el.resultsSummary.textContent =
      `Showing ${end.toLocaleString()} of ${total.toLocaleString()} words` +
      (state.activeLevel === "all" ? "" : ` in ${levelLabel(state.activeLevel)}`);

    if (end < total) {
      const remaining = total - end;
      el.loadMoreBtn.textContent = `Show ${Math.min(BATCH_SIZE, remaining)} more (${remaining.toLocaleString()} remaining)`;
    } else {
      el.loadMoreWrap.classList.add("hidden");
    }
  }

  function createWordCard(w, idx) {
    const card = document.createElement("article");
    card.className = "word-card";
    card.tabIndex = 0;
    card.setAttribute("role", "button");
    card.setAttribute("aria-label", `${w.hanzi}, ${w.pinyin}, ${w.en}`);

    const mainScript = state.script === "traditional" ? (w.traditional || w.hanzi) : w.hanzi;
    const showAltTrad = state.script === "both" && w.traditional && w.traditional !== w.hanzi;
    const isBookmarked = state.bookmarks.has(w.id);

    const posBadges = (w.pos_en || []).slice(0, 2)
      .map((p) => `<span class="badge badge-pos">${escapeHtml(p)}</span>`)
      .join("");

    const changeInfo = changeBadgeInfo(w.change);
    const changeBadge = changeInfo
      ? `<span class="badge ${changeInfo.cls}" title="${escapeAttr(changeInfo.title)}">${escapeHtml(changeInfo.text)}</span>`
      : "";

    const exampleHtml = w.example_zh
      ? `<div class="card-example">
          <div class="card-example-text">
            <p class="example-zh-card">${escapeHtml(w.example_zh)}</p>
            <p class="example-pinyin-card">${escapeHtml(w.example_pinyin || "")}</p>
            <p class="example-en-card">${escapeHtml(w.example_en || "")}</p>
          </div>
          <button class="mini-btn card-example-speak" type="button" title="Speak example phrase" aria-label="Speak example phrase">${SVG_SPEAK}<span>Phrase</span></button>
        </div>`
      : "";

    card.innerHTML = `
      <div class="card-top">
        <div class="card-badges">
          <span class="badge badge-level">${escapeHtml(levelLabel(w.level))}</span>
          ${posBadges}
          ${changeBadge}
        </div>
        <div class="card-actions">
          <button class="card-icon-btn card-speak-btn" type="button" title="Speak word" aria-label="Speak ${escapeAttr(w.hanzi)}">${SVG_SPEAK}</button>
          <button class="card-icon-btn card-bookmark-btn ${isBookmarked ? "bookmarked" : ""}" type="button" title="${isBookmarked ? "Remove bookmark" : "Save word"}" aria-label="Toggle bookmark for ${escapeAttr(w.hanzi)}">${SVG_STAR}</button>
        </div>
      </div>
      <div class="card-headword">
        <span class="hanzi">${escapeHtml(mainScript)}</span>
        ${showAltTrad ? `<span class="hanzi-trad">${escapeHtml(w.traditional)}</span>` : ""}
      </div>
      <div class="pinyin">${escapeHtml(w.pinyin || "")}</div>
      <p class="definition">${escapeHtml(w.en || "")}</p>
      ${exampleHtml}
    `;

    const speakBtn = card.querySelector(".card-speak-btn");
    speakBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      speakText(w.hanzi, state.speechRate, speakBtn);
    });

    const bookmarkBtn = card.querySelector(".card-bookmark-btn");
    bookmarkBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleBookmark(w.id, bookmarkBtn);
    });

    const exSpeakBtn = card.querySelector(".card-example-speak");
    if (exSpeakBtn) {
      exSpeakBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        speakText(w.example_zh, state.speechRate, exSpeakBtn);
      });
    }

    card.addEventListener("click", () => openWordDialog(idx));
    card.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        openWordDialog(idx);
      }
    });

    return card;
  }

  function toggleBookmark(id, btnEl) {
    if (state.bookmarks.has(id)) {
      state.bookmarks.delete(id);
      if (btnEl) btnEl.classList.remove("bookmarked");
    } else {
      state.bookmarks.add(id);
      if (btnEl) btnEl.classList.add("bookmarked");
    }
    saveBookmarks();

    if (state.bookmarksOnly) {
      applyFilters();
    } else {
      // Sync dialog button if same word is open
      const current = state.filteredWords[state.dialogIndex];
      if (current && current.id === id) {
        el.dialogBookmarkBtn.classList.toggle("bookmarked", state.bookmarks.has(id));
      }
    }
  }

  // Word Detail Dialog
  function openWordDialog(idx) {
    if (idx < 0 || idx >= state.filteredWords.length) return;
    state.dialogIndex = idx;
    state.dialogCloze = false;
    renderWordDialog();
    if (!el.wordDialog.open) {
      el.wordDialog.showModal();
    }
  }

  function renderWordDialog() {
    const w = state.filteredWords[state.dialogIndex];
    if (!w) return;

    const metaParts = [
      `<span class="badge badge-level">${escapeHtml(levelLabel(w.level))}</span>`,
      `<span class="badge badge-pos">#${w.no}</span>`
    ];
    if (w.hsk2_level) {
      metaParts.push(`<span class="badge badge-pos">HSK 2.0: L${w.hsk2_level}</span>`);
    } else {
      metaParts.push(`<span class="badge badge-new">New in HSK 3.0</span>`);
    }
    el.dialogMeta.innerHTML = metaParts.join("");

    const isSaved = state.bookmarks.has(w.id);
    el.dialogBookmarkBtn.classList.toggle("bookmarked", isSaved);

    el.dialogHanzi.textContent = w.hanzi_official || w.hanzi;
    if (w.traditional && w.traditional !== w.hanzi) {
      el.dialogTraditional.textContent = w.traditional;
      el.dialogTraditional.classList.remove("hidden");
    } else {
      el.dialogTraditional.classList.add("hidden");
    }

    el.dialogPinyin.textContent = w.pinyin || "";
    el.dialogPinyinNum.textContent = w.pinyin_numbered || "";
    el.dialogEn.textContent = w.en || "";

    const posChips = (w.pos_en || []).map((p, i) => {
      const zh = i === 0 && w.pos ? ` (${w.pos})` : "";
      return `<span class="badge badge-pos">${escapeHtml(capitalize(p) + zh)}</span>`;
    });
    if (w.register) {
      posChips.push(`<span class="badge badge-move">${escapeHtml(capitalize(w.register))}</span>`);
    }
    el.dialogPosRow.innerHTML = posChips.join("");

    if (w.example_zh) {
      el.dialogExampleSection.classList.remove("hidden");
      el.dialogClozeBtn.setAttribute("aria-pressed", String(state.dialogCloze));
      el.dialogExampleZh.textContent = state.dialogCloze && w.example_cloze ? w.example_cloze : w.example_zh;
      el.dialogExamplePinyin.textContent = state.dialogCloze ? "Click Cloze again to reveal" : (w.example_pinyin || "");
      el.dialogExampleEn.textContent = w.example_en || "";
    } else {
      el.dialogExampleSection.classList.add("hidden");
    }

    const toneRows = [];
    if (w.tone_pattern) {
      const surface = w.tone_sandhi_surface && w.tone_sandhi_surface !== w.tone_pattern
        ? `${w.tone_pattern} → ${w.tone_sandhi_surface} (sandhi)`
        : w.tone_pattern;
      toneRows.push(`<dt>Tones</dt><dd>${escapeHtml(surface)}</dd>`);
    }
    toneRows.push(`<dt>Neutral tone</dt><dd>${w.has_neutral_tone ? "Yes" : "No"}</dd>`);
    toneRows.push(`<dt>Erhua (-r)</dt><dd>${w.has_erhua ? "Yes" : "No"}</dd>`);
    if (w.gf2021_level) {
      toneRows.push(`<dt>GF 2021</dt><dd>Level ${escapeHtml(String(w.gf2021_level))}</dd>`);
    }
    el.dialogToneList.innerHTML = toneRows.join("");

    const chars = Array.isArray(w.chars) && w.chars.length > 0 ? w.chars : [...w.hanzi];
    el.dialogChars.innerHTML = chars
      .map((ch) => `<button class="char-chip" type="button" data-char="${escapeAttr(ch)}" title="Search words containing ${escapeAttr(ch)}">${escapeHtml(ch)}</button>`)
      .join("");
    el.dialogChars.querySelectorAll(".char-chip").forEach((btn) => {
      btn.addEventListener("click", () => {
        el.wordDialog.close();
        el.searchInput.value = btn.dataset.char;
        state.query = btn.dataset.char;
        state.activeLevel = "all";
        updateActiveLevelTab();
        el.clearSearchBtn.classList.remove("hidden");
        applyFilters();
      });
    });

    if (Array.isArray(w.topic_tags) && w.topic_tags.length > 0) {
      el.dialogTagsSection.classList.remove("hidden");
      el.dialogTags.innerHTML = w.topic_tags
        .map((t) => `<button class="badge badge-tag" type="button" data-tag="${escapeAttr(t)}">#${escapeHtml(t)}</button>`)
        .join("");
      el.dialogTags.querySelectorAll(".badge-tag").forEach((btn) => {
        btn.addEventListener("click", () => {
          el.wordDialog.close();
          state.topic = btn.dataset.tag;
          el.topicFilter.value = btn.dataset.tag;
          state.activeLevel = "all";
          updateActiveLevelTab();
          applyFilters();
        });
      });
    } else {
      el.dialogTagsSection.classList.add("hidden");
    }

    el.dialogIndex.textContent = `${state.dialogIndex + 1} / ${state.filteredWords.length}`;
    el.dialogPrevBtn.disabled = state.dialogIndex <= 0;
    el.dialogNextBtn.disabled = state.dialogIndex >= state.filteredWords.length - 1;
  }

  // Speech Synthesis (modular TTSManager with dynamic fallback)
  function initVoices() {
    if (!browserEngine.isSupported()) {
      el.voiceWarning.classList.remove("hidden");
      el.voiceWarning.textContent = "Speech Synthesis API is not supported in this browser.";
      el.voiceSelect.innerHTML = `<option value="">Unavailable</option>`;
    } else {
      browserEngine.initVoices((zhVoices) => {
        state.voices = zhVoices;
        if (zhVoices.length === 0) {
          el.voiceWarning.classList.remove("hidden");
          el.voiceSelect.innerHTML = `<option value="">Default system voice (no zh voice found)</option>`;
          return;
        }
        el.voiceWarning.classList.add("hidden");
        el.voiceSelect.innerHTML = zhVoices
          .map((v) => `<option value="${escapeAttr(v.voiceURI)}">${escapeHtml(v.name)} (${escapeHtml(v.lang)})</option>`)
          .join("");
        state.selectedVoiceURI = browserEngine.selectedVoiceURI;
        el.voiceSelect.value = state.selectedVoiceURI;
      });
    }

    updatePiperUI();

    // If user previously opted into Piper and assets are cached, initialize quietly in background
    if (ttsManager.getPreferredEngineId() === "piper") {
      piperEngine.checkCached().then((cached) => {
        if (cached) {
          piperEngine.prepare((info) => renderPiperProgress(info)).then(
            () => updatePiperUI(),
            () => updatePiperUI()
          );
        }
        updatePiperUI();
      });
    }
  }

  function renderPiperProgress(info) {
    if (!info) return;
    el.piperStatusText.textContent = info.message || "";
    if (typeof info.progress === "number" && info.progress >= 0 && info.progress < 100) {
      el.piperProgressWrap.classList.remove("hidden");
      el.piperProgressBar.style.width = `${Math.round(info.progress)}%`;
    } else {
      el.piperProgressWrap.classList.add("hidden");
    }
  }

  async function updatePiperUI() {
    const preferredIsPiper = ttsManager.getPreferredEngineId() === "piper";
    el.piperToggle.checked = preferredIsPiper;

    const status = await piperEngine.getStatus();
    el.piperToggle.disabled = status.state === "unsupported";

    el.piperStatusBadge.className = "badge";
    if (status.state === "ready" && preferredIsPiper) {
      el.piperStatusBadge.classList.add("badge-new");
      el.piperStatusBadge.textContent = "Ready";
    } else if (status.state === "downloading" || status.state === "loading") {
      el.piperStatusBadge.classList.add("badge-move");
      el.piperStatusBadge.textContent = "Loading…";
    } else if (status.state === "error") {
      el.piperStatusBadge.classList.add("badge-level");
      el.piperStatusBadge.textContent = "Fallback";
    } else if (status.state === "unsupported") {
      el.piperStatusBadge.classList.add("badge-pos");
      el.piperStatusBadge.textContent = "N/A";
    } else {
      el.piperStatusBadge.classList.add("badge-pos");
      el.piperStatusBadge.textContent = preferredIsPiper ? "Pending" : "Off";
    }

    if (preferredIsPiper) {
      el.piperStatusText.textContent = status.message || "Preparing Piper TTS…";
    } else if (status.cached) {
      el.piperStatusText.textContent = "Off — Piper assets still cached locally (ready to purge or re-enable).";
    } else {
      el.piperStatusText.textContent = "Off by default — built-in browser TTS active.";
    }

    if (status.state === "downloading" || status.state === "loading") {
      el.piperProgressWrap.classList.remove("hidden");
      el.piperProgressBar.style.width = `${Math.round(status.progress || 0)}%`;
      el.piperDownloadBtn.classList.add("hidden");
    } else {
      el.piperProgressWrap.classList.add("hidden");
      const showDownload = preferredIsPiper && status.state !== "ready" && status.state !== "unsupported";
      el.piperDownloadBtn.classList.toggle("hidden", !showDownload);
    }

    el.piperPurgeBtn.classList.toggle("hidden", !status.cached && status.state !== "ready");
  }

  async function enablePiperTTS() {
    ttsManager.setPreferredEngineId("piper");
    localStorage.setItem(STORAGE_KEYS.ttsEngine, "piper");
    el.piperToggle.checked = true;
    await updatePiperUI();

    try {
      await piperEngine.prepare((info) => {
        renderPiperProgress(info);
        el.piperStatusBadge.className = "badge badge-move";
        el.piperStatusBadge.textContent = "Loading…";
      });
      showToast("Piper TTS (huayan-medium) is ready offline!");
    } catch (err) {
      showToast("Piper unavailable — falling back to browser TTS.");
    } finally {
      await updatePiperUI();
    }
  }

  async function disablePiperTTS() {
    ttsManager.setPreferredEngineId("browser");
    localStorage.setItem(STORAGE_KEYS.ttsEngine, "browser");
    el.piperToggle.checked = false;
    await updatePiperUI();
    showToast("Switched to built-in browser TTS.");
  }

  async function purgePiperAssets() {
    const ok = window.confirm("Delete downloaded Piper TTS model and WASM assets from this browser?");
    if (!ok) return;
    await piperEngine.purge();
    if (ttsManager.getPreferredEngineId() === "piper") {
      ttsManager.setPreferredEngineId("browser");
      localStorage.setItem(STORAGE_KEYS.ttsEngine, "browser");
    }
    await updatePiperUI();
    showToast("Piper TTS assets purged.");
  }

  function speakText(text, rate, triggerBtn) {
    if (!text) return;
    clearActiveSpeakBtn();

    if (triggerBtn) {
      state.activeSpeakBtn = triggerBtn;
      triggerBtn.classList.add("speaking");
    }
    if (triggerBtn === el.listenSpeakBtn && el.listenWave) {
      el.listenWave.classList.add("playing");
    }

    ttsManager.speak(text, {
      rate: rate || state.speechRate || 0.95,
      lang: "zh-CN",
      voiceURI: state.selectedVoiceURI,
      onEnd: () => clearActiveSpeakBtn(),
      onError: () => {
        clearActiveSpeakBtn();
        showToast("Could not play audio. Check that a Chinese voice is installed.");
      }
    }).catch(() => {
      clearActiveSpeakBtn();
    });
  }

  function clearActiveSpeakBtn() {
    if (state.activeSpeakBtn) {
      state.activeSpeakBtn.classList.remove("speaking");
      state.activeSpeakBtn = null;
    }
    if (el.listenWave) {
      el.listenWave.classList.remove("playing");
    }
  }

  // Service Worker & Offline Cache Management
  async function registerServiceWorker() {
    if (!("serviceWorker" in navigator)) {
      el.cacheStatusText.textContent = "No SW";
      if (el.cacheStatusShort) el.cacheStatusShort.textContent = "—";
      el.swDetailText.textContent = "Service Workers are not supported in this browser.";
      return;
    }

    try {
      const reg = await navigator.serviceWorker.register("./sw.js", { scope: "./" });
      reg.addEventListener("updatefound", () => {
        const newWorker = reg.installing;
        if (newWorker) {
          newWorker.addEventListener("statechange", () => {
            if (newWorker.state === "activated") {
              updateCacheStatusUI();
            }
          });
        }
      });
      await navigator.serviceWorker.ready;
      await updateCacheStatusUI();
    } catch (err) {
      el.cacheStatusText.textContent = "Online only";
      if (el.cacheStatusShort) el.cacheStatusShort.textContent = "Web";
      el.swDetailText.textContent = "Service worker registration failed. Serve over localhost or HTTPS for offline caching.";
    }
  }

  async function updateCacheStatusUI() {
    const online = navigator.onLine;
    let cachedFiles = [];

    if ("caches" in window) {
      try {
        const dataCache = await caches.open(DATA_CACHE_NAME);
        for (const file of LEVEL_FILES) {
          if (await dataCache.match(file)) {
            cachedFiles.push(file);
          }
        }
      } catch {
        cachedFiles = [];
      }
    }

    const total = LEVEL_FILES.length;
    const count = cachedFiles.length;
    const allCached = count === total;

    el.cacheStatusBtn.classList.toggle("ready", allCached);
    el.cacheStatusBtn.classList.toggle("offline", !online && !allCached);

    if (allCached) {
      el.cacheStatusText.textContent = online ? `Offline Ready (${count}/${total})` : `Offline Mode`;
      if (el.cacheStatusShort) el.cacheStatusShort.textContent = `${count}/${total}`;
      el.swDetailText.textContent = `All ${total} HSK 3.0 JSON datasets (${state.allWords.length.toLocaleString()} words) are statically cached locally in "${DATA_CACHE_NAME}".`;
    } else if (count > 0) {
      el.cacheStatusText.textContent = `Cached ${count}/${total}`;
      if (el.cacheStatusShort) el.cacheStatusShort.textContent = `${count}/${total}`;
      el.swDetailText.textContent = `${count} of ${total} HSK JSON files are cached locally so far.`;
    } else {
      el.cacheStatusText.textContent = online ? "Caching…" : "Offline";
      if (el.cacheStatusShort) el.cacheStatusShort.textContent = online ? "…" : "Off";
      el.swDetailText.textContent = "Pre-caching HSK 3.0 JSON files in the background…";
    }

    const cachedSet = new Set(cachedFiles);
    el.cacheGrid.innerHTML = LEVELS.map((lvl, i) => {
      const ok = cachedSet.has(LEVEL_FILES[i]);
      return `<div class="cache-item ${ok ? "ok" : ""}"><span>${levelLabel(lvl)}</span><span>${ok ? "Cached" : "Pending"}</span></div>`;
    }).join("");
  }

  async function refreshOfflineCache() {
    el.refreshCacheBtn.disabled = true;
    el.refreshCacheBtn.textContent = "Refreshing…";
    try {
      const dataCache = await caches.open(DATA_CACHE_NAME);
      let okCount = 0;
      for (const file of LEVEL_FILES) {
        const res = await fetch(file, { cache: "no-store" });
        if (res.ok) {
          await dataCache.put(file, res.clone());
          okCount++;
        }
      }
      await updateCacheStatusUI();
      showToast(`Refreshed ${okCount}/${LEVEL_FILES.length} HSK datasets in local cache.`);
    } catch {
      showToast("Refresh failed (you may be offline). Existing cache preserved.");
    } finally {
      el.refreshCacheBtn.disabled = false;
      el.refreshCacheBtn.textContent = "Refresh Cached JSONs";
    }
  }

  function updateActiveLevelTab() {
    el.levelTabs.querySelectorAll(".level-tab").forEach((tab) => {
      const isActive = tab.dataset.level === state.activeLevel;
      tab.classList.toggle("active", isActive);
      tab.setAttribute("aria-selected", String(isActive));
    });
  }

  function resetAllFilters() {
    state.query = "";
    state.activeLevel = "all";
    state.pos = "";
    state.topic = "";
    state.register = "";
    state.change = "";
    state.sort = "no";
    state.bookmarksOnly = false;

    el.searchInput.value = "";
    el.clearSearchBtn.classList.add("hidden");
    el.posFilter.value = "";
    el.topicFilter.value = "";
    el.registerFilter.value = "";
    el.changeFilter.value = "";
    el.sortFilter.value = "no";
    el.bookmarksOnlyBtn.setAttribute("aria-pressed", "false");
    updateActiveLevelTab();
    applyFilters();
  }

  // ============================================
  // Listening Practice & Spaced Repetition (SRS)
  // ============================================
  function todayKey(offsetDays = 0) {
    const d = new Date(Date.now() + offsetDays * DAY_MS);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function saveSrs() {
    try {
      localStorage.setItem(STORAGE_KEYS.srs, JSON.stringify(state.srs));
      localStorage.setItem(STORAGE_KEYS.srsStats, JSON.stringify(state.srsStats));
    } catch {
      // ignore quota errors
    }
  }

  function getListeningPool() {
    return state.allWords
      .filter((w) => w.example_zh && w.example_zh.trim().length > 0)
      .sort((a, b) => a._levelOrder - b._levelOrder || a.no - b.no);
  }

  function computeLevelProgression(pool) {
    const map = {};
    for (const lvl of LEVELS) {
      map[lvl] = { level: lvl, order: lvl === "7-9" ? 7 : Number(lvl), total: 0, seen: 0, easy: 0, miss: 0 };
    }
    for (const w of pool) {
      const bucket = map[String(w.level)];
      if (!bucket) continue;
      bucket.total++;
      const entry = state.srs[w.id];
      if (entry) {
        bucket.seen++;
        if (entry.lastResult === "easy") bucket.easy++;
        else if (entry.lastResult === "miss") bucket.miss++;
      }
    }

    // Unlock the next level once >= 70% of current level is recalled easily (or all seen)
    let unlockedOrder = 1;
    for (const lvl of LEVELS) {
      const b = map[lvl];
      const mastery = b.total > 0 ? b.easy / b.total : 1;
      if (b.order === unlockedOrder && b.total > 0 && (mastery >= LEVEL_UNLOCK_RATIO || b.seen === b.total)) {
        if (unlockedOrder < 7) unlockedOrder++;
      }
    }
    return { map, unlockedOrder };
  }

  function getNextEasyIntervalDays(entry) {
    const reps = entry ? entry.reps || 0 : 0;
    const prev = entry ? entry.interval || 0 : 0;
    const ease = entry ? entry.ease || 2.3 : 2.3;
    if (reps === 0) return 1;
    if (reps === 1) return 3;
    return Math.min(180, Math.max(prev + 1, Math.round(prev * ease)));
  }

  function formatIntervalLabel(days) {
    if (days === 1) return "In 1 day";
    if (days < 30) return `In ${days} days`;
    const months = Math.round(days / 30);
    return months === 1 ? "In ~1 mo" : `In ~${months} mos`;
  }

  function pickNextListeningCard() {
    const pool = getListeningPool();
    if (pool.length === 0) return { card: null, dueCount: 0, unlockedOrder: 1, progMap: {} };

    const now = Date.now();
    const { map: progMap, unlockedOrder } = computeLevelProgression(pool);
    const excludeId = state.listenLastCardId;

    // 1. Due review cards (prioritize missed cards, then oldest due)
    const dueCards = [];
    for (const w of pool) {
      const entry = state.srs[w.id];
      if (entry && entry.due <= now) {
        dueCards.push({ word: w, entry });
      }
    }
    dueCards.sort((a, b) => {
      const aMiss = a.entry.lastResult === "miss" ? 0 : 1;
      const bMiss = b.entry.lastResult === "miss" ? 0 : 1;
      if (aMiss !== bMiss) return aMiss - bMiss;
      return a.entry.due - b.entry.due;
    });

    const dueFiltered = dueCards.filter((item) => item.word.id !== excludeId);
    if (dueFiltered.length > 0) {
      return { card: dueFiltered[0].word, dueCount: dueCards.length, unlockedOrder, progMap };
    }

    // 2. Unseen card from the lowest HSK level up to the unlocked level
    const unseenUnlocked = pool.find((w) => w._levelOrder <= unlockedOrder && !state.srs[w.id] && w.id !== excludeId);
    if (unseenUnlocked) {
      return { card: unseenUnlocked, dueCount: dueCards.length, unlockedOrder, progMap };
    }

    // 3. Any unseen card from higher levels
    const unseenAny = pool.find((w) => !state.srs[w.id] && w.id !== excludeId);
    if (unseenAny) {
      return { card: unseenAny, dueCount: dueCards.length, unlockedOrder, progMap };
    }

    // 4. Fallback: soonest due card (excluding last card when possible)
    const byDue = pool
      .filter((w) => w.id !== excludeId)
      .sort((a, b) => (state.srs[a.id]?.due || 0) - (state.srs[b.id]?.due || 0));
    return { card: byDue[0] || pool[0], dueCount: dueCards.length, unlockedOrder, progMap };
  }

  function openListeningModal() {
    if (state.allWords.length === 0) {
      showToast("Vocabulary is still loading. Try again in a moment.");
      return;
    }
    state.listenShowingStats = false;
    el.listenPracticeView.classList.remove("hidden");
    el.listenStatsView.classList.add("hidden");
    el.listenStatsToggleBtn.setAttribute("aria-pressed", "false");
    el.listenStatsToggleLabel.textContent = "Stats";

    if (!el.listenDialog.open) {
      el.listenDialog.showModal();
    }
    loadNextListeningCard(true);
  }

  function loadNextListeningCard(autoPlay = true) {
    const { card, dueCount, unlockedOrder, progMap } = pickNextListeningCard();
    if (!card) {
      showToast("No example phrases available.");
      return;
    }

    state.listenCard = card;
    state.listenShowPinyin = false;
    state.listenShowEnglish = false;

    const lvlKey = String(card.level);
    const lvlInfo = progMap[lvlKey] || { easy: 0, total: 0 };
    const entry = state.srs[card.id];
    const nextDays = getNextEasyIntervalDays(entry);

    el.listenLevelPill.textContent = levelLabel(card.level);
    el.listenQueueInfo.textContent = entry
      ? `Due: ${dueCount} · Review`
      : `Due: ${dueCount} · New (${levelLabel(unlockedOrder === 7 ? "7-9" : String(unlockedOrder))})`;
    el.listenLevelProgress.textContent = `${levelLabel(card.level)}: ${lvlInfo.easy}/${lvlInfo.total}`;

    el.listenPinyinText.textContent = card.example_pinyin || "(No pinyin available)";
    el.listenEnglishText.textContent = card.example_en || "(No translation available)";
    el.listenPinyinBox.classList.add("hidden");
    el.listenEnglishBox.classList.add("hidden");
    el.listenRevealPinyinBtn.setAttribute("aria-pressed", "false");
    el.listenRevealPinyinBtn.querySelector("span").textContent = "Show Pinyin";
    el.listenRevealEnglishBtn.setAttribute("aria-pressed", "false");
    el.listenRevealEnglishBtn.querySelector("span").textContent = "Show English";
    el.listenPrompt.textContent = "Listen carefully · tap card to show all";
    el.listenEasyInterval.textContent = formatIntervalLabel(nextDays);

    if (autoPlay) {
      // Short delay so modal open / card swap settles smoothly on iOS Safari
      setTimeout(() => {
        if (el.listenDialog.open && !state.listenShowingStats && state.listenCard && state.listenCard.id === card.id) {
          speakText(card.example_zh, state.speechRate, el.listenSpeakBtn);
        }
      }, 120);
    }
  }

  function recordListeningResult(result) {
    const card = state.listenCard;
    if (!card) return;

    const now = Date.now();
    const prev = state.srs[card.id] || { reps: 0, interval: 0, ease: 2.3, due: 0, lastResult: null };

    if (result === "easy") {
      const interval = getNextEasyIntervalDays(prev);
      state.srs[card.id] = {
        reps: (prev.reps || 0) + 1,
        interval,
        ease: Math.min(2.8, Number(((prev.ease || 2.3) + 0.08).toFixed(2))),
        due: now + interval * DAY_MS,
        lastResult: "easy"
      };
      const key = todayKey(0);
      state.srsStats.easyByDay[key] = (state.srsStats.easyByDay[key] || 0) + 1;
    } else {
      state.srs[card.id] = {
        reps: 0,
        interval: 0,
        ease: Math.max(1.3, Number(((prev.ease || 2.3) - 0.15).toFixed(2))),
        due: now + 2 * 60 * 1000,
        lastResult: "miss"
      };
    }

    state.srsStats.totalReviews = (state.srsStats.totalReviews || 0) + 1;
    state.listenLastCardId = card.id;
    saveSrs();
    loadNextListeningCard(true);
  }

  function toggleListeningStatsView() {
    state.listenShowingStats = !state.listenShowingStats;
    el.listenPracticeView.classList.toggle("hidden", state.listenShowingStats);
    el.listenStatsView.classList.toggle("hidden", !state.listenShowingStats);
    el.listenStatsToggleBtn.setAttribute("aria-pressed", String(state.listenShowingStats));
    el.listenStatsToggleLabel.textContent = state.listenShowingStats ? "Practice" : "Stats";

    if (state.listenShowingStats) {
      ttsManager.stop();
      clearActiveSpeakBtn();
      renderListeningStats();
    }
  }

  function renderListeningStats() {
    const pool = getListeningPool();
    const { map: progMap, unlockedOrder } = computeLevelProgression(pool);

    const seenEntries = Object.values(state.srs);
    const seenCount = seenEntries.length;
    const easyCount = seenEntries.filter((e) => e.lastResult === "easy").length;
    const missCount = seenEntries.filter((e) => e.lastResult === "miss").length;

    const easyPct = seenCount > 0 ? Math.round((easyCount / seenCount) * 100) : 0;
    const missPct = seenCount > 0 ? Math.round((missCount / seenCount) * 100) : 0;

    el.statTotalReviews.textContent = (state.srsStats.totalReviews || 0).toLocaleString();
    el.statSeenCards.textContent = seenCount.toLocaleString();
    el.statEasyPct.textContent = `${easyPct}%`;
    el.statMissPct.textContent = `${missPct}%`;
    el.statRatioCaption.textContent = `${easyCount.toLocaleString()} easy · ${missCount.toLocaleString()} don’t know`;
    el.ratioEasyBar.style.width = `${easyPct}%`;
    el.ratioMissBar.style.width = `${missPct}%`;

    // Render last 14 days easy recall SVG bar chart
    const days = [];
    let fourteenTotal = 0;
    for (let i = -13; i <= 0; i++) {
      const key = todayKey(i);
      const count = state.srsStats.easyByDay[key] || 0;
      fourteenTotal += count;
      const parts = key.split("-");
      days.push({ key, label: `${Number(parts[1])}/${Number(parts[2])}`, count });
    }
    el.statChartTotal.textContent = `${fourteenTotal} in 14d`;

    const maxCount = Math.max(1, ...days.map((d) => d.count));
    const svgW = 420;
    const svgH = 128;
    const padTop = 18;
    const padBottom = 22;
    const chartH = svgH - padTop - padBottom;
    const slotW = svgW / days.length;
    const barW = Math.max(10, slotW - 8);

    const barsSvg = days.map((d, idx) => {
      const x = idx * slotW + (slotW - barW) / 2;
      const h = d.count > 0 ? Math.max(4, Math.round((d.count / maxCount) * chartH)) : 2;
      const y = padTop + chartH - h;
      const fill = d.count > 0 ? "var(--jade)" : "var(--border)";
      const showLabel = idx === 0 || idx === 6 || idx === 13;
      const valText = d.count > 0
        ? `<text x="${(x + barW / 2).toFixed(1)}" y="${(y - 4).toFixed(1)}" text-anchor="middle" font-size="9" font-weight="700" fill="var(--ink-muted)">${d.count}</text>`
        : "";
      const dateText = showLabel
        ? `<text x="${(x + barW / 2).toFixed(1)}" y="${svgH - 5}" text-anchor="middle" font-size="9.5" fill="var(--ink-subtle)">${d.label}</text>`
        : "";
      return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${h}" rx="3" fill="${fill}"><title>${d.key}: ${d.count} easy</title></rect>${valText}${dateText}`;
    }).join("");

    el.statChartContainer.innerHTML =
      `<svg class="stats-chart-svg" viewBox="0 0 ${svgW} ${svgH}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Easy recall count per day over the last 14 days">
        <line x1="0" y1="${padTop + chartH}" x2="${svgW}" y2="${padTop + chartH}" stroke="var(--border)" stroke-width="1"/>
        ${barsSvg}
      </svg>`;

    // Level progression bars
    el.statLevelsList.innerHTML = LEVELS.map((lvl) => {
      const b = progMap[lvl];
      const pct = b.total > 0 ? Math.round((b.easy / b.total) * 100) : 0;
      const unlocked = b.order <= unlockedOrder;
      return `
        <div class="stat-level-row">
          <span class="stat-level-name ${unlocked ? "" : "locked"}">${levelLabel(lvl)}</span>
          <div class="stat-level-track"><div class="stat-level-fill" style="width:${pct}%"></div></div>
          <span class="stat-level-count">${b.easy}/${b.total}</span>
        </div>`;
    }).join("");
  }

  function showAllListeningReveals() {
    if (!state.listenCard) return;
    if (!state.listenShowPinyin) {
      state.listenShowPinyin = true;
      el.listenPinyinBox.classList.remove("hidden");
      el.listenRevealPinyinBtn.setAttribute("aria-pressed", "true");
      el.listenRevealPinyinBtn.querySelector("span").textContent = "Hide Pinyin";
    }
    if (!state.listenShowEnglish) {
      state.listenShowEnglish = true;
      el.listenEnglishBox.classList.remove("hidden");
      el.listenRevealEnglishBtn.setAttribute("aria-pressed", "true");
      el.listenRevealEnglishBtn.querySelector("span").textContent = "Hide English";
    }
  }

  function exportListeningData() {
    const payload = {
      format: "hsk3-listening-backup",
      version: 1,
      exportedAt: new Date().toISOString(),
      srs: state.srs,
      srsStats: state.srsStats
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `hsk3_listening_backup_${todayKey(0)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast("Exported listening practice backup.");
  }

  async function importListeningData(file) {
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!parsed || typeof parsed !== "object" || !parsed.srs || typeof parsed.srs !== "object") {
        throw new Error("Invalid backup format");
      }

      const incomingCount = Object.keys(parsed.srs).length;
      const existingCount = Object.keys(state.srs).length;
      if (existingCount > 0) {
        const ok = window.confirm(
          `Import ${incomingCount} card(s) from backup? This will replace your current progress (${existingCount} card(s)).`
        );
        if (!ok) return;
      }

      state.srs = parsed.srs;
      const rawStats = parsed.srsStats && typeof parsed.srsStats === "object" ? parsed.srsStats : {};
      state.srsStats = {
        totalReviews: Number(rawStats.totalReviews) || 0,
        easyByDay: rawStats.easyByDay && typeof rawStats.easyByDay === "object" ? rawStats.easyByDay : {}
      };
      state.listenLastCardId = null;
      saveSrs();
      renderListeningStats();
      showToast(`Imported ${incomingCount} card(s) successfully.`);
    } catch {
      showToast("Could not import file. Please select a valid listening backup JSON.");
    } finally {
      el.listenImportInput.value = "";
    }
  }

  function resetListeningProgress() {
    if (!window.confirm("Reset all listening practice SRS progress and review stats?")) return;
    state.srs = {};
    state.srsStats = { totalReviews: 0, easyByDay: {} };
    state.listenLastCardId = null;
    saveSrs();
    renderListeningStats();
    showToast("Listening progress reset.");
  }

  function bindEvents() {
    let searchTimer = null;
    el.searchInput.addEventListener("input", () => {
      const val = el.searchInput.value;
      el.clearSearchBtn.classList.toggle("hidden", val.length === 0);
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        state.query = val;
        applyFilters();
      }, 90);
    });

    el.searchForm.addEventListener("submit", (e) => {
      e.preventDefault();
      clearTimeout(searchTimer);
      state.query = el.searchInput.value;
      applyFilters();
      el.searchInput.blur();
    });

    el.searchInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        clearTimeout(searchTimer);
        state.query = el.searchInput.value;
        applyFilters();
        el.searchInput.blur();
      }
    });

    el.clearSearchBtn.addEventListener("click", () => {
      el.searchInput.value = "";
      el.clearSearchBtn.classList.add("hidden");
      state.query = "";
      applyFilters();
      el.searchInput.focus();
    });

    el.toggleFiltersBtn.addEventListener("click", () => {
      const hidden = el.advancedFilters.classList.toggle("hidden");
      el.toggleFiltersBtn.setAttribute("aria-expanded", String(!hidden));
    });

    el.levelTabs.addEventListener("click", (e) => {
      const tab = e.target.closest(".level-tab");
      if (!tab) return;
      state.activeLevel = tab.dataset.level;
      updateActiveLevelTab();
      applyFilters();
    });

    el.posFilter.addEventListener("change", () => { state.pos = el.posFilter.value; applyFilters(); });
    el.topicFilter.addEventListener("change", () => { state.topic = el.topicFilter.value; applyFilters(); });
    el.registerFilter.addEventListener("change", () => { state.register = el.registerFilter.value; applyFilters(); });
    el.changeFilter.addEventListener("change", () => { state.change = el.changeFilter.value; applyFilters(); });
    el.sortFilter.addEventListener("change", () => { state.sort = el.sortFilter.value; applyFilters(); });

    el.scriptFilter.addEventListener("change", () => {
      state.script = el.scriptFilter.value;
      localStorage.setItem(STORAGE_KEYS.script, state.script);
      renderResults();
    });

    el.bookmarksOnlyBtn.addEventListener("click", () => {
      state.bookmarksOnly = !state.bookmarksOnly;
      el.bookmarksOnlyBtn.setAttribute("aria-pressed", String(state.bookmarksOnly));
      applyFilters();
    });

    el.togglePinyinBtn.addEventListener("click", () => {
      state.hidePinyin = !state.hidePinyin;
      el.togglePinyinBtn.setAttribute("aria-pressed", String(state.hidePinyin));
      el.vocabGrid.classList.toggle("hide-pinyin", state.hidePinyin);
    });

    el.toggleEnglishBtn.addEventListener("click", () => {
      state.hideEnglish = !state.hideEnglish;
      el.toggleEnglishBtn.setAttribute("aria-pressed", String(state.hideEnglish));
      el.vocabGrid.classList.toggle("hide-english", state.hideEnglish);
    });

    el.resetFiltersBtn.addEventListener("click", resetAllFilters);
    el.emptyResetBtn.addEventListener("click", resetAllFilters);
    el.loadMoreBtn.addEventListener("click", appendMoreResults);

    // Theme
    el.themeToggleBtn.addEventListener("click", () => {
      const current = document.documentElement.getAttribute("data-theme");
      const next = current === "dark" ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", next);
      localStorage.setItem(STORAGE_KEYS.theme, next);
    });

    // Settings dialog
    const openSettings = () => {
      updateCacheStatusUI();
      updatePiperUI();
      el.settingsDialog.showModal();
    };
    el.settingsBtn.addEventListener("click", openSettings);
    el.cacheStatusBtn.addEventListener("click", openSettings);
    el.settingsCloseBtn.addEventListener("click", () => el.settingsDialog.close());
    el.settingsDialog.addEventListener("click", (e) => {
      if (e.target === el.settingsDialog) el.settingsDialog.close();
    });

    el.refreshCacheBtn.addEventListener("click", refreshOfflineCache);

    el.piperToggle.addEventListener("change", () => {
      if (el.piperToggle.checked) {
        enablePiperTTS();
      } else {
        disablePiperTTS();
      }
    });

    el.piperDownloadBtn.addEventListener("click", enablePiperTTS);
    el.piperPurgeBtn.addEventListener("click", purgePiperAssets);

    el.voiceSelect.addEventListener("change", () => {
      state.selectedVoiceURI = el.voiceSelect.value;
      browserEngine.setVoiceURI(state.selectedVoiceURI);
      localStorage.setItem(STORAGE_KEYS.voice, state.selectedVoiceURI);
    });

    el.rateSlider.addEventListener("input", () => {
      state.speechRate = parseFloat(el.rateSlider.value);
      el.rateValue.textContent = `${state.speechRate.toFixed(2).replace(/\.00$/, "")}×`;
      localStorage.setItem(STORAGE_KEYS.rate, String(state.speechRate));
    });

    el.testVoiceBtn.addEventListener("click", () => {
      speakText("你好，欢迎学习汉语！", state.speechRate, el.testVoiceBtn);
    });

    // Word dialog
    el.dialogCloseBtn.addEventListener("click", () => el.wordDialog.close());
    el.wordDialog.addEventListener("click", (e) => {
      if (e.target === el.wordDialog) el.wordDialog.close();
    });

    el.dialogBookmarkBtn.addEventListener("click", () => {
      const w = state.filteredWords[state.dialogIndex];
      if (!w) return;
      toggleBookmark(w.id, el.dialogBookmarkBtn);
      // Update matching visible card if present
      renderResults();
    });

    el.dialogSpeakWordBtn.addEventListener("click", () => {
      const w = state.filteredWords[state.dialogIndex];
      if (w) speakText(w.hanzi, state.speechRate, el.dialogSpeakWordBtn);
    });

    el.dialogSpeakSlowBtn.addEventListener("click", () => {
      const w = state.filteredWords[state.dialogIndex];
      if (w) speakText(w.hanzi, 0.65, el.dialogSpeakSlowBtn);
    });

    el.dialogSpeakExampleBtn.addEventListener("click", () => {
      const w = state.filteredWords[state.dialogIndex];
      if (w && w.example_zh) speakText(w.example_zh, state.speechRate, el.dialogSpeakExampleBtn);
    });

    el.dialogSpeakExampleSlowBtn.addEventListener("click", () => {
      const w = state.filteredWords[state.dialogIndex];
      if (w && w.example_zh) speakText(w.example_zh, 0.65, el.dialogSpeakExampleSlowBtn);
    });

    el.dialogClozeBtn.addEventListener("click", () => {
      state.dialogCloze = !state.dialogCloze;
      renderWordDialog();
    });

    el.dialogCopyHanziBtn.addEventListener("click", async () => {
      const w = state.filteredWords[state.dialogIndex];
      if (!w) return;
      const text = state.script === "traditional" ? (w.traditional || w.hanzi) : w.hanzi;
      try {
        await navigator.clipboard.writeText(text);
        showToast(`Copied hanzi: ${text}`);
      } catch {
        showToast("Clipboard permission unavailable.");
      }
    });

    el.dialogCopyPinyinBtn.addEventListener("click", async () => {
      const w = state.filteredWords[state.dialogIndex];
      if (!w) return;
      try {
        await navigator.clipboard.writeText(w.pinyin || "");
        showToast(`Copied pinyin: ${w.pinyin || ""}`);
      } catch {
        showToast("Clipboard permission unavailable.");
      }
    });

    el.dialogPrevBtn.addEventListener("click", () => {
      if (state.dialogIndex > 0) openWordDialog(state.dialogIndex - 1);
    });

    el.dialogNextBtn.addEventListener("click", () => {
      if (state.dialogIndex < state.filteredWords.length - 1) openWordDialog(state.dialogIndex + 1);
    });

    // Keyboard shortcuts
    document.addEventListener("keydown", (e) => {
      if (el.wordDialog.open) {
        if (e.key === "ArrowLeft" && state.dialogIndex > 0) openWordDialog(state.dialogIndex - 1);
        if (e.key === "ArrowRight" && state.dialogIndex < state.filteredWords.length - 1) openWordDialog(state.dialogIndex + 1);
        return;
      }
      if (el.settingsDialog.open || el.listenDialog.open) return;

      if (e.key === "/" && document.activeElement !== el.searchInput && document.activeElement.tagName !== "SELECT") {
        e.preventDefault();
        el.searchInput.focus();
      }
    });

    // Listening practice modal events
    el.listenModeBtn.addEventListener("click", openListeningModal);
    el.listenCloseBtn.addEventListener("click", () => {
      ttsManager.stop();
      clearActiveSpeakBtn();
      el.listenDialog.close();
    });
    el.listenDialog.addEventListener("click", (e) => {
      if (e.target === el.listenDialog) {
        ttsManager.stop();
        clearActiveSpeakBtn();
        el.listenDialog.close();
      }
    });
    el.listenCard.addEventListener("click", (e) => {
      if (e.target.closest("button")) return;
      showAllListeningReveals();
    });
    el.listenStatsToggleBtn.addEventListener("click", toggleListeningStatsView);
    el.listenSpeakBtn.addEventListener("click", () => {
      if (state.listenCard && state.listenCard.example_zh) {
        speakText(state.listenCard.example_zh, state.speechRate, el.listenSpeakBtn);
      }
    });
    el.listenRevealPinyinBtn.addEventListener("click", () => {
      state.listenShowPinyin = !state.listenShowPinyin;
      el.listenPinyinBox.classList.toggle("hidden", !state.listenShowPinyin);
      el.listenRevealPinyinBtn.setAttribute("aria-pressed", String(state.listenShowPinyin));
      el.listenRevealPinyinBtn.querySelector("span").textContent = state.listenShowPinyin ? "Hide Pinyin" : "Show Pinyin";
    });
    el.listenRevealEnglishBtn.addEventListener("click", () => {
      state.listenShowEnglish = !state.listenShowEnglish;
      el.listenEnglishBox.classList.toggle("hidden", !state.listenShowEnglish);
      el.listenRevealEnglishBtn.setAttribute("aria-pressed", String(state.listenShowEnglish));
      el.listenRevealEnglishBtn.querySelector("span").textContent = state.listenShowEnglish ? "Hide English" : "Show English";
    });
    el.listenDontKnowBtn.addEventListener("click", () => recordListeningResult("miss"));
    el.listenEasyBtn.addEventListener("click", () => recordListeningResult("easy"));
    el.listenExportBtn.addEventListener("click", exportListeningData);
    el.listenImportBtn.addEventListener("click", () => el.listenImportInput.click());
    el.listenImportInput.addEventListener("change", () => {
      const file = el.listenImportInput.files && el.listenImportInput.files[0];
      if (file) importListeningData(file);
    });
    el.listenResetStatsBtn.addEventListener("click", resetListeningProgress);

    // Install prompt & connectivity listeners
    window.addEventListener("beforeinstallprompt", (e) => {
      e.preventDefault();
      state.deferredInstallPrompt = e;
      el.installBtn.classList.remove("hidden");
    });

    el.installBtn.addEventListener("click", async () => {
      if (!state.deferredInstallPrompt) return;
      state.deferredInstallPrompt.prompt();
      await state.deferredInstallPrompt.userChoice;
      state.deferredInstallPrompt = null;
      el.installBtn.classList.add("hidden");
    });

    window.addEventListener("online", updateCacheStatusUI);
    window.addEventListener("offline", updateCacheStatusUI);
  }

  function showToast(message) {
    el.toast.textContent = message;
    el.toast.classList.remove("hidden");
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => {
      el.toast.classList.add("hidden");
    }, 2800);
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function escapeAttr(str) {
    return escapeHtml(str);
  }

  function capitalize(str) {
    return str ? str.charAt(0).toUpperCase() + str.slice(1) : "";
  }

  function init() {
    cacheElements();
    loadPreferences();
    initVoices();
    bindEvents();
    registerServiceWorker();
    loadAllData();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
