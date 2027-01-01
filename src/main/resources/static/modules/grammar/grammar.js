(() => {
    const PAGE_SIZE = 10;

    const LEVEL_META = {
        N2: {
            badgeId: "#grammar-n2-count-badge",
            summaryLabel: "thông dụng",
            placeholder: "Tìm theo tiếng Nhật hoặc Romaji (VD: にもかかわらず, nimokakawarazu, zaru, bakari)...",
            urls: ["/modules/grammar/grammar-n2.json", "/data/grammar-n2.json"],
            chips: ["nimokakawarazu", "にもかかわらず", "zaruoenai", "wakeniwaikanai", "kagiri", "monoda"]
        },
        N1: {
            badgeId: "#grammar-n1-count-badge",
            summaryLabel: "cao cấp",
            placeholder: "Tìm theo tiếng Nhật hoặc Romaji (VD: がてら, gatera, katagata, nioyobanai)...",
            urls: ["/modules/grammar/grammar-n1.json", "/data/grammar-n1.json"],
            chips: ["gatera", "がてら", "katagata", "naramadashimo", "sanagara", "nioyobanai"]
        }
    };

    const grammarState = {
        level: "N2",
        page: 1,
        query: "",
        catalogs: {
            N2: {items: [], loaded: false, loadingPromise: null},
            N1: {items: [], loaded: false, loadingPromise: null}
        },
        activeId: null,
        lastChipsLevel: null,
        bound: false
    };

    function isReadyLevel(level = grammarState.level) {
        return Boolean(LEVEL_META[level]);
    }

    function getCatalog(level = grammarState.level) {
        return grammarState.catalogs[level] || null;
    }

    function getActiveItems(level = grammarState.level) {
        const catalog = getCatalog(level);
        return catalog ? catalog.items : [];
    }

    function updateLevelBadges() {
        for (const [lvl, meta] of Object.entries(LEVEL_META)) {
            const items = getActiveItems(lvl);
            const badge = $(meta.badgeId);
            if (badge && items.length > 0) {
                badge.textContent = `${items.length} mẫu`;
            }
        }
    }

    function renderQuickChips(level) {
        if (grammarState.lastChipsLevel === level) return;
        const meta = LEVEL_META[level];
        if (!meta) return;
        grammarState.lastChipsLevel = level;
        const input = $("#grammar-search-input");
        if (input) input.placeholder = meta.placeholder;
        const chipsEl = $("#grammar-quick-chips");
        if (chipsEl) {
            chipsEl.innerHTML = `<span>Gợi ý:</span>` + meta.chips
                .map((chip) => `<button type="button" class="grammar-chip" data-grammar-chip="${escapeHtml(chip)}">${escapeHtml(chip)}</button>`)
                .join("");
        }
    }

    const KANA_DIGRAPH_TO_ROMAJI = {
        "きゃ": "kya", "きゅ": "kyu", "きょ": "kyo", "しゃ": "sha", "しゅ": "shu", "しょ": "sho",
        "ちゃ": "cha", "ちゅ": "chu", "ちょ": "cho", "にゃ": "nya", "にゅ": "nyu", "にょ": "nyo",
        "ひゃ": "hya", "ひゅ": "hyu", "ひょ": "hyo", "みゃ": "mya", "みゅ": "myu", "みょ": "myo",
        "りゃ": "rya", "りゅ": "ryu", "りょ": "ryo", "ぎゃ": "gya", "ぎゅ": "gyu", "ぎょ": "gyo",
        "じゃ": "ja", "じゅ": "ju", "じょ": "jo", "びゃ": "bya", "びゅ": "byu", "びょ": "byo",
        "ぴゃ": "pya", "ぴゅ": "pyu", "ぴょ": "pyo"
    };

    const KANA_TO_ROMAJI = {
        "あ": "a", "い": "i", "う": "u", "え": "e", "お": "o",
        "か": "ka", "き": "ki", "く": "ku", "け": "ke", "こ": "ko",
        "さ": "sa", "し": "shi", "す": "su", "せ": "se", "そ": "so",
        "た": "ta", "ち": "chi", "つ": "tsu", "て": "te", "と": "to",
        "な": "na", "に": "ni", "ぬ": "nu", "ね": "ne", "の": "no",
        "は": "ha", "ひ": "hi", "ふ": "fu", "へ": "he", "ほ": "ho",
        "ま": "ma", "み": "mi", "む": "mu", "め": "me", "も": "mo",
        "や": "ya", "ゆ": "yu", "よ": "yo",
        "ら": "ra", "り": "ri", "る": "ru", "れ": "re", "ろ": "ro",
        "わ": "wa", "を": "o", "ん": "n",
        "が": "ga", "ぎ": "gi", "ぐ": "gu", "げ": "ge", "ご": "go",
        "ざ": "za", "じ": "ji", "ず": "zu", "ぜ": "ze", "ぞ": "zo",
        "だ": "da", "ぢ": "ji", "づ": "zu", "で": "de", "ど": "do",
        "ば": "ba", "び": "bi", "ぶ": "bu", "べ": "be", "ぼ": "bo",
        "ぱ": "pa", "ぴ": "pi", "ぷ": "pu", "ぺ": "pe", "ぽ": "po",
        "ぁ": "a", "ぃ": "i", "ぅ": "u", "ぇ": "e", "ぉ": "o", "ー": ""
    };

    function katakanaToHiragana(str) {
        return typeof window.kotobaKataToHira === "function"
            ? window.kotobaKataToHira(str)
            : String(str || "").replace(/[\u30a1-\u30f6]/g, (ch) =>
                String.fromCharCode(ch.charCodeAt(0) - 0x60)
            );
    }

    function kanaToRomaji(raw) {
        const src = katakanaToHiragana(String(raw || ""));
        let out = "";
        for (let i = 0; i < src.length; i++) {
            const ch = src[i];
            if (ch === "っ" && i + 1 < src.length) {
                const nextPair = src.slice(i + 1, i + 3);
                const nextSingle = src[i + 1];
                const nextRom = KANA_DIGRAPH_TO_ROMAJI[nextPair] || KANA_TO_ROMAJI[nextSingle] || "";
                if (nextRom) out += nextRom[0];
                continue;
            }
            const pair = src.slice(i, i + 2);
            if (KANA_DIGRAPH_TO_ROMAJI[pair]) {
                out += KANA_DIGRAPH_TO_ROMAJI[pair];
                i++;
                continue;
            }
            if (KANA_TO_ROMAJI[ch] !== undefined) {
                out += KANA_TO_ROMAJI[ch];
            } else {
                out += ch;
            }
        }
        return out;
    }

    function normalizeRomajiQuery(raw) {
        return String(raw || "")
            .toLowerCase()
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .replace(/đ/g, "d")
            .replace(/[\s~\-～・＋+()（）{}「」/・,.:;!?]/g, "")
            .replace(/wo/g, "o")
            .replace(/si/g, "shi")
            .replace(/ti/g, "chi")
            .replace(/tu/g, "tsu")
            .replace(/hu/g, "fu")
            .replace(/zi/g, "ji")
            .replace(/ou/g, "o")
            .replace(/oo/g, "o")
            .replace(/uu/g, "u");
    }

    function normalizeJpQuery(raw) {
        return katakanaToHiragana(String(raw || ""))
            .toLowerCase()
            .replace(/[\s\u3000~\-～・＋+()（）{}「」/・,.:;!?]/g, "");
    }

    function buildSearchIndex(item) {
        const firstReading = Array.isArray(item.examples) && item.examples[0]?.reading ? item.examples[0].reading : "";
        const jpCombined = [
            item.pattern,
            item.structure,
            item.meaningVi,
            ...(Array.isArray(item.examples) ? item.examples.map((ex) => `${ex.ja || ""} ${ex.reading || ""}`) : [])
        ].join(" ");
        const romajiFromReading = kanaToRomaji(`${item.pattern || ""} ${firstReading}`);
        const romajiCombined = `${item.romaji || ""} ${romajiFromReading} ${item.meaningVi || ""}`;
        return {
            jpNorm: normalizeJpQuery(jpCombined),
            patternJpNorm: normalizeJpQuery(item.pattern || ""),
            romajiNorm: normalizeRomajiQuery(romajiCombined),
            patternRomajiNorm: normalizeRomajiQuery(`${item.romaji || ""} ${kanaToRomaji(item.pattern || "")}`)
        };
    }

    async function fetchGrammarJsonWithTimeout(url, timeoutMs = 8000) {
        const controller = typeof AbortController === "function" ? new AbortController() : null;
        const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
        try {
            const res = await fetch(url, {
                credentials: "same-origin",
                cache: "no-cache",
                signal: controller ? controller.signal : undefined
            });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            return await res.json();
        } finally {
            if (timer) clearTimeout(timer);
        }
    }

    async function ensureLevelDataLoaded(level = grammarState.level, {showLoader = true} = {}) {
        const meta = LEVEL_META[level];
        const catalog = getCatalog(level);
        if (!meta || !catalog) return [];
        if (catalog.loaded && catalog.items.length) return catalog.items;
        if (catalog.loadingPromise) return catalog.loadingPromise;

        catalog.loadingPromise = (async () => {
            if (showLoader) {
                const grid = $("#grammar-cards-grid");
                if (grid && !catalog.items.length) {
                    const msg = `Đang tải danh sách ngữ pháp ${level}…`;
                    grid.innerHTML = typeof window.inlineLoadingMarkup === "function"
                        ? window.inlineLoadingMarkup(msg)
                        : `<div class="inline-loading-box" role="status"><span class="ui-spinner" aria-hidden="true"></span><span>${escapeHtml(msg)}</span></div>`;
                }
            }
            let data = null;
            let lastErr = null;
            for (const u of meta.urls) {
                try {
                    data = await fetchGrammarJsonWithTimeout(u, 8000);
                    if (data && Array.isArray(data.items)) break;
                } catch (err) {
                    lastErr = err;
                }
            }
            if (!data || !Array.isArray(data.items)) {
                throw lastErr || new Error(`Không thể tải dữ liệu ngữ pháp ${level}.`);
            }
            catalog.items = data.items;
            catalog.loaded = true;
            return catalog.items;
        })();

        try {
            return await catalog.loadingPromise;
        } finally {
            catalog.loadingPromise = null;
        }
    }

    function preloadGrammarCatalog() {
        for (const lvl of Object.keys(LEVEL_META)) {
            ensureLevelDataLoaded(lvl, {showLoader: false})
                .then(() => updateLevelBadges())
                .catch(() => {
                });
        }
    }

    function getFilteredItems() {
        if (!isReadyLevel()) return [];
        const items = getActiveItems();
        const rawQ = String(grammarState.query || "").trim();
        if (!rawQ) return items;

        const qNum = /^\d+$/.test(rawQ) ? Number(rawQ) : null;
        const qJp = normalizeJpQuery(rawQ);
        const qRom = normalizeRomajiQuery(rawQ);
        const qKanaToRom = normalizeRomajiQuery(kanaToRomaji(rawQ));

        const scored = [];
        for (const item of items) {
            if (!item._search) item._search = buildSearchIndex(item);
            const idx = item._search;
            let rank = 0;
            if (qNum !== null && item.id === qNum) rank = 100;
            else if (qJp && idx.patternJpNorm.includes(qJp)) rank = 90;
            else if (qRom && idx.patternRomajiNorm.includes(qRom)) rank = 85;
            else if (qKanaToRom && idx.patternRomajiNorm.includes(qKanaToRom)) rank = 80;
            else if (qJp && idx.jpNorm.includes(qJp)) rank = 60;
            else if (qRom && idx.romajiNorm.includes(qRom)) rank = 55;
            else if (qKanaToRom && idx.romajiNorm.includes(qKanaToRom)) rank = 50;

            if (rank > 0) scored.push({item, rank});
        }
        scored.sort((a, b) => b.rank - a.rank || a.item.id - b.item.id);
        return scored.map((s) => s.item);
    }

    function renderPagination(totalItems, totalPages) {
        const nav = $("#grammar-pagination");
        if (!nav) return;
        if (totalItems === 0 || totalPages <= 1) {
            nav.innerHTML = "";
            return;
        }
        const cur = grammarState.page;
        const pages = [];
        for (let p = 1; p <= totalPages; p++) {
            if (p === 1 || p === totalPages || Math.abs(p - cur) <= 2) {
                pages.push(p);
            } else if (pages[pages.length - 1] !== "...") {
                pages.push("...");
            }
        }

        const pageBtns = pages.map((p) => {
            if (p === "...") return `<span class="grammar-page-ellipsis">…</span>`;
            return `<button type="button" class="grammar-page-btn ${p === cur ? "is-active" : ""}" data-grammar-page="${p}" aria-label="Trang ${p}">${p}</button>`;
        }).join("");

        nav.innerHTML = `
      <button type="button" class="grammar-page-btn is-nav" data-grammar-page="${Math.max(1, cur - 1)}" ${cur <= 1 ? "disabled" : ""}>← Trước</button>
      <div class="grammar-page-numbers">${pageBtns}</div>
      <button type="button" class="grammar-page-btn is-nav" data-grammar-page="${Math.min(totalPages, cur + 1)}" ${cur >= totalPages ? "disabled" : ""}>Sau →</button>
      <span class="grammar-page-info">Trang ${cur} / ${totalPages}</span>
    `;
    }

    function formatCompactRomaji(raw) {
        const clean = String(raw || "").trim();
        if (!clean) return "";
        return clean.split(/\s+/)[0] || "";
    }

    function renderInlineDetailContent(item) {
        if (!item) return;
        const items = getActiveItems();
        $("#grammar-detail-num").textContent = `#${String(item.id).padStart(2, "0")}`;
        $("#grammar-detail-lvl").textContent = `JLPT ${grammarState.level}`;
        $("#grammar-detail-romaji").textContent = formatCompactRomaji(item.romaji);
        $("#grammar-detail-title").textContent = item.pattern;
        $("#grammar-detail-meaning").textContent = item.meaningVi || "";
        $("#grammar-detail-structure").textContent = item.structure || "";
        $("#grammar-detail-usage").textContent = item.usage || "";

        const examplesWrap = $("#grammar-detail-examples");
        if (examplesWrap) {
            const list = Array.isArray(item.examples) ? item.examples : [];
            examplesWrap.innerHTML = list.map((ex) => `
        <div class="grammar-example-item">
          <div class="grammar-example-head">
            <strong class="grammar-example-ja" lang="ja">${escapeHtml(ex.ja || "")}</strong>
            <button type="button" class="grammar-speak-btn" data-grammar-speak="${escapeHtml(ex.ja || "")}" title="Nghe phát âm câu ví dụ">🔊</button>
          </div>
          ${ex.reading ? `<p class="grammar-example-reading" lang="ja">${escapeHtml(ex.reading)}</p>` : ""}
          ${ex.vi ? `<p class="grammar-example-vi">${escapeHtml(ex.vi)}</p>` : ""}
        </div>`).join("");
        }

        const confusingWrap = $("#grammar-detail-confusing");
        if (confusingWrap) {
            const confList = Array.isArray(item.confusing) ? item.confusing : [];
            confusingWrap.innerHTML = confList.map((c) => {
                const refId = Number(c.refId) || 0;
                const jumpBtn = refId > 0 && refId !== item.id
                    ? `<button type="button" class="grammar-ref-jump" data-grammar-jump="${refId}">Xem #${String(refId).padStart(2, "0")} →</button>`
                    : "";
                return `
          <div class="grammar-confusing-item">
            <div class="grammar-confusing-head">
              <strong lang="ja">${escapeHtml(c.pattern || "")}</strong>
              ${jumpBtn}
            </div>
            <p>${escapeHtml(c.diff || "")}</p>
          </div>`;
            }).join("");
        }

        const total = items.length;
        const idx = items.findIndex((x) => x.id === item.id);
        if ($("#grammar-detail-pos")) $("#grammar-detail-pos").textContent = `${idx + 1} / ${total}`;
        const prevBtn = $("#grammar-detail-prev");
        const nextBtn = $("#grammar-detail-next");
        if (prevBtn) prevBtn.disabled = idx <= 0;
        if (nextBtn) nextBtn.disabled = idx < 0 || idx >= total - 1;
    }

    function renderGrammarView() {
        const levelTabs = document.querySelectorAll("[data-grammar-level]");
        levelTabs.forEach((btn) => {
            const active = btn.dataset.grammarLevel === grammarState.level;
            btn.classList.toggle("is-active", active);
            btn.setAttribute("aria-selected", String(active));
        });

        const summaryEl = $("#grammar-level-summary");
        const comingEl = $("#grammar-coming-soon");
        const workspaceEl = $("#grammar-workspace");
        const listPane = $("#grammar-list-pane");
        const detailPane = $("#grammar-inline-detail");
        if (!comingEl || !workspaceEl || !listPane || !detailPane) return;

        updateLevelBadges();

        const n2Items = getActiveItems("N2");
        if (n2Items.length > 0 && $("#grammar-jump-n2-btn")) {
            $("#grammar-jump-n2-btn").textContent = `Mở ngay ${n2Items.length} mẫu N2 →`;
        }

        if (!isReadyLevel(grammarState.level)) {
            grammarState.activeId = null;
            comingEl.hidden = false;
            workspaceEl.hidden = true;
            if ($("#grammar-coming-level-badge")) $("#grammar-coming-level-badge").textContent = `JLPT ${grammarState.level}`;
            if ($("#grammar-coming-title")) $("#grammar-coming-title").textContent = `Ngữ pháp ${grammarState.level} đang được bổ sung`;
            if (summaryEl) summaryEl.textContent = `${grammarState.level} · Đang bổ sung`;
            return;
        }

        const activeItems = getActiveItems();
        const meta = LEVEL_META[grammarState.level];
        if (activeItems.length > 0 && $("#grammar-reset-search-btn")) {
            $("#grammar-reset-search-btn").textContent = `Xem tất cả ${activeItems.length} mẫu`;
        }

        comingEl.hidden = true;
        workspaceEl.hidden = false;
        renderQuickChips(grammarState.level);
        if (summaryEl && activeItems.length > 0) {
            summaryEl.textContent = `${grammarState.level} · ${activeItems.length} mẫu ${meta.summaryLabel}`;
        }

        const activeItem = grammarState.activeId
            ? activeItems.find((x) => Number(x.id) === Number(grammarState.activeId))
            : null;

        if (activeItem) {
            listPane.hidden = true;
            detailPane.hidden = false;
            renderInlineDetailContent(activeItem);
            return;
        }

        listPane.hidden = false;
        detailPane.hidden = true;

        const clearBtn = $("#grammar-search-clear");
        if (clearBtn) clearBtn.hidden = !String(grammarState.query || "").trim();

        const filtered = getFilteredItems();
        const total = filtered.length;
        const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
        if (grammarState.page > totalPages) grammarState.page = totalPages;
        if (grammarState.page < 1) grammarState.page = 1;

        const startIdx = (grammarState.page - 1) * PAGE_SIZE;
        const pageItems = filtered.slice(startIdx, startIdx + PAGE_SIZE);

        const metaEl = $("#grammar-result-meta");
        if (metaEl) {
            metaEl.textContent = total === 0
                ? "0 mẫu phù hợp"
                : `Hiển thị ${startIdx + 1}–${startIdx + pageItems.length} / ${total} mẫu`;
        }

        const grid = $("#grammar-cards-grid");
        const emptyEl = $("#grammar-empty-state");
        if (!grid || !emptyEl) return;

        if (!pageItems.length) {
            grid.innerHTML = "";
            emptyEl.hidden = false;
            if ($("#grammar-empty-query")) $("#grammar-empty-query").textContent = grammarState.query.trim();
            renderPagination(0, 1);
            return;
        }

        emptyEl.hidden = true;
        grid.innerHTML = pageItems.map((item) => {
            const numLabel = String(item.id).padStart(2, "0");
            return `
        <button type="button" class="grammar-pattern-card" data-grammar-id="${item.id}">
          <span class="grammar-card-num">${numLabel}</span>
          <div class="grammar-card-main">
            <strong class="grammar-card-pattern" lang="ja">${escapeHtml(item.pattern)}</strong>
            <span class="grammar-card-sub">
              <span class="grammar-card-meaning">${escapeHtml(item.meaningVi || "")}</span>
            </span>
          </div>
          <span class="grammar-card-arrow" aria-hidden="true">→</span>
        </button>`;
        }).join("");

        renderPagination(total, totalPages);
    }

    function scrollToWorkspaceTop() {
        const bar = $("#grammar-level-tabs");
        if (!bar) return;
        const top = Math.max(0, bar.getBoundingClientRect().top + window.scrollY - 78);
        if (window.scrollY > top) {
            window.scrollTo({top, behavior: "smooth"});
        }
    }

    function openGrammarInline(id) {
        const items = getActiveItems();
        const item = items.find((x) => Number(x.id) === Number(id));
        if (!item) return;
        grammarState.activeId = item.id;
        renderGrammarView();
        scrollToWorkspaceTop();
    }

    function closeGrammarInline() {
        if (!grammarState.activeId) return;
        grammarState.activeId = null;
        renderGrammarView();
    }

    function stepGrammarInline(delta) {
        const items = getActiveItems();
        if (!grammarState.activeId || !items.length) return;
        const idx = items.findIndex((x) => x.id === grammarState.activeId);
        if (idx < 0) return;
        const next = items[idx + delta];
        if (next) openGrammarInline(next.id);
    }

    async function loadGrammarWorkspace() {
        const level = grammarState.level;
        const catalog = getCatalog(level);
        if (catalog && !catalog.loaded) {
            try {
                await ensureLevelDataLoaded(level, {showLoader: true});
            } catch (error) {
                const grid = $("#grammar-cards-grid");
                if (grid) {
                    const msg = error?.name === "AbortError"
                        ? "Tải dữ liệu ngữ pháp bị quá thời gian phản hồi. Hãy thử lại."
                        : (error?.message || "Không tải được dữ liệu ngữ pháp.");
                    grid.innerHTML = `<div class="grammar-empty-state"><p>${escapeHtml(msg)}</p><button type="button" class="button button-primary button-small" id="grammar-retry-load-btn">↺ Thử tải lại</button></div>`;
                }
                return;
            }
        }
        renderGrammarView();
    }

    function switchGrammarLevel(nextLevel) {
        const resolved = nextLevel || "N2";
        if (resolved !== grammarState.level) {
            grammarState.query = "";
            const input = $("#grammar-search-input");
            if (input) input.value = "";
        }
        grammarState.level = resolved;
        grammarState.activeId = null;
        grammarState.page = 1;
        loadGrammarWorkspace();
    }

    function bindGrammarEvents() {
        if (grammarState.bound) return;
        grammarState.bound = true;

        document.addEventListener("click", (event) => {
            if (event.target.closest("#grammar-retry-load-btn")) {
                const catalog = getCatalog();
                if (catalog) {
                    catalog.loaded = false;
                    catalog.loadingPromise = null;
                }
                loadGrammarWorkspace();
                return;
            }
            const levelBtn = event.target.closest("[data-grammar-level]");
            if (levelBtn) {
                switchGrammarLevel(levelBtn.dataset.grammarLevel);
                return;
            }

            if (event.target.closest("#grammar-jump-n2-btn")) {
                switchGrammarLevel("N2");
                return;
            }

            const chipBtn = event.target.closest("[data-grammar-chip]");
            if (chipBtn) {
                const input = $("#grammar-search-input");
                const val = chipBtn.dataset.grammarChip || "";
                grammarState.query = val;
                grammarState.page = 1;
                if (input) input.value = val;
                renderGrammarView();
                return;
            }

            if (event.target.closest("#grammar-search-clear") || event.target.closest("#grammar-reset-search-btn")) {
                grammarState.query = "";
                grammarState.page = 1;
                const input = $("#grammar-search-input");
                if (input) {
                    input.value = "";
                    input.focus();
                }
                renderGrammarView();
                return;
            }

            const pageBtn = event.target.closest("[data-grammar-page]");
            if (pageBtn && !pageBtn.disabled) {
                const nextPage = Number(pageBtn.dataset.grammarPage) || 1;
                if (nextPage !== grammarState.page) {
                    grammarState.page = nextPage;
                    renderGrammarView();
                    scrollToWorkspaceTop();
                }
                return;
            }

            const cardBtn = event.target.closest("[data-grammar-id]");
            if (cardBtn) {
                openGrammarInline(Number(cardBtn.dataset.grammarId));
                return;
            }

            const jumpBtn = event.target.closest("[data-grammar-jump]");
            if (jumpBtn) {
                openGrammarInline(Number(jumpBtn.dataset.grammarJump));
                return;
            }

            const speakBtn = event.target.closest("[data-grammar-speak]");
            if (speakBtn) {
                const text = speakBtn.dataset.grammarSpeak || "";
                if (typeof window.kotobaSpeakWithRate === "function") {
                    window.kotobaSpeakWithRate(text, 0.95);
                } else if (typeof speakJapaneseText === "function") {
                    speakJapaneseText(text);
                }
                return;
            }

            if (event.target.closest("#grammar-back-to-list")) {
                closeGrammarInline();
                return;
            }

            if (event.target.closest("#grammar-detail-prev")) {
                stepGrammarInline(-1);
                return;
            }

            if (event.target.closest("#grammar-detail-next")) {
                stepGrammarInline(1);
            }
        });

        document.addEventListener("input", (event) => {
            if (event.target.id === "grammar-search-input") {
                grammarState.query = event.target.value;
                grammarState.page = 1;
                renderGrammarView();
            }
        });

        document.addEventListener("keydown", (event) => {
            const view = $("#view-grammar");
            if (!view?.classList.contains("active") || !grammarState.activeId) return;
            if (event.key === "Escape") {
                event.preventDefault();
                closeGrammarInline();
            } else if (event.key === "ArrowLeft") {
                stepGrammarInline(-1);
            } else if (event.key === "ArrowRight") {
                stepGrammarInline(1);
            }
        });
    }

    window.loadGrammarWorkspace = loadGrammarWorkspace;
    window.preloadGrammarCatalog = preloadGrammarCatalog;
    window.bindGrammarEvents = bindGrammarEvents;
})();
