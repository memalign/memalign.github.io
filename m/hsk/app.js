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
    script: "hsk3_script_v1"
  };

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
    toastTimer: null
  };

  const el = {};

  const SVG_SPEAK = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/></svg>`;
  const SVG_STAR = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`;

  function cacheElements() {
    const ids = [
      "cacheStatusBtn", "cacheStatusText", "installBtn", "themeToggleBtn", "settingsBtn",
      "searchInput", "clearSearchBtn", "toggleFiltersBtn", "advancedFilters",
      "levelTabs", "posFilter", "topicFilter", "registerFilter", "changeFilter",
      "scriptFilter", "sortFilter", "resultsSummary", "bookmarksOnlyBtn", "bookmarkCount",
      "togglePinyinBtn", "toggleEnglishBtn", "resetFiltersBtn", "loadingBanner",
      "loadingText", "vocabGrid", "emptyState", "emptyResetBtn", "loadMoreWrap",
      "loadMoreBtn", "wordDialog", "dialogMeta", "dialogBookmarkBtn", "dialogCloseBtn",
      "dialogHanzi", "dialogTraditional", "dialogPinyin", "dialogPinyinNum",
      "dialogSpeakWordBtn", "dialogSpeakSlowBtn", "dialogCopyBtn", "dialogEn",
      "dialogPosRow", "dialogExampleSection", "dialogClozeBtn", "dialogSpeakExampleBtn",
      "dialogSpeakExampleSlowBtn", "dialogExampleZh", "dialogExamplePinyin", "dialogExampleEn",
      "dialogToneList", "dialogChars", "dialogTagsSection", "dialogTags",
      "dialogPrevBtn", "dialogNextBtn", "dialogIndex",
      "settingsDialog", "settingsCloseBtn", "swDetailText", "cacheGrid",
      "refreshCacheBtn", "voiceWarning", "voiceSelect", "rateSlider", "rateValue",
      "testVoiceBtn", "toast"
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

  // Speech Synthesis
  function initVoices() {
    if (!("speechSynthesis" in window)) {
      el.voiceWarning.classList.remove("hidden");
      el.voiceWarning.textContent = "Speech Synthesis API is not supported in this browser.";
      el.voiceSelect.innerHTML = `<option value="">Unavailable</option>`;
      return;
    }

    const load = () => {
      const all = window.speechSynthesis.getVoices();
      const zhVoices = all.filter((v) => v.lang && v.lang.toLowerCase().startsWith("zh"));
      state.voices = zhVoices;

      if (zhVoices.length === 0) {
        el.voiceWarning.classList.remove("hidden");
        el.voiceSelect.innerHTML = `<option value="">Default system voice (no zh voice found)</option>`;
        return;
      }

      el.voiceWarning.classList.add("hidden");
      zhVoices.sort((a, b) => {
        const score = (v) => (v.lang.toLowerCase() === "zh-cn" ? 0 : v.lang.toLowerCase().startsWith("zh-tw") ? 1 : 2);
        return score(a) - score(b) || a.name.localeCompare(b.name);
      });

      el.voiceSelect.innerHTML = zhVoices
        .map((v) => `<option value="${escapeAttr(v.voiceURI)}">${escapeHtml(v.name)} (${escapeHtml(v.lang)})</option>`)
        .join("");

      const existing = zhVoices.find((v) => v.voiceURI === state.selectedVoiceURI);
      if (existing) {
        el.voiceSelect.value = existing.voiceURI;
      } else {
        state.selectedVoiceURI = zhVoices[0].voiceURI;
        el.voiceSelect.value = zhVoices[0].voiceURI;
      }
    };

    load();
    window.speechSynthesis.onvoiceschanged = load;
  }

  function speakText(text, rate, triggerBtn) {
    if (!text) return;
    if (!("speechSynthesis" in window)) {
      showToast("Speech playback is not supported in this browser.");
      return;
    }

    window.speechSynthesis.cancel();
    clearActiveSpeakBtn();

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "zh-CN";
    utterance.rate = rate || state.speechRate || 0.95;

    const chosen = state.voices.find((v) => v.voiceURI === state.selectedVoiceURI) || state.voices[0];
    if (chosen) {
      utterance.voice = chosen;
      utterance.lang = chosen.lang;
    }

    if (triggerBtn) {
      state.activeSpeakBtn = triggerBtn;
      triggerBtn.classList.add("speaking");
    }

    utterance.onend = () => clearActiveSpeakBtn();
    utterance.onerror = (ev) => {
      clearActiveSpeakBtn();
      if (ev.error !== "interrupted" && ev.error !== "canceled") {
        showToast("Could not play audio. Check that a Chinese voice is installed.");
      }
    };

    window.speechSynthesis.speak(utterance);
  }

  function clearActiveSpeakBtn() {
    if (state.activeSpeakBtn) {
      state.activeSpeakBtn.classList.remove("speaking");
      state.activeSpeakBtn = null;
    }
  }

  // Service Worker & Offline Cache Management
  async function registerServiceWorker() {
    if (!("serviceWorker" in navigator)) {
      el.cacheStatusText.textContent = "No SW";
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
      el.swDetailText.textContent = `All ${total} HSK 3.0 JSON datasets (${state.allWords.length.toLocaleString()} words) are statically cached locally in "${DATA_CACHE_NAME}".`;
    } else if (count > 0) {
      el.cacheStatusText.textContent = `Cached ${count}/${total}`;
      el.swDetailText.textContent = `${count} of ${total} HSK JSON files are cached locally so far.`;
    } else {
      el.cacheStatusText.textContent = online ? "Caching…" : "Offline";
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
      el.settingsDialog.showModal();
    };
    el.settingsBtn.addEventListener("click", openSettings);
    el.cacheStatusBtn.addEventListener("click", openSettings);
    el.settingsCloseBtn.addEventListener("click", () => el.settingsDialog.close());
    el.settingsDialog.addEventListener("click", (e) => {
      if (e.target === el.settingsDialog) el.settingsDialog.close();
    });

    el.refreshCacheBtn.addEventListener("click", refreshOfflineCache);

    el.voiceSelect.addEventListener("change", () => {
      state.selectedVoiceURI = el.voiceSelect.value;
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

    el.dialogCopyBtn.addEventListener("click", async () => {
      const w = state.filteredWords[state.dialogIndex];
      if (!w) return;
      const text = `${w.hanzi} (${w.pinyin}) — ${w.en}${w.example_zh ? `\n${w.example_zh} — ${w.example_en}` : ""}`;
      try {
        await navigator.clipboard.writeText(text);
        showToast("Copied word & example to clipboard.");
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
      if (el.settingsDialog.open) return;

      if (e.key === "/" && document.activeElement !== el.searchInput && document.activeElement.tagName !== "SELECT") {
        e.preventDefault();
        el.searchInput.focus();
      }
    });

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
