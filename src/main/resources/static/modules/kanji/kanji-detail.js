/* =====================================================================
   KOTOBA KANJI DETAIL WORKSPACE, KANJIVG PLAYER & HANDWRITING PAD
   ===================================================================== */
(function () {
  "use strict";
  const K = window.__kotobaKanjiCtx;
  const {
    kanjiState, kanjiTest, strokePlayer, drawPad, practicePad,
    KANJI_SVG_CACHE_NAME, KANJICANVAS_SCRIPT_URL, KANJICANVAS_PATTERNS_URL,
    _kanjiDetailInFlight, _kanjiSvgInFlight,
    isKanjiMastered, persistKanjiMastery, updateLevelCountBadges, syncDetailMasteryButton,
    renderKanjiWorkspace, renderKanjiGrid, speakKanjiReading, renderReadingChips
  } = K;

  function buildInstantLocalCompounds(ch) {
    const own = Array.isArray(state.vocabulary)
      ? state.vocabulary.filter((v) => String(v?.japanese || "").includes(ch)).slice(0, 6)
      : [];
    return own.map((ve) => ({
      word: ve.japanese,
      reading: ve.reading || "",
      vietnamese: ve.vietnamese || "",
      hanViet: ve.hanViet || "",
      level: 0,
      pos: ve.setName || "Sổ của bạn",
      inMyVocab: true,
      source: "my-vocab"
    }));
  }

  function prefetchKanjiAssets(ch) {
    const kanji = String(ch || "").trim();
    if (!kanji) return;
    if (!kanjiState.detailCache.has(kanji)) fetchKanjiDetailData(kanji).catch(() => {});
    if (!kanjiState.svgCache.has(kanji)) fetchKanjiVgSvg(kanji).catch(() => {});
  }

  function prefetchNeighborKanji(ch) {
    const list = kanjiState.filtered.length ? kanjiState.filtered : kanjiState.catalog;
    if (!list.length) return;
    const idx = list.findIndex((item) => item.k === ch);
    if (idx < 0) return;
    const nextItem = list[(idx + 1) % list.length];
    const prevItem = list[(idx - 1 + list.length) % list.length];
    if (nextItem?.k) prefetchKanjiAssets(nextItem.k);
    if (prevItem?.k && prevItem.k !== nextItem?.k) prefetchKanjiAssets(prevItem.k);
  }

  function ensureKanjiDetailPanel() {
    let panel = $("#kanji-detail-panel");
    if (panel) return panel;
    const legacyModal = $("#kanji-detail-modal");
    if (legacyModal) {
      legacyModal.id = "kanji-detail-panel";
      legacyModal.className = "kanji-inline-detail";
      legacyModal.removeAttribute("role");
      const closeBtn = $("#kanji-detail-close");
      if (closeBtn) {
        closeBtn.className = "button button-outline button-small";
        closeBtn.textContent = "← Quay lại danh sách Kanji";
      }
      return legacyModal;
    }
    return null;
  }

  async function openKanjiDetail(ch) {
    const kanji = String(ch || "").trim();
    if (!kanji) return;
    let panel = ensureKanjiDetailPanel();
    if (!panel) {
      try {
        const res = await fetch(`/pages/kanji.html?v=latest-${Date.now()}`, { credentials: "same-origin", cache: "no-store" });
        if (res.ok) {
          const tpl = document.createElement("template");
          tpl.innerHTML = await res.text();
          const fetchedPanel = tpl.content.querySelector("#kanji-detail-panel");
          const kanjiView = $("#view-kanji");
          if (fetchedPanel && kanjiView) {
            kanjiView.appendChild(fetchedPanel);
            panel = fetchedPanel;
          }
        }
      } catch { /* ignore */ }
    }
    if (!panel) return;
    if (!kanjiState.detailChar) {
      kanjiState.prevScrollTop = window.scrollY || document.documentElement.scrollTop || 0;
    }
    kanjiState.detailChar = kanji;
    renderKanjiWorkspace();
    syncKanjiCompoundBookSelect();
    if (typeof window.scrollInstantTo === "function") {
      window.scrollInstantTo(0);
    } else {
      panel.scrollIntoView({ behavior: "auto", block: "start" });
    }

    setPracticeMode(false);
    clearPracticeCanvas();

    const local = kanjiState.byChar.get(kanji);
    paintDetailHeader(local ? {
      kanji: local.k,
      level: local.lv,
      hanViet: local.hv,
      hanVietAll: local.hva,
      onyomi: local.on,
      kunyomi: local.kun,
      strokeCount: local.sc,
      meaningVi: local.vi,
      meaningEn: local.en
    } : { kanji, level: 0, hanViet: "", hanVietAll: [], onyomi: [], kunyomi: [], strokeCount: 0, meaningVi: "", meaningEn: "" });

    syncDetailMasteryButton();
    syncDetailPrevNextButtons();

    const compoundsEl = $("#kanji-compounds-list");
    const cachedDetail = kanjiState.detailCache.get(kanji);
    if (cachedDetail) {
      paintDetailHeader(cachedDetail);
      renderKanjiCompounds(cachedDetail);
    } else if (compoundsEl) {
      const quickOwn = buildInstantLocalCompounds(kanji);
      if (quickOwn.length) {
        renderKanjiCompounds({ kanji, compounds: quickOwn });
      } else {
        compoundsEl.innerHTML = inlineLoadingMarkup("Đang tải từ vựng ghép liên quan…");
      }
    }

    const svgStage = $("#kanji-vg-stage");
    stopStrokeAnimation();
    const cachedSvg = kanjiState.svgCache.get(kanji);
    if (cachedSvg) {
      mountKanjiVgPlayer(cachedSvg);
    } else if (svgStage) {
      // Zero-wait instant preview glyph while SVG streams in independently
      svgStage.innerHTML = `
        <div class="kanji-vg-instant-preview">
          <span class="kanji-vg-preview-char" lang="ja">${escapeHtml(kanji)}</span>
          <span class="kanji-vg-preview-pill"><span class="ui-spinner" aria-hidden="true"></span> Đang nạp nét vẽ…</span>
        </div>`;
    }

    // Stream detail & SVG independently (NO Promise.all waterfall blocking!)
    if (!cachedDetail) {
      fetchKanjiDetailData(kanji).then((detail) => {
        if (kanjiState.detailChar !== kanji) return;
        if (detail) {
          paintDetailHeader(detail);
          renderKanjiCompounds(detail);
        } else if (compoundsEl && !buildInstantLocalCompounds(kanji).length) {
          compoundsEl.innerHTML = `<p class="kanji-compounds-empty">Chưa tải được từ vựng ghép cho chữ này.</p>`;
        }
      });
    }

    if (!cachedSvg) {
      fetchKanjiVgSvg(kanji).then((svgText) => {
        if (kanjiState.detailChar !== kanji) return;
        if (svgText) {
          mountKanjiVgPlayer(svgText);
        } else {
          mountFallbackGlyphStage(kanji);
        }
      });
    }

    // Speculatively prefetch prev/next Kanji so arrow navigation is 0ms instant!
    setTimeout(() => prefetchNeighborKanji(kanji), 120);
  }

  function closeKanjiDetail({ restoreScroll = true } = {}) {
    stopStrokeAnimation();
    setPracticeMode(false);
    const wasOpen = Boolean(kanjiState.detailChar);
    kanjiState.detailChar = "";
    const panel = $("#kanji-detail-panel");
    if (panel) panel.hidden = true;
    document.body.classList.remove("kanji-modal-open");
    window.kotobaScrollLock?.unlock("kanji-detail");
    if (wasOpen) {
      renderKanjiWorkspace();
      if (restoreScroll && typeof kanjiState.prevScrollTop === "number") {
        const y = kanjiState.prevScrollTop;
        requestAnimationFrame(() => {
          if (typeof window.scrollInstantTo === "function") window.scrollInstantTo(y);
          else window.scrollTo(0, y);
        });
      }
    }
  }

  function navigateKanjiDetail(delta) {
    if (!kanjiState.detailChar) return;
    const list = kanjiState.filtered.length ? kanjiState.filtered : kanjiState.catalog;
    if (!list.length) return;
    const idx = list.findIndex((item) => item.k === kanjiState.detailChar);
    if (idx < 0) return;
    const nextIdx = (idx + delta + list.length) % list.length;
    openKanjiDetail(list[nextIdx].k);
  }

  function syncDetailPrevNextButtons() {
    const list = kanjiState.filtered.length ? kanjiState.filtered : kanjiState.catalog;
    const idx = list.findIndex((item) => item.k === kanjiState.detailChar);
    const disable = idx < 0 || list.length < 2;
    if ($("#kanji-detail-prev")) $("#kanji-detail-prev").disabled = disable;
    if ($("#kanji-detail-next")) $("#kanji-detail-next").disabled = disable;
    if ($("#kanji-detail-pos")) {
      $("#kanji-detail-pos").textContent = idx >= 0 ? `${idx + 1} / ${list.length}` : `— / ${list.length}`;
    }
  }

  function paintDetailHeader(detail) {
    const ch = detail.kanji || detail.k || kanjiState.detailChar || "";
    const lv = Number(detail.level) || 0;
    const sc = Number(detail.strokeCount) || 0;
    if ($("#kanji-detail-title")) $("#kanji-detail-title").textContent = ch;
    const lvEl = $("#kanji-detail-level");
    if (lvEl) {
      lvEl.textContent = lv >= 1 && lv <= 5 ? `JLPT N${lv}` : "Kanji";
      lvEl.className = `kanji-lv-badge ${lv >= 1 && lv <= 5 ? `is-n${lv}` : ""}`;
    }
    const scEl = $("#kanji-detail-strokes");
    if (scEl) {
      scEl.textContent = sc > 0 ? `${sc} nét` : "";
      scEl.hidden = sc <= 0;
    }

    const hvPrimary = String(detail.hanViet || "").toUpperCase();
    const hvAll = Array.isArray(detail.hanVietAll) ? detail.hanVietAll.map((x) => String(x).toUpperCase()).filter(Boolean) : [];
    if ($("#kanji-detail-hv")) $("#kanji-detail-hv").textContent = hvPrimary || "—";

    const hvAlt = $("#kanji-detail-hv-alt");
    if (hvAlt) {
      const extras = hvAll.filter((x) => x !== hvPrimary);
      if (extras.length) {
        hvAlt.textContent = `Âm khác: ${extras.join(" · ")}`;
        hvAlt.hidden = false;
      } else {
        hvAlt.hidden = true;
      }
    }

    const meaningEl = $("#kanji-detail-meaning");
    if (meaningEl) {
      const parts = [];
      if (detail.meaningVi) parts.push(detail.meaningVi);
      if (detail.meaningEn && (!detail.meaningVi || detail.meaningEn.toLowerCase() !== detail.meaningVi.toLowerCase())) {
        parts.push(detail.meaningVi ? `(${detail.meaningEn})` : detail.meaningEn);
      }
      meaningEl.textContent = parts.join(" ");
      meaningEl.hidden = !parts.length;
    }

    renderReadingChips($("#kanji-detail-on"), detail.onyomi || [], "on");
    renderReadingChips($("#kanji-detail-kun"), detail.kunyomi || [], "kun");

    if ($("#kanji-compounds-title")) {
      $("#kanji-compounds-title").textContent = `3. Từ vựng liên quan ghép từ chữ “${ch}”`;
    }
  }

  async function fetchKanjiDetailData(ch) {
    if (kanjiState.detailCache.has(ch)) return kanjiState.detailCache.get(ch);
    if (_kanjiDetailInFlight.has(ch)) return _kanjiDetailInFlight.get(ch);
    const promise = (async () => {
      try {
        const data = await api(`/api/kanji/${encodeURIComponent(ch)}`, { background: true });
        kanjiState.detailCache.set(ch, data);
        return data;
      } catch {
        return null;
      } finally {
        _kanjiDetailInFlight.delete(ch);
      }
    })();
    _kanjiDetailInFlight.set(ch, promise);
    return promise;
  }

  async function readSvgFromBrowserCache(hex) {
    if (!("caches" in window)) return "";
    try {
      const cache = await window.caches.open(KANJI_SVG_CACHE_NAME);
      const hit = await cache.match(`/kanjivg/${hex}.svg`);
      if (hit) {
        const text = await hit.text();
        if (text && text.includes("<svg")) return text;
      }
    } catch { /* ignore */ }
    return "";
  }

  async function writeSvgToBrowserCache(hex, svgText) {
    if (!("caches" in window) || !svgText) return;
    try {
      const cache = await window.caches.open(KANJI_SVG_CACHE_NAME);
      await cache.put(`/kanjivg/${hex}.svg`, new Response(svgText, {
        headers: { "Content-Type": "image/svg+xml;charset=UTF-8" }
      }));
    } catch { /* ignore */ }
  }

  async function fetchKanjiVgSvg(ch) {
    if (kanjiState.svgCache.has(ch)) return kanjiState.svgCache.get(ch);
    if (_kanjiSvgInFlight.has(ch)) return _kanjiSvgInFlight.get(ch);

    const hex = ch.codePointAt(0).toString(16).padStart(5, "0");
    const promise = (async () => {
      try {
        // 1) Instant persistent browser Cache API (<5ms!)
        const persisted = await readSvgFromBrowserCache(hex);
        if (persisted) {
          kanjiState.svgCache.set(ch, persisted);
          return persisted;
        }
        // 2) Fast 1-hop global CDN first (avoids Render -> jsDelivr -> Render double hop!), fallback to server proxy
        const fetchValidSvg = async (url, opts) => {
          const res = await fetch(url, opts);
          if (!res.ok) throw new Error("not ok");
          const text = await res.text();
          if (!text || !text.includes("<svg")) throw new Error("invalid svg");
          return text;
        };
        let svgText = "";
        try {
          svgText = await fetchValidSvg(`https://cdn.jsdelivr.net/gh/KanjiVG/kanjivg@master/kanji/${hex}.svg`, { mode: "cors" });
        } catch {
          try {
            svgText = await fetchValidSvg(`/api/kanji/${encodeURIComponent(ch)}/svg`, { credentials: "same-origin" });
          } catch {
            svgText = "";
          }
        }
        if (svgText) {
          kanjiState.svgCache.set(ch, svgText);
          writeSvgToBrowserCache(hex, svgText);
        }
        return svgText;
      } finally {
        _kanjiSvgInFlight.delete(ch);
      }
    })();
    _kanjiSvgInFlight.set(ch, promise);
    return promise;
  }

  function renderKanjiCompounds(detail) {
    const listEl = $("#kanji-compounds-list");
    const countEl = $("#kanji-compounds-count");
    if (!listEl) return;

    const targetChar = detail.kanji || "";
    const compounds = Array.isArray(detail.compounds) ? detail.compounds : [];
    if (countEl) countEl.textContent = `${compounds.length} từ`;

    if (!compounds.length) {
      listEl.innerHTML = `<p class="kanji-compounds-empty">Chưa có từ ghép mẫu trong bộ từ cho chữ Kanji này.</p>`;
      return;
    }

    listEl.innerHTML = compounds.map((c, idx) => {
      const highlightedWord = [...String(c.word || "")].map((ch) =>
        ch === targetChar
          ? `<mark class="kanji-target-mark">${escapeHtml(ch)}</mark>`
          : escapeHtml(ch)
      ).join("");
      const saved = Boolean(c.inMyVocab);
      const lvChip = c.level >= 1 && c.level <= 5 ? `<span class="kanji-comp-lv is-n${c.level}">N${c.level}</span>` : "";
      return `
        <article class="kanji-compound-item">
          <div class="kanji-compound-main">
            <div class="kanji-compound-top">
              <strong class="kanji-compound-word" lang="ja">${highlightedWord}</strong>
              ${c.reading ? `<span class="kanji-compound-reading" lang="ja">${escapeHtml(c.reading)}</span>` : ""}
              ${lvChip}
            </div>
            ${c.hanViet ? `<span class="kanji-compound-hv">漢 ${escapeHtml(c.hanViet)}</span>` : ""}
            <p class="kanji-compound-vi">${escapeHtml(c.vietnamese || "")}</p>
          </div>
          <div class="kanji-compound-actions">
            <button type="button" class="word-mini-btn" data-kanji-speak="${escapeHtml(c.reading || c.word)}" title="Nghe phát âm">🔊</button>
            <button type="button" class="word-mini-btn kanji-save-comp-btn ${saved ? "is-saved" : ""}"
                    data-save-compound-idx="${idx}" ${saved ? "disabled" : ""}
                    title="${saved ? "Đã có trong sổ từ của bạn" : "Lưu từ này vào sổ từ vựng"}">
              ${saved ? "✓ Đã lưu" : "+ Sổ từ"}
            </button>
          </div>
        </article>
      `;
    }).join("");
  }

  function syncKanjiCompoundBookSelect() {
    const sel = $("#kanji-compound-book-select");
    if (!sel) return;
    const counts = new Map();
    (state.vocabularyBooks || []).forEach((b) => {
      const name = String(b?.name || "").trim();
      if (name) counts.set(name, Number(b.entryCount) || 0);
    });
    (state.vocabulary || []).forEach((e) => {
      const name = String(e?.setName || "Từ vựng của tôi").trim() || "Từ vựng của tôi";
      if (!counts.has(name)) counts.set(name, 1);
    });
    const books = [...counts.entries()];
    const prev = sel.value;
    if (books.length) {
      sel.innerHTML = books.map(([name, cnt]) =>
        `<option value="${escapeHtml(name)}">${escapeHtml(name)} (${cnt} từ)</option>`
      ).join("");
    } else {
      sel.innerHTML = `<option value="Từ vựng Kanji">Từ vựng Kanji (Sổ mới)</option>`;
    }
    const target = [prev, state.deckFilter, state.studyBook, books[0]?.[0], "Từ vựng Kanji"]
      .find((name) => name && [...sel.options].some((o) => o.value === name));
    if (target) sel.value = target;
  }
  window.syncKanjiCompoundBookSelect = syncKanjiCompoundBookSelect;

  async function saveCompoundToVocabBook(idx, button) {
    if (!state.authenticated) {
      showAuth();
      return;
    }
    const detail = kanjiState.detailCache.get(kanjiState.detailChar);
    const comp = detail?.compounds?.[idx];
    if (!comp) return;

    const targetBook = String($("#kanji-compound-book-select")?.value || state.deckFilter || state.studyBook || (state.vocabularyBooks?.[0]?.name) || "Từ vựng Kanji").trim();
    await withButtonLoading(button, "Đang lưu…", async () => {
      try {
        await api("/api/vocabulary", {
          method: "POST",
          body: JSON.stringify({
            setName: targetBook,
            japanese: comp.word,
            reading: comp.reading || "",
            hanViet: comp.hanViet || "",
            vietnamese: comp.vietnamese || "",
            example: ""
          })
        });
        comp.inMyVocab = true;
        button.textContent = "✓ Đã lưu";
        button.classList.add("is-saved");
        button.disabled = true;
        toast(`Đã lưu “${comp.word}” vào sổ “${targetBook}”.`, "success", 2800);
        if (typeof loadVocabulary === "function") loadVocabulary(true).catch(() => {});
      } catch (error) {
        if (String(error.message || "").toLowerCase().includes("trùng")) {
          comp.inMyVocab = true;
          button.textContent = "✓ Đã lưu";
          button.classList.add("is-saved");
          button.disabled = true;
        }
        toast(error.message || "Không thể lưu từ vào sổ.", "error");
      }
    });
  }

  /* ----- Official KanjiVG SVG Stroke-by-Stroke Animator ----- */
  function stopStrokeAnimation() {
    strokePlayer.playing = false;
    if (strokePlayer.rafId) {
      cancelAnimationFrame(strokePlayer.rafId);
      strokePlayer.rafId = null;
    }
    clearTimeout(strokePlayer.pauseTimerId);
    strokePlayer.pauseTimerId = null;
    syncStrokePlayButton();
  }

  function syncStrokePlayButton() {
    const btn = $("#kanji-svg-play");
    if (btn) btn.textContent = strokePlayer.playing ? "⏸ Dừng" : "▶ Phát";
  }

  function updateStrokeStepLabel() {
    const el = $("#kanji-svg-step-label");
    if (!el) return;
    const total = strokePlayer.paths.length;
    if (!total) {
      el.textContent = "KanjiVG";
      return;
    }
    const shown = Math.min(total, Math.max(0, strokePlayer.currentStroke));
    el.textContent = `Nét ${shown} / ${total}`;
  }

  function mountFallbackGlyphStage(ch) {
    stopStrokeAnimation();
    strokePlayer.paths = [];
    strokePlayer.numbers = [];
    strokePlayer.dotEl = null;
    const stage = $("#kanji-vg-stage");
    if (stage) stage.innerHTML = `<div class="kanji-vg-fallback" lang="ja">${escapeHtml(ch)}</div>`;
    updateStrokeStepLabel();
  }

  function mountKanjiVgPlayer(svgText) {
    stopStrokeAnimation();
    const stage = $("#kanji-vg-stage");
    if (!stage) return;

    const parser = new DOMParser();
    const doc = parser.parseFromString(svgText, "image/svg+xml");
    const srcSvg = doc.querySelector("svg");
    if (!srcSvg) {
      mountFallbackGlyphStage(kanjiState.detailChar);
      return;
    }

    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", srcSvg.getAttribute("viewBox") || "0 0 109 109");
    svg.setAttribute("class", "kanji-vg-svg");
    svg.setAttribute("aria-hidden", "true");

    const rawPaths = [...srcSvg.querySelectorAll("g[id^='kvg:StrokePaths'] path")];
    const fallbackPaths = rawPaths.length ? rawPaths : [...srcSvg.querySelectorAll("path[d]")];
    const rawNums = [...srcSvg.querySelectorAll("g[id^='kvg:StrokeNumbers'] text")];

    if (!fallbackPaths.length) {
      mountFallbackGlyphStage(kanjiState.detailChar);
      return;
    }

    const ghostGroup = document.createElementNS(ns, "g");
    ghostGroup.setAttribute("class", "kvg-ghost-layer");
    fallbackPaths.forEach((p) => {
      const gp = document.createElementNS(ns, "path");
      gp.setAttribute("d", p.getAttribute("d") || "");
      ghostGroup.appendChild(gp);
    });
    svg.appendChild(ghostGroup);

    const strokeGroup = document.createElementNS(ns, "g");
    strokeGroup.setAttribute("class", "kvg-stroke-layer");
    const animPaths = [];
    fallbackPaths.forEach((p) => {
      const ap = document.createElementNS(ns, "path");
      ap.setAttribute("d", p.getAttribute("d") || "");
      ap.setAttribute("class", "kvg-stroke-path");
      strokeGroup.appendChild(ap);
      animPaths.push(ap);
    });
    svg.appendChild(strokeGroup);

    const numGroup = document.createElementNS(ns, "g");
    numGroup.setAttribute("class", "kvg-number-layer");
    const numEls = [];
    rawNums.forEach((t) => {
      const nt = document.createElementNS(ns, "text");
      if (t.getAttribute("transform")) nt.setAttribute("transform", t.getAttribute("transform"));
      nt.textContent = (t.textContent || "").trim();
      nt.setAttribute("class", "kvg-stroke-num");
      numGroup.appendChild(nt);
      numEls.push(nt);
    });
    svg.appendChild(numGroup);

    const dot = document.createElementNS(ns, "circle");
    dot.setAttribute("r", "3.4");
    dot.setAttribute("class", "kvg-brush-dot");
    dot.style.opacity = "0";
    svg.appendChild(dot);

    stage.innerHTML = "";
    stage.appendChild(svg);

    animPaths.forEach((ap) => {
      let len = 120;
      try { len = Math.max(1, ap.getTotalLength()); } catch { /* ignore */ }
      ap.dataset.len = String(len);
      ap.style.strokeDasharray = `${len} ${len}`;
      ap.style.strokeDashoffset = String(len);
    });

    strokePlayer.paths = animPaths;
    strokePlayer.numbers = numEls;
    strokePlayer.dotEl = dot;
    strokePlayer.currentStroke = 0;

    if ($("#kanji-detail-strokes") && animPaths.length) {
      $("#kanji-detail-strokes").textContent = `${animPaths.length} nét`;
      $("#kanji-detail-strokes").hidden = false;
    }

    syncStrokeNumbersVisibility();
    replayStrokeAnimation();
  }

  function applyStaticStrokeCount(count) {
    const total = strokePlayer.paths.length;
    const clamped = Math.max(0, Math.min(total, count));
    strokePlayer.currentStroke = clamped;
    strokePlayer.paths.forEach((ap, idx) => {
      const len = Number(ap.dataset.len) || 120;
      ap.classList.remove("is-active-stroke");
      if (idx < clamped) {
        ap.style.strokeDashoffset = "0";
        ap.classList.add("is-drawn");
      } else {
        ap.style.strokeDashoffset = String(len);
        ap.classList.remove("is-drawn");
      }
    });
    strokePlayer.numbers.forEach((nt, idx) => {
      nt.classList.toggle("is-visible", strokePlayer.showNumbers && idx < clamped);
      nt.classList.remove("is-active-num");
    });
    if (strokePlayer.dotEl) strokePlayer.dotEl.style.opacity = "0";
    updateStrokeStepLabel();
  }

  function syncStrokeNumbersVisibility() {
    const btn = $("#kanji-svg-numbers");
    if (btn) {
      btn.classList.toggle("is-active", strokePlayer.showNumbers);
      btn.setAttribute("aria-pressed", String(strokePlayer.showNumbers));
    }
    strokePlayer.numbers.forEach((nt, idx) => {
      nt.classList.toggle("is-visible", strokePlayer.showNumbers && idx < strokePlayer.currentStroke);
    });
  }

  function replayStrokeAnimation() {
    stopStrokeAnimation();
    if (!strokePlayer.paths.length) return;
    applyStaticStrokeCount(0);
    strokePlayer.playing = true;
    syncStrokePlayButton();
    animateNextStroke(0);
  }

  function toggleStrokePlayPause() {
    if (!strokePlayer.paths.length) return;
    if (strokePlayer.playing) {
      stopStrokeAnimation();
      return;
    }
    if (strokePlayer.currentStroke >= strokePlayer.paths.length) {
      replayStrokeAnimation();
      return;
    }
    strokePlayer.playing = true;
    syncStrokePlayButton();
    animateNextStroke(strokePlayer.currentStroke);
  }

  function stepStroke(delta) {
    if (!strokePlayer.paths.length) return;
    stopStrokeAnimation();
    const target = Math.max(0, Math.min(strokePlayer.paths.length, strokePlayer.currentStroke + delta));
    applyStaticStrokeCount(target);
  }

  function animateNextStroke(index) {
    if (!strokePlayer.playing) return;
    if (index >= strokePlayer.paths.length) {
      strokePlayer.currentStroke = strokePlayer.paths.length;
      if (strokePlayer.dotEl) strokePlayer.dotEl.style.opacity = "0";
      strokePlayer.numbers.forEach((n) => n.classList.remove("is-active-num"));
      strokePlayer.paths.forEach((p) => p.classList.remove("is-active-stroke"));
      strokePlayer.playing = false;
      syncStrokePlayButton();
      updateStrokeStepLabel();
      return;
    }

    const ap = strokePlayer.paths[index];
    const len = Number(ap.dataset.len) || 100;
    const baseMs = Math.max(260, Math.min(820, len * 6.5));
    const duration = baseMs / (strokePlayer.speed || 1);

    strokePlayer.currentStroke = index + 1;
    updateStrokeStepLabel();
    ap.classList.add("is-active-stroke", "is-drawn");

    strokePlayer.numbers.forEach((n, idx) => {
      n.classList.toggle("is-active-num", strokePlayer.showNumbers && idx === index);
      if (strokePlayer.showNumbers && idx <= index) n.classList.add("is-visible");
    });

    const startedAt = performance.now();
    const tick = (now) => {
      if (!strokePlayer.playing) return;
      const t = Math.min(1, (now - startedAt) / duration);
      const eased = 1 - Math.pow(1 - t, 2.2);
      ap.style.strokeDashoffset = String(len * (1 - eased));

      if (strokePlayer.dotEl) {
        try {
          const pt = ap.getPointAtLength(len * eased);
          strokePlayer.dotEl.setAttribute("cx", pt.x.toFixed(1));
          strokePlayer.dotEl.setAttribute("cy", pt.y.toFixed(1));
          strokePlayer.dotEl.style.opacity = "1";
        } catch {
          strokePlayer.dotEl.style.opacity = "0";
        }
      }

      if (t < 1) {
        strokePlayer.rafId = requestAnimationFrame(tick);
      } else {
        ap.style.strokeDashoffset = "0";
        ap.classList.remove("is-active-stroke");
        if (strokePlayer.numbers[index]) strokePlayer.numbers[index].classList.remove("is-active-num");
        const gapMs = Math.round(170 / (strokePlayer.speed || 1));
        strokePlayer.pauseTimerId = setTimeout(() => animateNextStroke(index + 1), gapMs);
      }
    };
    strokePlayer.rafId = requestAnimationFrame(tick);
  }

  /* ----- Trace Practice Overlay inside Kanji Detail Modal ----- */
  function bindPracticeCanvas() {
    const canvas = $("#kanji-practice-canvas");
    if (!canvas || practicePad.bound) return;
    practicePad.bound = true;
    practicePad.canvas = canvas;
    practicePad.ctx = canvas.getContext("2d");

    const posOf = (e) => {
      const rect = canvas.getBoundingClientRect();
      return {
        x: ((e.clientX - rect.left) / rect.width) * canvas.width,
        y: ((e.clientY - rect.top) / rect.height) * canvas.height
      };
    };

    canvas.addEventListener("pointerdown", (e) => {
      if (!practicePad.active) return;
      if (e.pointerType === "mouse" && e.button !== 0) return;
      e.preventDefault();
      practicePad.drawing = true;
      practicePad.pointerId = e.pointerId;
      try { canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      const pt = posOf(e);
      const ctx = practicePad.ctx;
      const isDark = document.documentElement.getAttribute("data-theme") === "dark";
      ctx.strokeStyle = isDark ? "#93c5fd" : "#1e3a5f";
      ctx.lineWidth = 7;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(pt.x, pt.y);
      ctx.lineTo(pt.x + 0.1, pt.y + 0.1);
      ctx.stroke();
    });

    canvas.addEventListener("pointermove", (e) => {
      if (!practicePad.drawing || e.pointerId !== practicePad.pointerId) return;
      e.preventDefault();
      const pt = posOf(e);
      practicePad.ctx.lineTo(pt.x, pt.y);
      practicePad.ctx.stroke();
    });

    const stop = (e) => {
      if (!practicePad.drawing || e.pointerId !== practicePad.pointerId) return;
      practicePad.drawing = false;
      practicePad.strokesDrawn++;
      const claimBtn = $("#kanji-practice-claim");
      if (claimBtn) claimBtn.disabled = practicePad.strokesDrawn < 1;
      try { canvas.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    };
    canvas.addEventListener("pointerup", stop);
    canvas.addEventListener("pointercancel", stop);
  }

  async function claimKanjiPracticeReward() {
    if (!state.authenticated || !kanjiState.detailChar) return;
    const btn = $("#kanji-practice-claim");
    await withButtonLoading(btn, "Đang cộng điểm…", async () => {
      try {
        const res = await api("/api/kanji/practice-reward", {
          method: "POST",
          body: JSON.stringify({
            kanji: kanjiState.detailChar,
            strokesDrawn: Math.max(1, practicePad.strokesDrawn)
          })
        });
        if (Number(res?.pointsEarned) > 0) {
          if (typeof res.pointsBalance === "number") {
            window.kotobaSyncPointsBalance?.(res.pointsBalance);
          }
          window.markRewardsDirty?.();
          window.refreshDashboardStats?.({ triggerCelebration: true });
          toast(`🪙 +${res.pointsEarned} xu · ${res.breakdown || "Hoàn thành tập viết Kanji!"} (còn ${res.remainingToday} lượt/ngày)`, "reward", 3600);
        } else {
          toast(res?.breakdown || "Bạn đã nhận điểm tập viết chữ này hôm nay.", "info", 3000);
        }
      } catch (error) {
        toast(error.message || "Không thể cộng điểm luyện viết.", "error");
      }
    });
  }

  function setPracticeMode(enabled) {
    bindPracticeCanvas();
    practicePad.active = Boolean(enabled);
    const canvas = $("#kanji-practice-canvas");
    const toggleBtn = $("#kanji-practice-toggle");
    const clearBtn = $("#kanji-practice-clear");
    const claimBtn = $("#kanji-practice-claim");
    const wrap = $("#kanji-stroke-canvas-wrap");
    if (canvas) canvas.hidden = !practicePad.active;
    if (clearBtn) clearBtn.hidden = !practicePad.active;
    if (claimBtn) {
      claimBtn.hidden = !practicePad.active;
      claimBtn.disabled = practicePad.strokesDrawn < 1;
    }
    if (wrap) wrap.classList.toggle("is-practicing", practicePad.active);
    if (toggleBtn) {
      toggleBtn.classList.toggle("is-active", practicePad.active);
      toggleBtn.setAttribute("aria-pressed", String(practicePad.active));
      toggleBtn.textContent = practicePad.active ? "✓ Đang tập viết (tắt)" : "✍ Tập viết thử trên khung";
    }
    if (practicePad.active) {
      stopStrokeAnimation();
      applyStaticStrokeCount(0);
    }
  }

  function clearPracticeCanvas() {
    practicePad.strokesDrawn = 0;
    const claimBtn = $("#kanji-practice-claim");
    if (claimBtn) claimBtn.disabled = true;
    if (practicePad.ctx && practicePad.canvas) {
      practicePad.ctx.clearRect(0, 0, practicePad.canvas.width, practicePad.canvas.height);
    }
  }

  /* =====================================================================
     MAZII-STYLE HANDWRITING RECOGNITION PAD (PC MOUSE + IPAD / MOBILE TOUCH)
     ===================================================================== */
  function bindHandwritingPad() {
    const canvas = $("#kanji-draw-canvas");
    if (!canvas || drawPad.bound) return;
    drawPad.bound = true;
    drawPad.canvas = canvas;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const size = drawPad.logicalSize;
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);
    const ctx = canvas.getContext("2d");
    ctx.scale(dpr, dpr);
    drawPad.ctx = ctx;

    const getPoint = (e) => {
      const rect = canvas.getBoundingClientRect();
      return {
        x: Math.max(0, Math.min(size, ((e.clientX - rect.left) / rect.width) * size)),
        y: Math.max(0, Math.min(size, ((e.clientY - rect.top) / rect.height) * size))
      };
    };

    canvas.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      e.preventDefault();
      drawPad.drawing = true;
      drawPad.pointerId = e.pointerId;
      try { canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      if (!drawPad.strokes.length) drawPad.startedAt = performance.now();

      const pt = getPoint(e);
      const t = Math.max(0, Math.round(performance.now() - drawPad.startedAt));
      drawPad.currentStroke = { xs: [pt.x], ys: [pt.y], ts: [t] };
      drawPad.strokes.push(drawPad.currentStroke);
      redrawHandwritingCanvas();
      updateDrawPadControls();
    });

    canvas.addEventListener("pointermove", (e) => {
      if (!drawPad.drawing || e.pointerId !== drawPad.pointerId || !drawPad.currentStroke) return;
      e.preventDefault();
      const pt = getPoint(e);
      const st = drawPad.currentStroke;
      const lastX = st.xs[st.xs.length - 1];
      const lastY = st.ys[st.ys.length - 1];
      if (Math.hypot(pt.x - lastX, pt.y - lastY) < 2.2) return;
      st.xs.push(pt.x);
      st.ys.push(pt.y);
      st.ts.push(Math.max(0, Math.round(performance.now() - drawPad.startedAt)));
      redrawHandwritingCanvas();
    });

    const finishStroke = (e) => {
      if (!drawPad.drawing || e.pointerId !== drawPad.pointerId) return;
      drawPad.drawing = false;
      drawPad.currentStroke = null;
      try { canvas.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
      scheduleHandwritingRecognize();
    };

    canvas.addEventListener("pointerup", finishStroke);
    canvas.addEventListener("pointercancel", finishStroke);
  }

  function redrawHandwritingCanvas() {
    const ctx = drawPad.ctx;
    if (!ctx) return;
    const size = drawPad.logicalSize;
    const isDark = document.documentElement.getAttribute("data-theme") === "dark";
    const drawColor = isDark ? "#f8fafc" : "#171c26";
    ctx.clearRect(0, 0, size, size);
    ctx.strokeStyle = drawColor;
    ctx.fillStyle = drawColor;
    ctx.lineWidth = 6.5;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    for (const st of drawPad.strokes) {
      if (!st.xs.length) continue;
      if (st.xs.length === 1) {
        ctx.beginPath();
        ctx.arc(st.xs[0], st.ys[0], 3.2, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      ctx.beginPath();
      ctx.moveTo(st.xs[0], st.ys[0]);
      for (let i = 1; i < st.xs.length - 1; i++) {
        const midX = (st.xs[i] + st.xs[i + 1]) / 2;
        const midY = (st.ys[i] + st.ys[i + 1]) / 2;
        ctx.quadraticCurveTo(st.xs[i], st.ys[i], midX, midY);
      }
      const last = st.xs.length - 1;
      ctx.lineTo(st.xs[last], st.ys[last]);
      ctx.stroke();
    }
  }

  function updateDrawPadControls() {
    const count = drawPad.strokes.length;
    if ($("#kanji-draw-undo")) $("#kanji-draw-undo").disabled = count === 0;
    if ($("#kanji-draw-stroke-count")) $("#kanji-draw-stroke-count").textContent = `${count} nét`;
  }

  function clearHandwritingPad() {
    clearTimeout(drawPad.recognizeTimer);
    drawPad.recognizeSeq++;
    drawPad.strokes = [];
    drawPad.currentStroke = null;
    redrawHandwritingCanvas();
    updateDrawPadControls();
    const list = $("#kanji-draw-candidates");
    if (list) list.innerHTML = `<p class="kanji-draw-empty">Hãy vẽ chữ Kanji vào ô bên trái để nhận diện tức thì…</p>`;
    if ($("#kanji-draw-engine-pill")) $("#kanji-draw-engine-pill").textContent = "Sẵn sàng";
  }

  function undoHandwritingStroke() {
    if (!drawPad.strokes.length) return;
    drawPad.strokes.pop();
    redrawHandwritingCanvas();
    updateDrawPadControls();
    if (!drawPad.strokes.length) clearHandwritingPad();
    else scheduleHandwritingRecognize();
  }

  window.addEventListener("kotoba:theme-change", () => {
    redrawHandwritingCanvas();
  });

  function scheduleHandwritingRecognize() {
    clearTimeout(drawPad.recognizeTimer);
    drawPad.recognizeTimer = setTimeout(runHandwritingRecognize, 180);
  }

  function loadExternalScriptOnce(src) {
    return new Promise((resolve, reject) => {
      if (document.querySelector(`script[src="${src}"]`)) {
        resolve();
        return;
      }
      const s = document.createElement("script");
      s.src = src;
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error("Không tải được thư viện KanjiCanvas offline."));
      document.head.appendChild(s);
    });
  }

  async function ensureOfflineKanjiCanvasLoaded() {
    if (window.KanjiCanvas && Array.isArray(window.KanjiCanvas.refPatterns) && window.KanjiCanvas.refPatterns.length) {
      return true;
    }
    if (!kanjiState.offlineEnginePromise) {
      kanjiState.offlineEnginePromise = (async () => {
        await loadExternalScriptOnce(KANJICANVAS_SCRIPT_URL);
        await loadExternalScriptOnce(KANJICANVAS_PATTERNS_URL);
        return Boolean(window.KanjiCanvas);
      })().catch(() => {
        kanjiState.offlineEnginePromise = null;
        return false;
      });
    }
    return kanjiState.offlineEnginePromise;
  }

  async function recognizeWithOfflineKanjiCanvas(strokes) {
    const ok = await ensureOfflineKanjiCanvasLoaded();
    if (!ok || !window.KanjiCanvas || typeof window.KanjiCanvas.recognize !== "function") return [];
    try {
      const id = "kanji-draw-canvas";
      const patterns = strokes.map((st) => st.xs.map((x, idx) => [x, st.ys[idx]]));
      window.KanjiCanvas[`recordedPattern_${id}`] = patterns;
      const raw = window.KanjiCanvas.recognize(id);
      const chars = String(raw || "").trim().split(/\s+/).filter(Boolean);
      return chars.slice(0, 12).map((ch) => {
        const cat = kanjiState.byChar.get(ch);
        return { kanji: ch, hanViet: cat?.hv || "", level: cat?.lv || 0, inCatalog: Boolean(cat) };
      });
    } catch {
      return [];
    }
  }

  async function runHandwritingRecognize() {
    if (!drawPad.strokes.length) return;
    const seq = ++drawPad.recognizeSeq;
    const pill = $("#kanji-draw-engine-pill");
    if (pill) pill.textContent = "Đang nhận diện…";

    const strokesPayload = drawPad.strokes.map((st) => [st.xs, st.ys, st.ts]);
    let candidates = [];
    let engineLabel = "Google IME (Mazii)";

    try {
      const res = await api("/api/kanji/recognize", {
        method: "POST",
        background: true,
        body: JSON.stringify({
          width: drawPad.logicalSize,
          height: drawPad.logicalSize,
          strokes: strokesPayload
        })
      });
      if (seq !== drawPad.recognizeSeq) return;
      if (Array.isArray(res?.candidates) && res.candidates.length) candidates = res.candidates;
    } catch { /* fallback */ }

    if (seq !== drawPad.recognizeSeq) return;

    if (!candidates.length) {
      if (pill) pill.textContent = "Đang tải KanjiCanvas…";
      candidates = await recognizeWithOfflineKanjiCanvas(drawPad.strokes);
      if (seq !== drawPad.recognizeSeq) return;
      engineLabel = candidates.length ? "KanjiCanvas (Offline)" : "Chưa khớp";
    }

    if (pill) pill.textContent = engineLabel;
    renderDrawCandidates(candidates);
  }

  function renderDrawCandidates(candidates) {
    const list = $("#kanji-draw-candidates");
    if (!list) return;
    if (!candidates.length) {
      list.innerHTML = `<p class="kanji-draw-empty">Chưa nhận diện được chữ khớp. Hãy vẽ rõ nét hơn hoặc thử xóa vẽ lại.</p>`;
      return;
    }
    list.innerHTML = candidates.map((c) => {
      const ch = c.kanji;
      const local = kanjiState.byChar.get(ch);
      const hv = c.hanViet || local?.hv || "";
      const lv = Number(c.level || local?.lv || 0);
      return `
        <button type="button" class="kanji-cand-chip ${lv ? `is-n${lv}` : ""}" data-pick-drawn-kanji="${escapeHtml(ch)}" role="listitem">
          <strong lang="ja">${escapeHtml(ch)}</strong>
          <span>${escapeHtml(hv || "Xem")}</span>
          ${lv ? `<small>N${lv}</small>` : ""}
        </button>
      `;
    }).join("");
  }

  function toggleHandwritingPanel(forceState) {
    const panel = $("#kanji-draw-panel");
    const btn = $("#kanji-draw-toggle");
    if (!panel || !btn) return;
    const nextOpen = typeof forceState === "boolean" ? forceState : panel.hidden;
    panel.hidden = !nextOpen;
    btn.classList.toggle("is-active", nextOpen);
    btn.setAttribute("aria-expanded", String(nextOpen));
    if (nextOpen) bindHandwritingPad();
  }


  Object.assign(K, {
    openKanjiDetail,
    closeKanjiDetail,
    navigateKanjiDetail,
    prefetchKanjiAssets,
    prefetchNeighborKanji,
    toggleHandwritingPanel,
    syncKanjiCompoundBookSelect,
    saveCompoundToVocabBook,
    stopStrokeAnimation,
    toggleStrokePlayPause,
    replayStrokeAnimation,
    stepStroke,
    syncStrokeNumbersVisibility,
    setPracticeMode,
    clearPracticeCanvas,
    claimKanjiPracticeReward,
    clearHandwritingPad,
    undoHandwritingStroke
  });
  window.openKanjiDetail = openKanjiDetail;
})();
