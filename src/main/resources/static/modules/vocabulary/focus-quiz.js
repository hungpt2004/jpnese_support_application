/* =====================================================================
   KOTOBA FOCUS QUIZ & RESULT OVERLAY (Quizlet / Mazii Focus Style)
   Used by:
   1) Flashcard Cumulative 10-Word Checkpoint (10 -> 20 -> 30 -> ...)
   2) Study Studio "Kiểm tra (Test)"
   ===================================================================== */
(function () {
  "use strict";

  const FURIGANA_PREF_KEY = "kotoba_focus_quiz_furigana_v1";

  const fqState = {
    open: false,
    title: "Kiểm tra từ vựng",
    bookName: "",
    mode: "quiz", // "checkpoint" | "test" | "retry"
    questions: [], // [{ id, type, entry, options:[{id,label}], isTrue, shownMeaning }]
    index: 0,
    answers: {}, // qId -> { value, correct, pointsEarned, reason, answered }
    pointsThisRun: 0,
    correctCount: 0,
    newlyMasteredCount: 0,
    furiganaOn: (() => {
      try { return localStorage.getItem(FURIGANA_PREF_KEY) !== "0"; } catch { return true; }
    })(),
    soundOn: true,
    showResult: false,
    loadingVerdict: false,
    dictPopupWord: "",
    onAnswer: null,
    onComplete: null,
    onRetryWrong: null,
    onContinueStudy: null,
    onReviewUnlearned: null,
    onClose: null,
    getBookStats: null,
    bound: false,
    advanceTimer: null
  };

  function el(sel) {
    return document.querySelector(sel);
  }

  function escapeStr(s) {
    if (typeof escapeHtml === "function") return escapeHtml(s);
    return String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function speakEntryWord(entry, rate = 0.95) {
    if (!entry) return;
    const text = entry.japanese || entry.reading || "";
    if (!text) return;
    if (typeof window.kotobaSpeakWithRate === "function") {
      window.kotobaSpeakWithRate(text, rate);
    } else if (typeof speakJapaneseText === "function") {
      speakJapaneseText(text);
    }
  }

  function normalizeKana(raw) {
    if (typeof window.kotobaNormalizeHira === "function") return window.kotobaNormalizeHira(raw);
    return String(raw || "")
      .replace(/[\u30a1-\u30f6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
      .replace(/[\s\u3000・~〜～()（）\-]/g, "")
      .trim()
      .toLowerCase();
  }

  function evaluateAnswerLocal(q, rawAns) {
    const a = String(rawAns || "").trim();
    if (!a) return { correct: false, reason: "" };
    const e = q.entry || {};
    if (q.type === "mcq") {
      return { correct: a === String(e.id), reason: "" };
    }
    if (q.type === "tf") {
      return { correct: a === String(q.isTrue), reason: "" };
    }
    if (q.type === "kh") {
      if (q.options && q.options.length) {
        return { correct: a === String(q.correctValue || e.reading || e.japanese), reason: "" };
      }
      const target = e.reading || e.japanese || "";
      return { correct: normalizeKana(a) === normalizeKana(target), reason: "" };
    }
    if (q.type === "dictation") {
      const norm = normalizeKana(a);
      const ok = norm === normalizeKana(e.japanese) || Boolean(e.reading && norm === normalizeKana(e.reading));
      return { correct: ok, reason: "" };
    }
    if (q.type === "write") {
      if (typeof window.kotobaEvaluateMeaning === "function") {
        const ev = window.kotobaEvaluateMeaning(e.vietnamese || "", a);
        return { correct: Boolean(ev.matched), reason: ev.reason || "" };
      }
      const expected = String(e.vietnamese || "").trim().toLowerCase();
      return { correct: Boolean(expected && expected.includes(a.toLowerCase())), reason: "" };
    }
    return { correct: false, reason: "" };
  }

  function buildMcqOptionsForEntry(entry, pool) {
    const others = (typeof shuffled === "function" ? shuffled : (arr) => [...arr])(
      (pool || []).filter((x) => x && String(x.id) !== String(entry.id) && (x.vietnamese || x.reading || x.japanese))
    );
    const picked = [entry, ...others.slice(0, 3)];
    const randomized = typeof shuffled === "function" ? shuffled(picked) : picked;
    return randomized.map((x) => ({
      id: String(x.id),
      label: x.vietnamese || x.reading || x.japanese || "—"
    }));
  }

  function buildKanjiHiraOptionsForEntry(entry, pool) {
    const target = (entry.reading || entry.japanese || "").trim();
    const targetNorm = normalizeKana(target);
    const seen = new Set([targetNorm]);
    const distractors = [];
    const others = (typeof shuffled === "function" ? shuffled : (arr) => [...arr])(
      (pool || []).filter((x) => x && String(x.id) !== String(entry.id))
    );
    for (const item of others) {
      const r = (item.reading || "").trim();
      const rn = normalizeKana(r);
      if (r && rn && !seen.has(rn)) {
        seen.add(rn);
        distractors.push(r);
        if (distractors.length >= 3) break;
      }
    }
    const swapPairs = [["う", "く"], ["き", "ぎ"], ["し", "じ"], ["つ", "づ"], ["は", "ば"], ["か", "が"], ["ん", "う"], ["い", "え"]];
    for (const [a, b] of swapPairs) {
      if (distractors.length >= 3) break;
      let cand = "";
      if (target.includes(a)) cand = target.replace(a, b);
      else if (target.includes(b)) cand = target.replace(b, a);
      else cand = target + "う";
      const cn = normalizeKana(cand);
      if (cand && cn && !seen.has(cn)) {
        seen.add(cn);
        distractors.push(cand);
      }
    }
    const opts = typeof shuffled === "function" ? shuffled([target, ...distractors.slice(0, 3)]) : [target, ...distractors.slice(0, 3)];
    return opts.map((r) => ({ id: r, label: r }));
  }

  function ensureModalOnBody({ restoreToBody = false } = {}) {
    const backdrop = el("#focus-quiz-overlay");
    if (!backdrop) return null;
    if (typeof window.kotobaMountInOverlayHost === "function") {
      return window.kotobaMountInOverlayHost(backdrop, { restoreToBody });
    }
    const fsHost = restoreToBody ? null : (document.fullscreenElement || document.webkitFullscreenElement || null);
    const host = (fsHost && fsHost !== backdrop) ? fsHost : document.body;
    if (host && backdrop.parentElement !== host) {
      host.appendChild(backdrop);
    }
    return backdrop;
  }

  function bindEventsOnce() {
    if (fqState.bound) return;
    fqState.bound = true;

    const syncFullscreenHost = () => {
      if (fqState.open) ensureModalOnBody();
    };
    document.addEventListener("fullscreenchange", syncFullscreenHost);
    document.addEventListener("webkitfullscreenchange", syncFullscreenHost);

    document.addEventListener("click", (event) => {
      if (!fqState.open) return;

      if (event.target.closest("#fq-close-btn")) {
        closeFocusQuiz();
        return;
      }

      if (event.target.closest("#fq-sound-toggle")) {
        fqState.soundOn = !fqState.soundOn;
        renderQuestionOrResult();
        return;
      }

      if (event.target.closest("#fq-furigana-toggle")) {
        fqState.furiganaOn = !fqState.furiganaOn;
        try { localStorage.setItem(FURIGANA_PREF_KEY, fqState.furiganaOn ? "1" : "0"); } catch {}
        renderQuestionOrResult();
        return;
      }

      const optBtn = event.target.closest("[data-fq-opt]");
      if (optBtn && !fqState.showResult) {
        submitOptionAnswer(optBtn.dataset.fqOpt);
        return;
      }

      if (event.target.closest("#fq-speak-btn")) {
        const q = fqState.questions[fqState.index];
        if (q?.entry) speakEntryWord(q.entry, 0.95);
        return;
      }

      if (event.target.closest("#fq-dict-btn")) {
        const q = fqState.questions[fqState.index];
        if (q?.entry) lookupWordInline(q.entry);
        return;
      }

      if (event.target.closest("#fq-dict-close")) {
        const box = el("#fq-dict-drawer");
        if (box) box.hidden = true;
        return;
      }

      if (event.target.closest("#fq-prev-btn")) {
        if (fqState.index > 0) {
          clearTimeout(fqState.advanceTimer);
          fqState.index--;
          renderQuestionOrResult();
        }
        return;
      }

      if (event.target.closest("#fq-next-btn")) {
        advanceToNextOrFinish();
        return;
      }

      if (event.target.closest("#fq-res-retry-wrong")) {
        const wrongQuestions = fqState.questions.filter((q) => !fqState.answers[q.id]?.correct);
        if (!wrongQuestions.length) return;
        if (typeof fqState.onRetryWrong === "function") {
          fqState.onRetryWrong(wrongQuestions.map((q) => q.entry));
        } else {
          openFocusQuiz({
            title: `Làm lại ${wrongQuestions.length} từ chưa nhớ`,
            bookName: fqState.bookName,
            mode: "retry",
            entries: wrongQuestions.map((q) => q.entry),
            pool: fqState.questions.map((q) => q.entry),
            onAnswer: fqState.onAnswer,
            onContinueStudy: fqState.onContinueStudy,
            onReviewUnlearned: fqState.onReviewUnlearned,
            getBookStats: fqState.getBookStats
          });
        }
        return;
      }

      if (event.target.closest("#fq-res-start-study")) {
        const cb = fqState.onContinueStudy;
        closeFocusQuiz({ skipOnClose: true });
        if (typeof cb === "function") cb();
        return;
      }

      if (event.target.closest("#fq-res-review-unlearned")) {
        const cb = fqState.onReviewUnlearned;
        closeFocusQuiz({ skipOnClose: true });
        if (typeof cb === "function") cb();
        return;
      }
    });

    document.addEventListener("submit", (event) => {
      if (!fqState.open || fqState.showResult) return;
      if (event.target?.id === "fq-type-form") {
        event.preventDefault();
        const input = el("#fq-type-input");
        if (input) submitTypedAnswer(input.value);
      }
    });

    document.addEventListener("keydown", (event) => {
      if (!fqState.open) return;
      const overlay = el("#focus-quiz-overlay");
      if (!overlay || overlay.hidden) return;
      if (event.key === "Escape") {
        event.preventDefault();
        closeFocusQuiz();
        return;
      }
      if (fqState.showResult) return;
      const active = document.activeElement;
      if (active && ["INPUT", "TEXTAREA", "SELECT"].includes(active.tagName)) return;

      const q = fqState.questions[fqState.index];
      if (!q) return;
      const ans = fqState.answers[q.id];
      if (!ans?.answered && q.options && ["1", "2", "3", "4"].includes(event.key)) {
        const idx = Number(event.key) - 1;
        if (q.options[idx]) {
          event.preventDefault();
          submitOptionAnswer(q.options[idx].id);
        }
      } else if (ans?.answered && (event.key === "Enter" || event.key === "ArrowRight")) {
        event.preventDefault();
        advanceToNextOrFinish();
      } else if (event.key === "ArrowLeft" && fqState.index > 0) {
        event.preventDefault();
        fqState.index--;
        renderQuestionOrResult();
      }
    });
  }

  function submitOptionAnswer(value) {
    const q = fqState.questions[fqState.index];
    if (!q || fqState.answers[q.id]?.answered) return;
    const verdict = evaluateAnswerLocal(q, value);
    finalizeQuestionAnswer(q, value, verdict.correct, verdict.reason);
  }

  async function submitTypedAnswer(rawValue) {
    const q = fqState.questions[fqState.index];
    if (!q || fqState.answers[q.id]?.answered || fqState.loadingVerdict) return;
    const trimmed = String(rawValue || "").trim();
    if (!trimmed) return;

    const local = evaluateAnswerLocal(q, trimmed);
    let ok = local.correct;
    let reason = local.reason;

    if (!ok && q.type === "write" && typeof window.kotobaVerifyMeaningWithAi === "function") {
      fqState.loadingVerdict = true;
      renderQuestionOrResult();
      try {
        const aiVerdict = await window.kotobaVerifyMeaningWithAi(q.entry, trimmed);
        if (aiVerdict?.correct) {
          ok = true;
          reason = aiVerdict.reason || "Gần nghĩa được chấp nhận";
        }
      } catch {
        // fallback to local check
      } finally {
        fqState.loadingVerdict = false;
      }
    }
    finalizeQuestionAnswer(q, trimmed, ok, reason);
  }

  function finalizeQuestionAnswer(q, value, ok, reason) {
    const prevStatus = String(q.entry?.masteryStatus || "UNLEARNED").toUpperCase();
    const pts = ok ? 5 : 0;
    if (ok) {
      fqState.correctCount++;
      fqState.pointsThisRun += pts;
      if (prevStatus !== "MASTERED") fqState.newlyMasteredCount++;
    }
    fqState.answers[q.id] = {
      value: String(value),
      correct: Boolean(ok),
      pointsEarned: pts,
      reason: reason || "",
      answered: true
    };
    if (fqState.soundOn) {
      window.kotobaSound?.playQuizOutcome?.(ok, ok ? fqState.correctCount : 0);
    }

    if (typeof fqState.onAnswer === "function") {
      try {
        fqState.onAnswer({
          question: q,
          entry: q.entry,
          isCorrect: Boolean(ok),
          pointsEarned: pts,
          mode: fqState.mode
        });
      } catch { /* ignore */ }
    }

    if (ok && typeof window.recordVocabReward === "function" && q.entry?.id) {
      window.recordVocabReward({
        entryId: q.entry.id,
        gameMode: fqState.mode === "checkpoint" ? "flashcard-checkpoint" : "quizlet-test",
        combo: fqState.correctCount
      }).then((res) => {
        if (!res || typeof res.awardedPoints !== "number") return;
        const ansObj = fqState.answers[q.id];
        if (!ansObj) return;
        const diff = res.awardedPoints - (Number(ansObj.pointsEarned) || 0);
        if (diff !== 0) {
          ansObj.pointsEarned = res.awardedPoints;
          fqState.pointsThisRun = Math.max(0, fqState.pointsThisRun + diff);
          const coinEl = el("#fq-coin-pill") || el("#fq-flame-pill");
          if (coinEl) coinEl.textContent = `🪙 ${fqState.pointsThisRun.toLocaleString("vi-VN")} xu`;
          if (!fqState.showResult && fqState.questions[fqState.index]?.id === q.id) {
            renderQuestionOrResult();
          }
        }
        if (fqState.showResult && typeof res.pointsBalance === "number" && el("#fq-res-total-points")) {
          el("#fq-res-total-points").textContent = `${Number(res.pointsBalance).toLocaleString("vi-VN")} xu`;
        }
      }).catch(() => {});
    }

    renderQuestionOrResult();
  }

  function advanceToNextOrFinish() {
    clearTimeout(fqState.advanceTimer);
    const q = fqState.questions[fqState.index];
    if (!q || !fqState.answers[q.id]?.answered) return;
    if (fqState.index + 1 < fqState.questions.length) {
      fqState.index++;
      const dictBox = el("#fq-dict-drawer");
      if (dictBox) dictBox.hidden = true;
      renderQuestionOrResult();
    } else {
      showResultScreen();
    }
  }

  async function lookupWordInline(entry) {
    const drawer = el("#fq-dict-drawer");
    if (!drawer) return;
    const word = String(entry.japanese || entry.reading || "").trim();
    drawer.hidden = false;
    drawer.innerHTML = `<div class="fq-dict-loading"><span class="ui-spinner" aria-hidden="true"></span> Đang tra từ “${escapeStr(word)}”…</div>`;
    try {
      const res = await api(`/api/dictionary?word=${encodeURIComponent(word)}&quick=false`, {
        background: true,
        timeoutMs: 8000
      });
      if (!res || !res.found) {
        drawer.innerHTML = `
          <div class="fq-dict-head"><strong>${escapeStr(word)}</strong><button type="button" id="fq-dict-close" aria-label="Đóng">×</button></div>
          <p class="fq-dict-body">${escapeStr(entry.vietnamese || "Chưa có dữ liệu từ điển cho từ này.")}</p>`;
        return;
      }
      const defs = [];
      if (res.meaningVi) defs.push(res.meaningVi);
      if (res.meaning) defs.push(res.meaning);
      const hv = res.hanViet && res.hanViet !== "—" ? ` · Hán Việt: ${res.hanViet}` : "";
      drawer.innerHTML = `
        <div class="fq-dict-head">
          <div>
            <strong lang="ja">${escapeStr(res.word || word)}</strong>
            ${res.reading ? `<small lang="ja">(${escapeStr(res.reading)})</small>` : ""}
            ${hv ? `<span class="fq-dict-hv">${escapeStr(hv)}</span>` : ""}
          </div>
          <button type="button" id="fq-dict-close" aria-label="Đóng">×</button>
        </div>
        <p class="fq-dict-body">${escapeStr(defs.join(" — ") || entry.vietnamese || "")}</p>
        ${res.exampleJa ? `<p class="fq-dict-ex" lang="ja">${escapeStr(res.exampleJa)}${res.exampleVi ? ` <small>(${escapeStr(res.exampleVi)})</small>` : ""}</p>` : ""}`;
    } catch {
      drawer.innerHTML = `
        <div class="fq-dict-head"><strong>${escapeStr(word)}</strong><button type="button" id="fq-dict-close" aria-label="Đóng">×</button></div>
        <p class="fq-dict-body">${escapeStr(entry.vietnamese || "Không tra được từ điển lúc này.")}</p>`;
    }
  }

  async function hydrateLeaderboardSnippet(pointsEarned) {
    const host = el("#fq-res-leaderboard");
    if (!host) return;
    if (!state?.authenticated) {
      host.hidden = true;
      return;
    }
    try {
      const data = await api("/api/leaderboard?category=xp&limit=10", {
        background: true,
        timeoutMs: 15000
      });
      const leaders = Array.isArray(data?.leaders) ? data.leaders : [];
      const me = data?.currentUser || leaders.find((x) => x.isCurrentUser);
      const myRank = Number(me?.rank || 0);
      const myXp = Number(me?.xp ?? me?.points ?? 0);
      const myName = me?.displayName || state?.name || "Bạn";

      const idx = leaders.findIndex((x) => x.isCurrentUser || Number(x.rank) === myRank);
      const above = idx > 0 ? leaders[idx - 1] : (leaders.length && myRank > 1 ? leaders[leaders.length - 1] : null);
      const shownRows = [];
      if (above && !above.isCurrentUser) shownRows.push(above);
      if (me) shownRows.push({ ...me, isCurrentUser: true, rank: myRank, displayName: myName, xp: myXp });
      else if (leaders[0]) shownRows.push(leaders[0]);

      const gap = above ? Math.max(1, Number(above.xp ?? above.points ?? 0) - myXp + 1) : 0;
      const gapText = above && myRank > 1
        ? `Còn <b>${gap.toLocaleString("vi-VN")} XP</b> nữa là vượt ${escapeStr(above.displayName || "hạng trên")}.`
        : "🏆 Bạn đang giữ vị trí dẫn đầu bảng xếp hạng!";

      const balance = Number(me?.pointsBalance ?? (Number(el("#topbar-points-value")?.textContent) || 0));
      if (el("#fq-res-total-points") && balance > 0) {
        el("#fq-res-total-points").textContent = `${balance.toLocaleString("vi-VN")} xu`;
      }

      host.hidden = false;
      host.innerHTML = `
        <div class="fq-lb-head">
          <span>🏆 Xếp hạng hôm nay · ${escapeStr(fqState.bookName || "Học tập")}</span>
          <b>→ #${myRank || "—"}</b>
        </div>
        <div class="fq-lb-rows">
          ${shownRows.map((row) => {
            const val = Number(row.xp ?? row.points ?? pointsEarned ?? 0);
            const initial = String(row.displayName || "K").trim().charAt(0).toUpperCase();
            return `
              <div class="fq-lb-row ${row.isCurrentUser ? "is-me" : ""}">
                <span class="fq-lb-rank">${row.rank || "—"}</span>
                <span class="fq-lb-avatar">${escapeStr(initial)}</span>
                <strong class="fq-lb-name">${escapeStr(row.displayName || "Học viên")}${row.isCurrentUser ? " (bạn)" : ""}</strong>
                <span class="fq-lb-score">${val.toLocaleString("vi-VN")} XP</span>
              </div>`;
          }).join("")}
        </div>
        <p class="fq-lb-gap">${gapText}</p>`;
    } catch {
      host.hidden = true;
    }
  }

  function showResultScreen() {
    fqState.showResult = true;
    const total = fqState.questions.length;
    const correct = fqState.correctCount;
    const wrongCount = Math.max(0, total - correct);
    const totalBalance = Number(String(el("#topbar-points-value")?.textContent || "0").replace(/[^\d]/g, "")) || 0;

    if (typeof fqState.onComplete === "function") {
      try {
        fqState.onComplete({
          questions: fqState.questions,
          answers: fqState.answers,
          correctCount: correct,
          totalCount: total,
          pointsEarned: fqState.pointsThisRun,
          mode: fqState.mode
        });
      } catch { /* ignore */ }
    }

    window.kotobaSound?.play?.(total > 0 && correct / total >= 0.6 ? "victory" : "wrong");

    if (typeof recordGameSessionBonus === "function" && total > 0) {
      recordGameSessionBonus({
        gameMode: fqState.mode === "checkpoint" ? "flashcard-checkpoint" : "quizlet-test",
        correctCount: correct,
        totalCount: total
      }).then((res) => {
        if (typeof res?.awardedPoints === "number" && res.awardedPoints > 0) {
          fqState.pointsThisRun += res.awardedPoints;
          if (el("#fq-res-earned-big")) {
            el("#fq-res-earned-big").innerHTML = `+${fqState.pointsThisRun.toLocaleString("vi-VN")} <span aria-hidden="true">🪙</span>`;
          }
          if (el("#fq-res-earned-sub")) {
            el("#fq-res-earned-sub").textContent = `+${fqState.pointsThisRun.toLocaleString("vi-VN")} xu`;
          }
        }
        if (typeof res?.pointsBalance === "number" && el("#fq-res-total-points")) {
          el("#fq-res-total-points").textContent = `${Number(res.pointsBalance).toLocaleString("vi-VN")} xu`;
        }
        window.refreshDashboardStats?.({ triggerCelebration: true });
      }).catch(() => {});
    }

    const qStage = el("#fq-question-stage");
    const rStage = el("#fq-result-stage");
    const footer = el("#fq-footer-dock");
    if (qStage) qStage.hidden = true;
    if (footer) footer.hidden = true;
    if (rStage) rStage.hidden = false;

    const progressFill = el("#fq-progress-fill");
    if (progressFill) progressFill.style.width = "100%";
    if (el("#fq-subtitle")) el("#fq-subtitle").textContent = `Hoàn thành ${correct}/${total} câu`;

    const stats = typeof fqState.getBookStats === "function"
      ? fqState.getBookStats()
      : { total, mastered: correct, unlearned: wrongCount, unseen: 0 };
    const bookTotal = Math.max(1, Number(stats.total) || total);
    const masteredCnt = Number(stats.mastered) || 0;
    const unlearnedCnt = Number(stats.unlearned) || 0;
    const unseenCnt = Math.max(0, Number(stats.unseen) || 0);
    const masteryPct = Math.min(100, Math.round((masteredCnt / bookTotal) * 100));

    if (rStage) {
      rStage.innerHTML = `
        <div class="fq-result-wrap">
          <div class="fq-res-hero">
            <strong class="fq-res-fraction">${correct}/${total}</strong>
            <span>câu đúng</span>
          </div>

          <section class="fq-points-card">
            <div class="fq-points-big" id="fq-res-earned-big">+${fqState.pointsThisRun.toLocaleString("vi-VN")} <span aria-hidden="true">🪙</span></div>
            <p class="fq-points-sub">xu vừa kiếm được</p>
            <div class="fq-points-rows">
              <div><span>${fqState.newlyMasteredCount || correct} từ mới / đúng</span><b id="fq-res-earned-sub">+${fqState.pointsThisRun.toLocaleString("vi-VN")} xu</b></div>
              <div class="fq-points-divider"></div>
              <div><span>Tổng số xu hiện có</span><b id="fq-res-total-points">${totalBalance.toLocaleString("vi-VN")} xu</b></div>
            </div>
          </section>

          <section class="fq-leaderboard-card" id="fq-res-leaderboard" hidden></section>

          ${wrongCount > 0 ? `
            <div class="fq-wrong-block">
              <p class="fq-wrong-note">${wrongCount} từ sai đã được đánh dấu chưa nhớ.</p>
              <button type="button" class="fq-primary-cta" id="fq-res-retry-wrong">Làm lại ${wrongCount} từ sai</button>
            </div>
          ` : `
            <p class="fq-perfect-note">🎉 Xuất sắc! Bạn đã vượt qua 100% câu hỏi trong vòng kiểm tra này.</p>
          `}

          <div class="fq-next-divider"><span>HỌC TIẾP BỘ NÀY</span></div>

          <section class="fq-mastery-card">
            <div class="fq-mastery-head">
              <span class="fq-mastery-icon" aria-hidden="true">🎓</span>
              <div class="fq-mastery-head-text">
                <strong>Học ${bookTotal} từ của ${escapeStr(fqState.bookName || "sổ từ")}</strong>
                <small>đã nhớ ${masteredCnt}/${bookTotal}</small>
              </div>
            </div>
            <div class="fq-mastery-bar"><i style="width:${masteryPct}%"></i></div>
            <button type="button" class="fq-primary-cta" id="fq-res-start-study">▶ Bắt đầu học</button>
            ${unlearnedCnt > 0 ? `<button type="button" class="fq-amber-outline-cta" id="fq-res-review-unlearned">↻ Học lại ${unlearnedCnt} từ chưa nhớ</button>` : ""}
            <div class="fq-stat-triad">
              <div class="fq-stat-tile"><strong>${masteredCnt}</strong><span><i class="dot is-green"></i> Đã nhớ</span></div>
              <div class="fq-stat-tile"><strong>${unlearnedCnt}</strong><span><i class="dot is-amber"></i> Chưa nhớ</span></div>
              <div class="fq-stat-tile"><strong>${unseenCnt}</strong><span><i class="dot is-gray"></i> Chưa học</span></div>
            </div>
          </section>
        </div>`;
    }

    hydrateLeaderboardSnippet(fqState.pointsThisRun);
  }

  function renderQuestionOrResult() {
    if (fqState.showResult) {
      showResultScreen();
      return;
    }

    const qStage = el("#fq-question-stage");
    const rStage = el("#fq-result-stage");
    const footer = el("#fq-footer-dock");
    if (qStage) qStage.hidden = false;
    if (footer) footer.hidden = false;
    if (rStage) rStage.hidden = true;

    const total = fqState.questions.length;
    const q = fqState.questions[fqState.index];
    if (!q) {
      showResultScreen();
      return;
    }
    const e = q.entry || {};
    const ans = fqState.answers[q.id];
    const isAnswered = Boolean(ans?.answered);

    if (el("#fq-title")) el("#fq-title").textContent = fqState.title;
    if (el("#fq-subtitle")) el("#fq-subtitle").textContent = `Câu ${fqState.index + 1}/${total} · ${fqState.correctCount} đúng`;
    const coinPill = el("#fq-coin-pill") || el("#fq-flame-pill");
    if (coinPill) coinPill.textContent = `🪙 ${fqState.pointsThisRun.toLocaleString("vi-VN")} xu`;

    const soundBtn = el("#fq-sound-toggle");
    if (soundBtn) {
      soundBtn.textContent = fqState.soundOn ? "🔊" : "🔇";
      soundBtn.setAttribute("aria-pressed", String(fqState.soundOn));
    }

    const furiToggle = el("#fq-furigana-toggle");
    if (furiToggle) {
      furiToggle.classList.toggle("is-on", fqState.furiganaOn);
      furiToggle.setAttribute("aria-checked", String(fqState.furiganaOn));
    }

    const pct = total ? Math.round(((fqState.index + (isAnswered ? 1 : 0)) / total) * 100) : 0;
    const fill = el("#fq-progress-fill");
    if (fill) fill.style.width = `${pct}%`;

    const wordDisplay = q.type === "dictation" && !isAnswered
      ? "🎧 Nghe và gõ lại từ tiếng Nhật"
      : (e.japanese || e.reading || "");
    const readingDisplay = (fqState.furiganaOn && q.type !== "kh" && q.type !== "dictation" && e.reading && e.reading !== e.japanese)
      ? e.reading
      : (isAnswered && e.reading && e.reading !== e.japanese ? e.reading : "");

    let bodyHtml = "";
    if (q.options && q.options.length) {
      bodyHtml = `
        <div class="fq-options-list">
          ${q.options.map((opt, idx) => {
            const isPicked = isAnswered && String(ans.value) === String(opt.id);
            const isCorrectOpt = q.type === "mcq"
              ? String(opt.id) === String(e.id)
              : q.type === "tf"
                ? String(opt.id) === String(q.isTrue)
                : String(opt.id) === String(q.correctValue || e.reading || e.japanese);
            let cls = "";
            if (isAnswered) {
              if (isCorrectOpt) cls = "is-correct";
              else if (isPicked) cls = "is-wrong";
              else cls = "is-dim";
            }
            const keyBadge = isAnswered && isCorrectOpt
              ? `<span class="fq-opt-badge is-check">✓</span>`
              : isAnswered && isPicked && !isCorrectOpt
                ? `<span class="fq-opt-badge is-cross">✕</span>`
                : `<span class="fq-opt-badge">${idx + 1}</span>`;
            const rightReward = isAnswered && isCorrectOpt && ans.correct && ans.pointsEarned > 0
              ? `<span class="fq-opt-reward">+${ans.pointsEarned} 🪙</span>`
              : "";
            return `
              <button type="button" class="fq-opt-btn ${cls}" data-fq-opt="${escapeStr(opt.id)}" ${isAnswered ? "disabled" : ""}>
                ${keyBadge}
                <span class="fq-opt-text" ${q.type === "kh" ? 'lang="ja"' : ""}>${escapeStr(opt.label)}</span>
                ${rightReward}
              </button>`;
          }).join("")}
        </div>`;
    } else {
      const placeholder = q.type === "kh"
        ? "Gõ cách đọc bằng Hiragana…"
        : q.type === "dictation"
          ? "Gõ từ bạn nghe được…"
          : "Gõ nghĩa tiếng Việt (chấp nhận gần nghĩa)…";
      const val = isAnswered ? ans.value : "";
      const verdictBanner = isAnswered
        ? `<div class="fq-typed-verdict ${ans.correct ? "is-ok" : "is-err"}">
             <strong>${ans.correct ? `✓ Chính xác${ans.reason ? ` (${escapeStr(ans.reason)})` : ""} · +${ans.pointsEarned} 🪙 xu` : "✕ Chưa đúng"}</strong>
             <span>Đáp án: <b lang="ja">${escapeStr(e.japanese)}</b>${e.reading ? ` (${escapeStr(e.reading)})` : ""} — ${escapeStr(e.vietnamese || "")}</span>
           </div>`
        : "";
      bodyHtml = `
        <form class="fq-type-form" id="fq-type-form">
          <input type="text" id="fq-type-input" autocomplete="off" placeholder="${placeholder}" value="${escapeStr(val)}" ${isAnswered || fqState.loadingVerdict ? "disabled" : ""}>
          <button type="submit" class="fq-primary-cta" ${isAnswered || fqState.loadingVerdict ? "disabled" : ""}>${fqState.loadingVerdict ? "Đang chấm…" : "Kiểm tra"}</button>
        </form>
        ${verdictBanner}`;
    }

    if (qStage) {
      qStage.innerHTML = `
        <div class="fq-stage-inner">
          <div class="fq-prompt-card">
            ${readingDisplay ? `<span class="fq-prompt-furi" lang="ja">${escapeStr(readingDisplay)}</span>` : ""}
            <strong class="fq-prompt-word" lang="ja">${escapeStr(wordDisplay)}</strong>
            ${q.type === "tf" && q.shownMeaning ? `<p class="fq-prompt-sub">＝ ${escapeStr(q.shownMeaning)}</p>` : ""}
          </div>
          ${bodyHtml}
          <div class="fq-util-row">
            <button type="button" class="fq-util-btn" id="fq-speak-btn" title="Nghe phát âm">🔊</button>
            <button type="button" class="fq-util-btn" id="fq-dict-btn">📖 Tra từ ${escapeStr(e.japanese || "")}</button>
          </div>
          <div class="fq-dict-drawer" id="fq-dict-drawer" hidden></div>
        </div>`;
    }

    const prevBtn = el("#fq-prev-btn");
    const nextBtn = el("#fq-next-btn");
    if (prevBtn) prevBtn.disabled = fqState.index <= 0;
    if (nextBtn) {
      nextBtn.disabled = !isAnswered;
      nextBtn.textContent = fqState.index + 1 >= total ? "Xem kết quả" : "Câu tiếp theo";
    }

    if (!isAnswered && !q.options) {
      requestAnimationFrame(() => el("#fq-type-input")?.focus());
    }
  }

  function openFocusQuiz({
    title = "Kiểm tra từ vựng",
    bookName = "",
    mode = "quiz",
    entries = [],
    questions = null,
    pool = [],
    onAnswer = null,
    onComplete = null,
    onRetryWrong = null,
    onContinueStudy = null,
    onReviewUnlearned = null,
    onClose = null,
    getBookStats = null
  } = {}) {
    bindEventsOnce();
    const overlay = ensureModalOnBody();
    if (!overlay) return;

    const allPool = pool && pool.length ? pool : entries;
    let builtQuestions = Array.isArray(questions) && questions.length
      ? questions.map((q, idx) => {
          if (q.options) return q;
          if (q.type === "kh") {
            return {
              ...q,
              correctValue: q.entry?.reading || q.entry?.japanese || "",
              options: buildKanjiHiraOptionsForEntry(q.entry, allPool)
            };
          }
          if (q.type === "tf") {
            return {
              ...q,
              options: [
                { id: "true", label: "✓ Đúng" },
                { id: "false", label: "✕ Sai" }
              ]
            };
          }
          if (q.type === "write" || q.type === "dictation") return q;
          return {
            id: q.id || `fq-${idx}`,
            type: "mcq",
            entry: q.entry || q,
            options: buildMcqOptionsForEntry(q.entry || q, allPool)
          };
        })
      : (entries || []).map((entry, idx) => ({
          id: `fq-${idx}-${entry.id}`,
          type: "mcq",
          entry,
          options: buildMcqOptionsForEntry(entry, allPool)
        }));

    if (!builtQuestions.length) return;

    fqState.open = true;
    fqState.title = title;
    fqState.bookName = bookName || state?.studyBook || "Sổ từ";
    fqState.mode = mode;
    fqState.questions = builtQuestions;
    fqState.index = 0;
    fqState.answers = {};
    fqState.pointsThisRun = 0;
    fqState.correctCount = 0;
    fqState.newlyMasteredCount = 0;
    fqState.showResult = false;
    fqState.loadingVerdict = false;
    fqState.onAnswer = onAnswer;
    fqState.onComplete = onComplete;
    fqState.onRetryWrong = onRetryWrong;
    fqState.onContinueStudy = onContinueStudy;
    fqState.onReviewUnlearned = onReviewUnlearned;
    fqState.onClose = onClose;
    fqState.getBookStats = getBookStats;

    overlay.hidden = false;
    window.kotobaScrollLock?.lock("focus-quiz");
    renderQuestionOrResult();
  }

  function closeFocusQuiz({ skipOnClose = false } = {}) {
    clearTimeout(fqState.advanceTimer);
    fqState.open = false;
    const overlay = el("#focus-quiz-overlay");
    if (overlay) {
      overlay.hidden = true;
      ensureModalOnBody({ restoreToBody: true });
    }
    window.kotobaScrollLock?.unlock("focus-quiz");
    if (!skipOnClose && typeof fqState.onClose === "function") {
      try { fqState.onClose(); } catch { /* ignore */ }
    }
  }

  window.kotobaFocusQuiz = {
    open: openFocusQuiz,
    close: closeFocusQuiz,
    isOpen: () => fqState.open
  };
})();
