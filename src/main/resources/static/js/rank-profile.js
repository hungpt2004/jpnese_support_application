/* =====================================================================
   KOTOBA XP RANK PROFILE CARD (LeetCode-Inspired) & 10-TIER ROADMAP
   Displayed right above the daily streak heatmap on Home (Tổng quan).
   ===================================================================== */
(function () {
  "use strict";

  let lastRankInfo = null;
  let lastDisplayName = "";

  function fmt(num) {
    return Number(num || 0).toLocaleString("vi-VN");
  }

  function renderRankProfileCard(rankInfo, displayName, streak, avatarUrl = state.avatarUrl) {
    const host = $("#rank-profile-panel");
    if (!host) return;
    if (!rankInfo || !state.authenticated) {
      host.hidden = true;
      host.innerHTML = "";
      return;
    }

    lastRankInfo = rankInfo;
    lastDisplayName = displayName || state.name || "Người học";
    host.hidden = false;

    const initial = lastDisplayName.trim().charAt(0).toUpperCase() || "K";
    const safeAvatarUrl = typeof avatarUrl === "string" && avatarUrl.startsWith("https://") ? avatarUrl : "";
    const bd = rankInfo.breakdown || {};
    const xp = Number(rankInfo.currentXp) || 0;
    const isMax = Number(rankInfo.nextXp) < 0;
    const targetXpText = isMax ? "MAX" : fmt(rankInfo.nextXp);
    const pct = Math.max(0, Math.min(100, Number(rankInfo.progressPercent) || 0));

    // Circular 3-segment SVG Donut (Easy/Med/Hard visual inspired by LeetCode)
    const r = 46;
    const circ = 2 * Math.PI * r;
    const gap = 8;
    const usable = circ - gap * 3;
    const segLen = usable / 3;

    const vocabRatio = bd.vocabTotal > 0 ? Math.min(1, bd.vocabMastered / Math.max(1, bd.vocabTotal)) : 0;
    const gameRatio = Math.min(1, (Number(bd.totalCorrectAnswers) || 0) / 500);
    const careerTotal = Math.max(1, Number(bd.questionsTotal) || 30);
    const careerRatio = Math.min(1, ((Number(bd.interviewPracticed) || 0) + (Number(bd.translationCount) || 0)) / careerTotal);

    const s1Fill = Math.max(pct > 0 ? 6 : 0, segLen * vocabRatio);
    const s2Fill = Math.max(pct > 0 ? 6 : 0, segLen * Math.max(gameRatio, pct / 100));
    const s3Fill = Math.max(pct > 0 ? 6 : 0, segLen * careerRatio);

    const o1 = 0;
    const o2 = -(segLen + gap);
    const o3 = -((segLen + gap) * 2);

    const nextTier = rankInfo.nextTier;
    const unlockedTiers = (rankInfo.tiers || []).filter((t) => t.unlocked);
    const miniBadgesHtml = unlockedTiers.slice(-5).map((t) => `
      <span class="lc-badge-chip" style="border-color:${escapeHtml(t.color)}" title="Lv.${t.level} · ${escapeHtml(t.title)} (${fmt(t.minXp)} XP)">
        ${escapeHtml(t.icon)}
      </span>`).join("");

    const streakCurrent = Number(streak?.currentStreak) || 0;
    const roadmapDotsHtml = (rankInfo.tiers || []).map((t) => `
      <button type="button" class="lc-tier-node ${t.unlocked ? "is-unlocked" : ""} ${t.current ? "is-current" : ""}" data-open-rank-modal style="--tier-color:${escapeHtml(t.color)}" title="Lv.${t.level} ${escapeHtml(t.title)} — ${fmt(t.minXp)} XP">
        <span class="lc-tier-icon">${escapeHtml(t.icon)}</span>
        <small>Lv.${t.level}</small>
        <b>${t.minXp >= 1000 ? `${Math.round(t.minXp / 100) / 10}k` : t.minXp}</b>
      </button>`).join("");

    host.innerHTML = `
      <div class="lc-rank-shell">
        <!-- Left Column: Profile & Stats (matches screenshot sidebar) -->
        <aside class="lc-profile-col">
          <div class="lc-profile-head">
            <div class="lc-avatar ${safeAvatarUrl ? "has-photo" : ""}" data-open-profile-modal role="button" tabindex="0" title="Nhấn để cập nhật ảnh đại diện" style="border-color:${escapeHtml(rankInfo.color)};box-shadow:0 0 18px ${escapeHtml(rankInfo.color)}44">
              ${safeAvatarUrl
                ? `<img class="lc-avatar-img" src="${escapeHtml(safeAvatarUrl)}" alt="${escapeHtml(lastDisplayName)}" referrerpolicy="no-referrer">`
                : `<span>${escapeHtml(initial)}</span>`}
              <span class="lc-avatar-edit-badge" aria-hidden="true">✎</span>
              <i class="lc-avatar-rank-icon" title="${escapeHtml(rankInfo.title)}">${escapeHtml(rankInfo.icon)}</i>
            </div>
            <div class="lc-profile-meta">
              <strong>${escapeHtml(lastDisplayName)}</strong>
              <small class="lc-rank-title" style="color:${escapeHtml(rankInfo.color)}">${escapeHtml(rankInfo.title)}</small>
              <span class="lc-global-rank">Rank <b>#${fmt(rankInfo.globalRank)}</b> <em>· Top ${rankInfo.topPercent}%</em></span>
            </div>
          </div>

          <div class="lc-mini-follow">
            <span>Lv.<b>${rankInfo.level}</b> / ${rankInfo.maxLevel}</span>
            <span>🔥 <b>${streakCurrent}</b> ngày liên tiếp</span>
          </div>

          <button type="button" class="lc-roadmap-btn" data-open-rank-modal>Xem lộ trình Rank &amp; XP</button>

          <div class="lc-community-stats">
            <p class="lc-stats-heading">Thống kê học tập</p>
            <div class="lc-stat-row">
              <span class="lc-stat-dot is-teal">●</span>
              <div><strong>Từ đã thuộc <b>${fmt(bd.vocabMastered)}</b></strong><small>Tổng ${fmt(bd.vocabTotal)} từ trong sổ</small></div>
            </div>
            <div class="lc-stat-row">
              <span class="lc-stat-dot is-blue">●</span>
              <div><strong>Câu trả lời đúng <b>${fmt(bd.totalCorrectAnswers)}</b></strong><small>Từ mini-game &amp; quiz</small></div>
            </div>
            <div class="lc-stat-row">
              <span class="lc-stat-dot is-green">●</span>
              <div><strong>Phỏng vấn <b>${fmt(bd.interviewPracticed)}</b></strong><small>${fmt(bd.questionsTotal)} câu mẫu sẵn sàng</small></div>
            </div>
            <div class="lc-stat-row">
              <span class="lc-stat-dot is-amber">●</span>
              <div><strong>Bài luyện dịch <b>${fmt(bd.translationCount)}</b></strong><small>Tổng XP tích lũy: ${fmt(xp)}</small></div>
            </div>
          </div>
        </aside>

        <!-- Right Column: Donut Card + Badges Card + 10-Tier Roadmap -->
        <div class="lc-main-col">
          <div class="lc-top-grid">
            <!-- XP Donut Ring Card -->
            <div class="lc-card lc-donut-card">
              <div class="lc-donut-wrap">
                <svg class="lc-donut-svg" viewBox="0 0 112 112" aria-label="Tiến độ XP lên Rank kế tiếp">
                  <g transform="rotate(140 56 56)">
                    <circle cx="56" cy="56" r="${r}" fill="none" stroke="#e4dfd4" stroke-width="6.5" stroke-linecap="round" stroke-dasharray="${segLen.toFixed(1)} ${circ.toFixed(1)}" stroke-dashoffset="${o1.toFixed(1)}"/>
                    <circle cx="56" cy="56" r="${r}" fill="none" stroke="#2b6a4b" stroke-width="6.5" stroke-linecap="round" stroke-dasharray="${s1Fill.toFixed(1)} ${circ.toFixed(1)}" stroke-dashoffset="${o1.toFixed(1)}"/>

                    <circle cx="56" cy="56" r="${r}" fill="none" stroke="#e4dfd4" stroke-width="6.5" stroke-linecap="round" stroke-dasharray="${segLen.toFixed(1)} ${circ.toFixed(1)}" stroke-dashoffset="${o2.toFixed(1)}"/>
                    <circle cx="56" cy="56" r="${r}" fill="none" stroke="#1e3a5f" stroke-width="6.5" stroke-linecap="round" stroke-dasharray="${s2Fill.toFixed(1)} ${circ.toFixed(1)}" stroke-dashoffset="${o2.toFixed(1)}"/>

                    <circle cx="56" cy="56" r="${r}" fill="none" stroke="#e4dfd4" stroke-width="6.5" stroke-linecap="round" stroke-dasharray="${segLen.toFixed(1)} ${circ.toFixed(1)}" stroke-dashoffset="${o3.toFixed(1)}"/>
                    <circle cx="56" cy="56" r="${r}" fill="none" stroke="#b83b2a" stroke-width="6.5" stroke-linecap="round" stroke-dasharray="${s3Fill.toFixed(1)} ${circ.toFixed(1)}" stroke-dashoffset="${o3.toFixed(1)}"/>
                  </g>
                </svg>
                <div class="lc-donut-center">
                  <strong>${fmt(xp)}</strong>
                  <small>/ ${targetXpText} XP</small>
                  <span>Lv.${rankInfo.level} · ${pct}%</span>
                </div>
              </div>

              <div class="lc-tier-pills">
                <div class="lc-tier-pill is-easy">
                  <span>Từ vựng</span>
                  <strong>${fmt(bd.vocabMastered)}<b>/${fmt(bd.vocabTotal)}</b></strong>
                </div>
                <div class="lc-tier-pill is-med">
                  <span>XP Rank</span>
                  <strong>${fmt(xp)}<b>/${targetXpText}</b></strong>
                </div>
                <div class="lc-tier-pill is-hard">
                  <span>PV &amp; Dịch</span>
                  <strong>${fmt((Number(bd.interviewPracticed) || 0) + (Number(bd.translationCount) || 0))}<b>/${fmt(careerTotal)}</b></strong>
                </div>
              </div>
            </div>

            <!-- Badges Card -->
            <div class="lc-card lc-badges-card">
              <div class="lc-badges-head">
                <div>
                  <span class="lc-muted-label">Badges · Huy hiệu</span>
                  <strong class="lc-big-num">${fmt(bd.badgesUnlocked)} <small>/ ${fmt(bd.badgesTotal)}</small></strong>
                </div>
                <span class="lc-current-emblem" style="border-color:${escapeHtml(rankInfo.color)}">${escapeHtml(rankInfo.icon)}</span>
              </div>
              <div class="lc-badges-strip">${miniBadgesHtml}</div>
              <div class="lc-locked-badge">
                <small>Huy hiệu Rank tiếp theo</small>
                <strong>${nextTier
                  ? `${escapeHtml(nextTier.icon)} ${escapeHtml(nextTier.badgeName)} <em>(còn ${fmt(rankInfo.xpToNext)} XP)</em>`
                  : "🌌 Đã mở khóa danh hiệu Huyền thoại tối thượng!"}</strong>
              </div>
            </div>
          </div>

          <!-- Wide 10-Tier Rank Roadmap Track -->
          <div class="lc-card lc-roadmap-card">
            <div class="lc-roadmap-head">
              <div>
                <strong>Lộ trình 10 cấp Rank XP</strong>
                <small>${nextTier
                  ? `Cần thêm <b>${fmt(rankInfo.xpToNext)} XP</b> để lên ${escapeHtml(nextTier.title)}`
                  : "Bạn đã chạm đỉnh bảng xếp hạng Kotoba!"}</small>
              </div>
              <button type="button" class="lc-link-btn" data-open-rank-modal>Chi tiết mốc XP →</button>
            </div>
            <div class="lc-progress-bar">
              <i style="width:${pct}%;background:linear-gradient(90deg, ${escapeHtml(rankInfo.color)}, #fbbf24)"></i>
            </div>
            <div class="lc-tier-strip">${roadmapDotsHtml}</div>
          </div>
        </div>
      </div>`;
  }

  function openRankRoadmapModal() {
    if (!lastRankInfo) return;
    let modal = $("#rank-roadmap-modal");
    if (!modal) {
      modal = document.createElement("div");
      modal.id = "rank-roadmap-modal";
      modal.className = "lc-modal-backdrop";
      modal.hidden = true;
      document.body.appendChild(modal);
    }

    const tiers = lastRankInfo.tiers || [];
    const currentXp = Number(lastRankInfo.currentXp) || 0;
    modal.innerHTML = `
      <div class="lc-modal-card" role="dialog" aria-modal="true" aria-labelledby="rank-modal-title">
        <div class="lc-modal-head">
          <div>
            <p class="eyebrow" style="color:#fbbf24">HỆ THỐNG CẤP BẬC KOTOBA · ĐỘ KHÓ CAO</p>
            <h3 id="rank-modal-title">Bảng 10 cấp Rank theo XP</h3>
            <p>XP hiện tại: <b>${fmt(currentXp)} XP</b> · Hạng <b>#${fmt(lastRankInfo.globalRank)}</b> (Top ${lastRankInfo.topPercent}%) · Giới hạn 500 XP/ngày để giữ công bằng.</p>
          </div>
          <button type="button" class="lc-modal-close" data-close-rank-modal aria-label="Đóng">×</button>
        </div>
        <div class="lc-modal-list">
          ${tiers.map((t) => {
            const need = t.minXp > currentXp ? `Còn ${fmt(t.minXp - currentXp)} XP` : (t.current ? "Đang ở cấp này" : "Đã vượt qua");
            const range = t.nextXp > 0 ? `${fmt(t.minXp)} – ${fmt(t.nextXp - 1)} XP` : `${fmt(t.minXp)}+ XP`;
            return `
              <div class="lc-modal-row ${t.current ? "is-current" : ""} ${t.unlocked ? "is-unlocked" : ""}">
                <span class="lc-modal-icon" style="border-color:${escapeHtml(t.color)}">${escapeHtml(t.icon)}</span>
                <div class="lc-modal-info">
                  <strong>Lv.${t.level} · ${escapeHtml(t.title)}</strong>
                  <small>Huy hiệu: ${escapeHtml(t.badgeName)}</small>
                </div>
                <div class="lc-modal-xp">
                  <b>${range}</b>
                  <span class="${t.unlocked ? "is-ok" : ""}">${need}</span>
                </div>
              </div>`;
          }).join("")}
        </div>
      </div>`;
    modal.hidden = false;
  }

  document.addEventListener("click", (event) => {
    if (event.target.closest("[data-open-rank-modal]")) {
      openRankRoadmapModal();
      return;
    }
    if (event.target.closest("[data-close-rank-modal]") || event.target.id === "rank-roadmap-modal") {
      const modal = $("#rank-roadmap-modal");
      if (modal) modal.hidden = true;
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      const modal = $("#rank-roadmap-modal");
      if (modal && !modal.hidden) modal.hidden = true;
    }
  });

  window.renderRankProfileCard = renderRankProfileCard;
})();
