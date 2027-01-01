/* =====================================================================
   KOTOBA CELEBRATIONS & LIVE RANK SYNC ENGINE
   - Duolingo-style Animated Flame with centered streak count (>= 2 days)
   - Quizlet-style Quiz / Test Completion Celebration with SVG score ring
   - Instant Rank-Up Modal & Real-time Overview Dashboard Sync (No F5!)
   ===================================================================== */
(function () {
  "use strict";

  const FLAME_DAILY_KEY_PREFIX = "kotoba_streak_flame_seen_";
  let currentStreakDays = 0;
  let knownRankLevel = 0;
  let knownRankSnapshot = null;
  let dashboardLoaded = false;
  let dashboardDirty = false;
  let dashboardRefreshInFlight = null;
  let celebrationQueue = [];
  let activeCelebrationType = null;

  function ensureModalRoot() {
    let backdrop = $("#celebration-modal-backdrop");
    if (!backdrop) {
      backdrop = document.createElement("div");
      backdrop.id = "celebration-modal-backdrop";
      backdrop.className = "cel-backdrop";
      backdrop.hidden = true;
      backdrop.innerHTML = `<div class="cel-confetti-layer" id="cel-confetti-layer" aria-hidden="true"></div><div class="cel-dialog" id="cel-dialog" role="dialog" aria-modal="true"></div>`;
      document.body.appendChild(backdrop);

      backdrop.addEventListener("click", (event) => {
        if (event.target === backdrop || event.target.closest("[data-cel-close]")) {
          closeActiveCelebration();
        }
      });
      document.addEventListener("keydown", (event) => {
        if (event.key === "Escape" && backdrop && !backdrop.hidden) {
          closeActiveCelebration();
        }
      });
    }
    if (typeof window.kotobaMountInOverlayHost === "function") {
      window.kotobaMountInOverlayHost(backdrop);
    }
    return backdrop;
  }

  function launchConfettiBurst(count = 36) {
    const layer = $("#cel-confetti-layer");
    if (!layer || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    layer.innerHTML = "";
    const colors = ["#1e3a5f", "#2b6a4b", "#b4691e", "#d47a57", "#b83b2a", "#38bdf8", "#fbbf24"];
    for (let i = 0; i < count; i++) {
      const piece = document.createElement("i");
      piece.className = "cel-confetti-piece";
      piece.style.left = `${(Math.random() * 100).toFixed(1)}%`;
      piece.style.background = colors[i % colors.length];
      piece.style.animationDelay = `${(Math.random() * 0.45).toFixed(2)}s`;
      piece.style.animationDuration = `${(1.8 + Math.random() * 0.9).toFixed(2)}s`;
      layer.appendChild(piece);
    }
  }

  function flameSvgMarkup(streakCount, size = "lg") {
    const n = Math.max(0, Number(streakCount) || 0);
    return `
      <div class="duo-flame-badge is-${size}" aria-label="Chuỗi ${n} ngày liên tiếp">
        <div class="duo-flame-glow" aria-hidden="true"></div>
        <div class="duo-flame-sparks" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
        <svg class="duo-flame-svg" viewBox="0 0 120 136" aria-hidden="true">
          <defs>
            <linearGradient id="flameOuterGrad" x1="0.5" y1="0" x2="0.5" y2="1">
              <stop offset="0%" stop-color="#ffb703"/>
              <stop offset="48%" stop-color="#fb7124"/>
              <stop offset="100%" stop-color="#c83e2b"/>
            </linearGradient>
            <linearGradient id="flameInnerGrad" x1="0.5" y1="0" x2="0.5" y2="1">
              <stop offset="0%" stop-color="#fff4b8"/>
              <stop offset="65%" stop-color="#ffd166"/>
              <stop offset="100%" stop-color="#f9844a"/>
            </linearGradient>
          </defs>
          <path class="duo-flame-outer" fill="url(#flameOuterGrad)" d="M62 6 C72 28 96 42 100 72 C104 102 86 128 60 128 C32 128 18 104 20 76 C22 52 38 40 42 26 C46 36 53 40 56 44 C56 26 57 16 62 6 Z"/>
          <path class="duo-flame-inner" fill="url(#flameInnerGrad)" d="M60 40 C69 54 84 64 85 84 C86 105 74 120 60 120 C45 120 35 106 36 86 C37 68 49 58 55 47 C57 52 59 54 60 40 Z"/>
        </svg>
        <span class="duo-flame-number">${n}</span>
      </div>`;
  }

  function closeActiveCelebration() {
    const backdrop = $("#celebration-modal-backdrop");
    if (!backdrop) return;
    backdrop.hidden = true;
    if (typeof window.kotobaMountInOverlayHost === "function") {
      window.kotobaMountInOverlayHost(backdrop, { restoreToBody: true });
    }
    window.kotobaScrollLock?.unlock("celebration-modal");
    const layer = $("#cel-confetti-layer");
    if (layer) layer.innerHTML = "";
    activeCelebrationType = null;
    if (celebrationQueue.length > 0) {
      const nextFn = celebrationQueue.shift();
      setTimeout(() => nextFn(), 180);
    }
  }

  function enqueueOrRenderCelebration(type, renderer) {
    const backdrop = ensureModalRoot();
    if (!backdrop.hidden && activeCelebrationType) {
      celebrationQueue.push(() => enqueueOrRenderCelebration(type, renderer));
      return;
    }
    activeCelebrationType = type;
    renderer(backdrop, $("#cel-dialog"));
    backdrop.hidden = false;
    window.kotobaScrollLock?.lock("celebration-modal");
  }

  function showStreakFlameCelebration({
    streak = currentStreakDays,
    title = "Chuỗi học tập rực lửa!",
    subtitle = "Bạn đã giữ vững nhịp độ học tiếng Nhật hằng ngày.",
    ctaLabel = "Tiếp tục học →"
  } = {}) {
    const safeStreak = Math.max(2, Number(streak) || 0);
    enqueueOrRenderCelebration("streak", (_backdrop, dialog) => {
      if (typeof playGameTone === "function") playGameTone("combo");
      launchConfettiBurst(24);
      dialog.innerHTML = `
        <div class="cel-card is-streak">
          <button type="button" class="cel-close-btn" data-cel-close aria-label="Đóng">×</button>
          <p class="eyebrow">STREAK · GIỮ LỬA MỖI NGÀY</p>
          <div class="cel-flame-stage">
            ${flameSvgMarkup(safeStreak, "xl")}
          </div>
          <h2>${escapeHtml(title)}</h2>
          <p class="cel-sub">${escapeHtml(subtitle)}</p>
          <div class="cel-streak-days-pill">
            <span>🔥 <b>${safeStreak} ngày</b> học liên tiếp</span>
          </div>
          <div class="cel-actions">
            <button type="button" class="button button-primary" data-cel-close>${escapeHtml(ctaLabel)}</button>
          </div>
        </div>`;
    });
  }

  function showQuizCompletionCelebration({
    eyebrow = "HOÀN THÀNH BÀI KIỂM TRA",
    title = "Xuất sắc! Bạn đã hoàn thành bài học",
    subtitle = "Kết quả đã được ghi nhận vào tiến độ & hồ sơ Rank XP của bạn.",
    correctCount = 0,
    totalCount = 0,
    xpEarned = 0,
    pointsEarned = 0,
    primaryLabel = "Làm lại",
    onPrimary = null,
    secondaryLabel = "Đóng"
  } = {}) {
    const total = Math.max(1, Number(totalCount) || 1);
    const correct = Math.max(0, Math.min(total, Number(correctCount) || 0));
    const accuracy = Math.round((correct / total) * 100);
    const radius = 50;
    const circumference = 2 * Math.PI * radius;
    const strokeOffset = circumference * (1 - accuracy / 100);
    const showFlame = currentStreakDays >= 2;
    const tierMsg = accuracy >= 90 ? "Thành tích tuyệt vời!" : accuracy >= 70 ? "Rất tốt, tiếp tục phát huy!" : "Cố lên, ôn lại các câu sai nhé!";

    enqueueOrRenderCelebration("quiz", (_backdrop, dialog) => {
      if (typeof playGameTone === "function") playGameTone("victory");
      launchConfettiBurst(40);
      dialog.innerHTML = `
        <div class="cel-card is-quizlet">
          <button type="button" class="cel-close-btn" data-cel-close aria-label="Đóng">×</button>
          <p class="eyebrow">${escapeHtml(eyebrow)}</p>
          <h2>${escapeHtml(title)}</h2>
          <p class="cel-sub">${escapeHtml(subtitle || tierMsg)}</p>

          <div class="cel-quizlet-hero">
            <div class="cel-score-ring-wrap">
              <svg class="cel-score-ring" viewBox="0 0 120 120" aria-label="Độ chính xác ${accuracy}%">
                <circle class="cel-ring-bg" cx="60" cy="60" r="${radius}" />
                <circle class="cel-ring-fill ${accuracy >= 80 ? "is-high" : accuracy >= 50 ? "is-mid" : "is-low"}" cx="60" cy="60" r="${radius}"
                  style="--circ:${circumference.toFixed(1)};--offset:${strokeOffset.toFixed(1)}" />
              </svg>
              <div class="cel-score-ring-text">
                <strong>${accuracy}%</strong>
                <small>${correct} / ${totalCount}</small>
              </div>
            </div>

            ${showFlame ? `
              <div class="cel-inline-flame-box">
                ${flameSvgMarkup(currentStreakDays, "md")}
                <div>
                  <strong>Chuỗi ${currentStreakDays} ngày</strong>
                  <small>Ngọn lửa kiên trì đang cháy!</small>
                </div>
              </div>
            ` : ""}
          </div>

          <div class="cel-stat-grid">
            <div class="cel-stat-tile"><span>Đúng</span><strong>${correct} / ${totalCount}</strong></div>
            <div class="cel-stat-tile"><span>Độ chính xác</span><strong>${accuracy}%</strong></div>
            <div class="cel-stat-tile is-accent"><span>Điểm / XP</span><strong>+${Math.max(Number(xpEarned) || 0, Number(pointsEarned) || 0)}</strong></div>
          </div>

          <div class="cel-actions">
            ${onPrimary ? `<button type="button" class="button button-primary" id="cel-primary-action">${escapeHtml(primaryLabel)}</button>` : ""}
            <button type="button" class="button ${onPrimary ? "button-outline" : "button-primary"}" data-cel-close>${escapeHtml(secondaryLabel)}</button>
          </div>
        </div>`;

      if (onPrimary) {
        $("#cel-primary-action")?.addEventListener("click", () => {
          closeActiveCelebration();
          onPrimary();
        });
      }
    });
  }

  function showRankUpCelebration(prevRank, newRank) {
    if (!newRank) return;
    enqueueOrRenderCelebration("rankup", (_backdrop, dialog) => {
      if (typeof playGameTone === "function") playGameTone("ultimate");
      launchConfettiBurst(48);
      dialog.innerHTML = `
        <div class="cel-card is-rankup">
          <button type="button" class="cel-close-btn" data-cel-close aria-label="Đóng">×</button>
          <p class="eyebrow">CHÚC MỪNG THĂNG HẠNG · RANK UP!</p>
          <div class="cel-rank-crest" style="--tier-color:${escapeHtml(newRank.color || "#1e3a5f")}">
            <span>${escapeHtml(newRank.icon || "🏅")}</span>
          </div>
          <h2>Bạn đã lên Lv.${newRank.level} — ${escapeHtml(newRank.title)}</h2>
          <p class="cel-sub">Huy hiệu mở khóa: <b>${escapeHtml(newRank.badgeName || newRank.title)}</b> · Tổng tích lũy <b>${Number(newRank.currentXp || 0).toLocaleString("vi-VN")} XP</b></p>

          <div class="cel-rank-transition">
            ${prevRank ? `<span class="cel-rank-chip is-old">${escapeHtml(prevRank.icon || "")} Lv.${prevRank.level}</span><span class="cel-rank-arrow">→</span>` : ""}
            <span class="cel-rank-chip is-new" style="border-color:${escapeHtml(newRank.color || "#1e3a5f")}">${escapeHtml(newRank.icon || "")} Lv.${newRank.level} ${escapeHtml(newRank.title)}</span>
          </div>

          <div class="cel-actions">
            <button type="button" class="button button-primary" id="cel-goto-rank">Xem trên Tổng quan</button>
            <button type="button" class="button button-outline" data-cel-close>Tiếp tục học →</button>
          </div>
        </div>`;

      $("#cel-goto-rank")?.addEventListener("click", () => {
        closeActiveCelebration();
        if (typeof navigate === "function") navigate("home");
      });
    });
  }

  function maybeShowDailyLoginFlame(streakCount) {
    if (!state.authenticated || streakCount < 2) return;
    const todayKey = new Date().toISOString().slice(0, 10);
    const userSlug = (state.name || "user").trim().toLowerCase();
    const storageKey = `${FLAME_DAILY_KEY_PREFIX}${todayKey}_${userSlug}`;
    try {
      if (localStorage.getItem(storageKey)) return;
      localStorage.setItem(storageKey, "1");
    } catch {
      return;
    }
    setTimeout(() => {
      if (!state.authenticated) return;
      showStreakFlameCelebration({
        streak: streakCount,
        title: `Chuỗi ${streakCount} ngày rực lửa!`,
        subtitle: "Chào mừng bạn trở lại — giữ vững phong độ học tiếng Nhật hôm nay nhé!"
      });
    }, 520);
  }

  function syncDashboardState(dashboard, { triggerCelebration = false, allowDailyFlame = false } = {}) {
    if (!dashboard || !state.authenticated) return;

    const prevLevel = knownRankLevel;
    const prevSnapshot = knownRankSnapshot;
    const nextRankInfo = dashboard.rankInfo || null;
    const nextLevel = Number(nextRankInfo?.level) || 0;

    if ($("#vocabulary-count")) $("#vocabulary-count").textContent = dashboard.vocabularyCount;
    if ($("#nav-count")) $("#nav-count").textContent = dashboard.vocabularyCount;
    if ($("#question-count")) $("#question-count").textContent = dashboard.questions;
    if ($("#interview-count")) $("#interview-count").textContent = dashboard.questions;

    const points = Number(dashboard.pointsBalance) || 0;
    window.kotobaSyncPointsBalance?.(points);
    if ($("#home-vocab-pill")) $("#home-vocab-pill").textContent = dashboard.vocabularyCount;
    if ($("#home-question-pill")) $("#home-question-pill").textContent = dashboard.questions;

    const unreadNotifs = Number(dashboard.unreadNotificationCount) || 0;
    if (typeof updateNotificationBadge === "function") updateNotificationBadge(unreadNotifs);

    const badgeChip = $("#profile-badge-chip");
    if (badgeChip) {
      if (dashboard.equippedBadgeIcon) {
        badgeChip.textContent = dashboard.equippedBadgeIcon;
        badgeChip.title = dashboard.rank || "Huy hiệu Kotoba";
        badgeChip.hidden = false;
      } else {
        badgeChip.hidden = true;
      }
    }

    if (dashboard.name) state.name = dashboard.name;
    if (dashboard.email !== undefined) state.email = dashboard.email || "";
    if (dashboard.avatarUrl !== undefined) state.avatarUrl = dashboard.avatarUrl || "";
    if (dashboard.authProvider) state.authProvider = dashboard.authProvider;
    if ($("#profile-name")) $("#profile-name").textContent = state.name || "Người học";
    if ($("#profile-subtitle")) $("#profile-subtitle").textContent = state.email || "Không gian học của bạn";
    if ($("#welcome-name")) $("#welcome-name").textContent = state.name || "người học";
    if (typeof renderUserAvatar === "function") renderUserAvatar($("#avatar"), state.name, state.avatarUrl);

    if (typeof renderLoginStreak === "function") renderLoginStreak(dashboard.streak);
    if (typeof window.renderRankProfileCard === "function") {
      window.renderRankProfileCard(nextRankInfo, dashboard.name, dashboard.streak, dashboard.avatarUrl ?? state.avatarUrl);
    }
    if (typeof window.loadLeaderboard === "function" && $("#view-home")?.classList.contains("active")) {
      window.loadLeaderboard(undefined, false);
    }

    currentStreakDays = Number(dashboard.streak?.currentStreak) || 0;
    if ($("#home-streak-pill")) $("#home-streak-pill").textContent = currentStreakDays;

    if (nextLevel > 0) {
      knownRankLevel = nextLevel;
      knownRankSnapshot = nextRankInfo;
    }
    dashboardLoaded = true;
    dashboardDirty = false;

    if (triggerCelebration && prevLevel > 0 && nextLevel > prevLevel) {
      showRankUpCelebration(prevSnapshot, nextRankInfo);
    } else if (allowDailyFlame) {
      maybeShowDailyLoginFlame(currentStreakDays);
    }
  }

  async function refreshDashboardStats({ triggerCelebration = true, force = true } = {}) {
    if (!state.authenticated) return null;
    if (!force && dashboardLoaded && !dashboardDirty) return null;
    if (dashboardRefreshInFlight) return dashboardRefreshInFlight;
    dashboardRefreshInFlight = (async () => {
      try {
        if (force || dashboardDirty) window.invalidateApiCache?.("dashboard");
        const dashboard = await api("/api/dashboard", {
          background: true,
          etagCacheKey: "dashboard",
          persistCache: true,
          ttlMs: 45_000
        });
        syncDashboardState(dashboard, { triggerCelebration });
        return dashboard;
      } catch {
        return null;
      } finally {
        dashboardRefreshInFlight = null;
      }
    })();
    return dashboardRefreshInFlight;
  }

  function markDashboardDirty() {
    dashboardDirty = true;
    window.invalidateApiCache?.("dashboard");
  }

  function resetCelebrationTracking() {
    currentStreakDays = 0;
    knownRankLevel = 0;
    knownRankSnapshot = null;
    dashboardLoaded = false;
    dashboardDirty = false;
    celebrationQueue = [];
    closeActiveCelebration();
  }

  window.syncDashboardState = syncDashboardState;
  window.refreshDashboardStats = refreshDashboardStats;
  window.markDashboardDirty = markDashboardDirty;
  window.showStreakFlameCelebration = showStreakFlameCelebration;
  window.showQuizCompletionCelebration = showQuizCompletionCelebration;
  window.showRankUpCelebration = showRankUpCelebration;
  window.resetCelebrationTracking = resetCelebrationTracking;
  window.kotobaCurrentStreakDays = () => currentStreakDays;
  window.kotobaFlameSvgMarkup = flameSvgMarkup;
})();
