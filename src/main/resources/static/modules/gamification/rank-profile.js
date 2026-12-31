/* =====================================================================
   KOTOBA JAPANESE DOJO RANK PROFILE, COLLECTIBLE ANIME TCG CARDS & LEADERBOARD
   - 10-Tier Japanese Rank Ladder (見習い -> 剣聖) with Kanji & Vocab breakdown
   - Collectible Anime Character Game Cards (R / SR / SSR / UR) from AniList
   - Favorite Japanese Anime/Manga Picker & Profile Showcase Card
   - Real-Time Multi-Category User Leaderboard (XP / Kanji / Vocab / Streak)
   ===================================================================== */
(function () {
  "use strict";

  let lastRankInfo = null;
  let lastDisplayName = "";

  const BINDER_SLOTS_STORAGE_KEY = "kotoba_anime_binder_slots_v1";
  const BINDER_POCKETS_PER_SPREAD = 8; // 4 Left Page + 4 Right Page

  const animeStudio = {
    open: false,
    tab: "shop", // "shop" | "collection"
    featuredSeries: [],
    searchResults: [],
    searchQuery: "",
    activeMediaId: 21, // Default: One Piece
    activeSeriesData: null,
    seriesCache: new Map(),
    collection: null,
    loadingSeries: false,
    binderPage: 0,
    binderMinSpreads: 2,
    binderRarityFilter: "ALL",
    binderArrangeMode: false,
    binderPickedSlot: null,
    binderSlotMap: {} // { [slotIndex]: cardId }
  };

  function loadBinderSlotMap() {
    try {
      const raw = localStorage.getItem(BINDER_SLOTS_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }

  function saveBinderSlotMap(map) {
    try {
      localStorage.setItem(BINDER_SLOTS_STORAGE_KEY, JSON.stringify(map || {}));
    } catch { /* ignore */ }
  }

  function reconcileBinderSlots(ownedCards) {
    const cards = Array.isArray(ownedCards) ? ownedCards : [];
    const byId = new Map(cards.map((c) => [String(c.id), c]));
    const saved = { ...loadBinderSlotMap(), ...animeStudio.binderSlotMap };
    const clean = {};
    const placedIds = new Set();

    // Keep valid existing slot placements
    Object.entries(saved).forEach(([slotStr, cardId]) => {
      const idx = Number(slotStr);
      const key = String(cardId);
      if (Number.isInteger(idx) && idx >= 0 && byId.has(key) && !placedIds.has(key)) {
        clean[idx] = Number(cardId);
        placedIds.add(key);
      }
    });

    // Place newly acquired cards into the earliest empty slots
    let nextSlot = 0;
    for (const card of cards) {
      const key = String(card.id);
      if (placedIds.has(key)) continue;
      while (clean[nextSlot] !== undefined) nextSlot++;
      clean[nextSlot] = card.id;
      placedIds.add(key);
    }

    animeStudio.binderSlotMap = clean;
    saveBinderSlotMap(clean);
    return { clean, byId };
  }

  const leaderboardState = {
    category: "xp", // "xp" | "kanji" | "vocab" | "streak"
    cacheByCategory: {},
    lastSnapshotByCategory: {}, // { [cat]: Map<userIdStr, { rank, metricValue }> }
    loading: false,
    inFlight: null,
    realtimeBound: false,
    rtLeaderboardTimer: null,
    rtRankTimer: null,
    clearHighlightsTimer: null,
    lastUpdatedAt: 0,
    collapsed: false
  };

  function fmt(num) {
    return Number(num || 0).toLocaleString("vi-VN");
  }

  function rarityMeta(rarity) {
    switch (String(rarity || "R").toUpperCase()) {
      case "UR": return { code: "UR", label: "ULTRA RARE", cls: "is-ur" };
      case "SSR": return { code: "SSR", label: "SUPER RARE+", cls: "is-ssr" };
      case "SR": return { code: "SR", label: "SUPER RARE", cls: "is-sr" };
      default: return { code: "R", label: "RARE", cls: "is-r" };
    }
  }

  function buildTcgCardHtml(card, options = {}) {
    const rm = rarityMeta(card.rarity);
    const compact = Boolean(options.compact);
    const imgUrl = typeof card.imageUrl === "string" && card.imageUrl.startsWith("https://") ? card.imageUrl : "";
    const initial = (card.characterNameJa || card.characterName || "絵").trim().charAt(0).toUpperCase();
    const accent = card.accentColor || "#1e3a5f";
    const power = Number(card.power) || ((Number(card.statVocab) || 70) + (Number(card.statKanji) || 70) + (Number(card.statKaiwa) || 70));

    let footerHtml = "";
    if (options.mode === "showcase") {
      footerHtml = `
        <div class="tcg-showcase-actions">
          <button type="button" class="button button-primary button-small" data-open-anime-studio="collection">📔Mở sổ </button>
          <button type="button" class="button button-outline button-small" data-open-anime-studio="shop">🎴 Đổi thêm</button>
        </div>`;
    } else if (options.mode === "shop") {
      const balance = Number(options.pointsBalance) || 0;
      const cost = Number(card.costCoins) || 80;
      if (card.owned) {
        footerHtml = card.equipped
          ? `<button type="button" class="button button-outline button-small tcg-btn-full" data-equip-anime-card="0">✓ Đang gắn trên hồ sơ (Gỡ)</button>`
          : `<button type="button" class="button button-primary button-small tcg-btn-full" data-equip-anime-card="${card.ownedCardId || card.id}">★ Gắn lên hồ sơ</button>`;
      } else {
        const canAfford = balance >= cost;
        footerHtml = `<button type="button" class="button button-primary button-small tcg-btn-full" data-redeem-anime-card="${escapeHtml(card.cardKey)}" data-series-id="${card.seriesId}" ${canAfford ? "" : "disabled"}>
          ${canAfford ? `🪙 Đổi thẻ (−${cost} xu)` : `Thiếu ${cost - balance} xu (${cost} xu)`}
        </button>`;
      }
    } else if (options.mode === "collection") {
      if (options.arrangeMode) {
        footerHtml = `<button type="button" class="button ${options.isPicked ? "button-primary" : "button-outline"} button-small tcg-btn-full" data-binder-pick-slot="${options.slotIndex}">
          ${options.isPicked ? "✓ Đang cầm — Chọn ô đích" : "⇄ Chọn để đổi ô"}
        </button>`;
      } else {
        footerHtml = card.equipped
          ? `<button type="button" class="button button-outline button-small tcg-btn-full" data-equip-anime-card="0">✓ Đang gắn hồ sơ (Gỡ)</button>`
          : `<button type="button" class="button button-primary button-small tcg-btn-full" data-equip-anime-card="${card.id}">★ Gắn lên hồ sơ</button>`;
      }
    }

    return `
      <article class="tcg-card ${rm.cls} ${compact ? "is-compact" : ""} ${card.equipped ? "is-equipped" : ""}" style="--tcg-accent:${escapeHtml(accent)}">
        <div class="tcg-card-header">
          <span class="tcg-rarity-badge ${rm.cls}">${rm.code}</span>
          <span class="tcg-series-pill" title="${escapeHtml(card.seriesTitle || "")}">${escapeHtml(card.seriesTitleJa || card.seriesTitle || "Anime")}</span>
          <span class="tcg-power-pill">⚡${power}</span>
        </div>

        <div class="tcg-art-frame">
          ${imgUrl
            ? `<img class="tcg-art-img" src="${escapeHtml(imgUrl)}" alt="${escapeHtml(card.characterName)}" loading="lazy" referrerpolicy="no-referrer" onerror="this.hidden=true;this.nextElementSibling.hidden=false;">`
            : ""}
          <div class="tcg-art-fallback" ${imgUrl ? "hidden" : ""}>
            <span lang="ja">${escapeHtml(initial)}</span>
            <small>${escapeHtml(card.seriesTitle || "Anime")}</small>
          </div>
          <div class="tcg-art-sheen" aria-hidden="true"></div>
          <div class="tcg-name-plate">
            <strong>${escapeHtml(card.characterName)}</strong>
            ${card.characterNameJa ? `<small lang="ja">${escapeHtml(card.characterNameJa)}</small>` : ""}
          </div>
        </div>

        <div class="tcg-stats-row">
          <div class="tcg-stat-box"><span>語彙</span><b>${Number(card.statVocab) || 75}</b></div>
          <div class="tcg-stat-box"><span>漢字</span><b>${Number(card.statKanji) || 75}</b></div>
          <div class="tcg-stat-box"><span>会話</span><b>${Number(card.statKaiwa) || 75}</b></div>
        </div>

        ${card.skillNameJa ? `
          <div class="tcg-skill-box">
            <strong lang="ja">✦ ${escapeHtml(card.skillNameJa)}</strong>
            <small>${escapeHtml(card.skillDescVi || "")}</small>
          </div>` : ""}

        ${footerHtml ? `<div class="tcg-card-foot">${footerHtml}</div>` : ""}
      </article>`;
  }

  function renderRankProfileCard(rankInfo, displayName, streak, avatarUrl = state.avatarUrl) {
    bindRealtimeRankAndLeaderboard();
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

    // Circular 3-segment SVG Donut (Vocab / Kanji & XP / Career)
    const r = 46;
    const circ = 2 * Math.PI * r;
    const gap = 8;
    const usable = circ - gap * 3;
    const segLen = usable / 3;

    const vocabRatio = bd.vocabTotal > 0 ? Math.min(1, bd.vocabMastered / Math.max(1, bd.vocabTotal)) : 0;
    const kanjiRatio = Math.min(1, (Number(bd.kanjiMastered) || 0) / 300);
    const careerTotal = Math.max(1, Number(bd.questionsTotal) || 30);
    const careerRatio = Math.min(1, ((Number(bd.interviewPracticed) || 0) + (Number(bd.translationCount) || 0)) / careerTotal);

    const s1Fill = Math.max(pct > 0 ? 6 : 0, segLen * vocabRatio);
    const s2Fill = Math.max(pct > 0 ? 6 : 0, segLen * Math.max(kanjiRatio, pct / 100));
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
    const favAnime = rankInfo.favoriteAnimeSeries || "";
    const equippedCard = rankInfo.equippedCard || null;
    const ownedCardsCount = Number(bd.animeCardsOwned) || 0;

    const roadmapDotsHtml = (rankInfo.tiers || []).map((t) => `
      <button type="button" class="lc-tier-node ${t.unlocked ? "is-unlocked" : ""} ${t.current ? "is-current" : ""}" data-open-rank-modal style="--tier-color:${escapeHtml(t.color)}" title="Lv.${t.level} ${escapeHtml(t.title)} — ${fmt(t.minXp)} XP">
        <span class="lc-tier-icon">${escapeHtml(t.icon)}</span>
        <small>Lv.${t.level}</small>
        <b>${t.minXp >= 1000 ? `${Math.round(t.minXp / 100) / 10}k` : t.minXp}</b>
      </button>`).join("");

    const showcaseHtml = equippedCard
      ? buildTcgCardHtml(equippedCard, { compact: true, mode: "showcase" })
      : `
        <div class="tcg-empty-slot">
          <span class="tcg-empty-glyph" aria-hidden="true">🎴</span>
          <strong>Thẻ Nhân Vật Anime</strong>
          <small>Chọn bộ Anime/Manga Nhật yêu thích &amp; đổi thẻ nhân vật bằng xu để trưng bày trên hồ sơ!</small>
          <button type="button" class="button button-primary button-small" data-open-anime-studio>✦ Chọn Anime &amp; Đổi thẻ</button>
        </div>`;

    host.innerHTML = `
      <div class="lc-rank-shell">
        <!-- Left Column: Profile, Japanese Dojo Rank & Stats -->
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
              <span class="lc-global-rank">Hạng <b>#${fmt(rankInfo.globalRank)}</b> <em>· Top ${rankInfo.topPercent}%</em></span>
              ${favAnime ? `<span class="lc-fav-anime-tag" title="Bộ Anime/Manga yêu thích">🎬 ${escapeHtml(favAnime)}</span>` : ""}
            </div>
          </div>

          <div class="lc-mini-follow">
            <span>Lv.<b>${rankInfo.level}</b> / ${rankInfo.maxLevel}</span>
            <span>🔥 <b>${streakCurrent}</b> ngày liên tiếp</span>
          </div>

          <div class="lc-profile-action-stack">
            <button type="button" class="lc-roadmap-btn" data-open-anime-studio="${ownedCardsCount > 0 ? "collection" : "shop"}">📔 Sổ tay thẻ Anime (${ownedCardsCount})</button>
            <div class="lc-profile-action-pair">
              <button type="button" class="lc-roadmap-btn is-secondary" data-scroll-leaderboard>🏆 Bảng xếp hạng</button>
              <button type="button" class="lc-roadmap-btn is-secondary" data-open-rank-modal>⛩ Lộ trình Rank</button>
            </div>
          </div>

          <div class="lc-community-stats">
            <p class="lc-stats-heading">Thống kê Đạo quán</p>
            <div class="lc-stat-row">
              <span class="lc-stat-dot is-teal">●</span>
              <div><strong>Từ đã thuộc <b>${fmt(bd.vocabMastered)}</b></strong><small>Tổng ${fmt(bd.vocabTotal)} từ trong sổ</small></div>
            </div>
            <div class="lc-stat-row">
              <span class="lc-stat-dot is-green">●</span>
              <div><strong>Kanji đã thuộc <b>${fmt(bd.kanjiMastered)}</b></strong><small>Kho ${fmt(bd.kanjiTotal || 2211)} chữ N5–N1</small></div>
            </div>
            <div class="lc-stat-row">
              <span class="lc-stat-dot is-blue">●</span>
              <div><strong>Phỏng vấn IT <b>${fmt(bd.interviewPracticed)}</b></strong><small>${fmt(bd.questionsTotal)} câu mẫu sẵn sàng</small></div>
            </div>
            <div class="lc-stat-row">
              <span class="lc-stat-dot is-amber">●</span>
              <div><strong>Bài luyện dịch <b>${fmt(bd.translationCount)}</b></strong><small>Tổng XP: ${fmt(xp)} · ${fmt(bd.totalCorrectAnswers)} câu đúng</small></div>
            </div>
          </div>
        </aside>

        <!-- Right Column: Donut + Badges + Anime Card Showcase + 10-Tier Japanese Rank Roadmap -->
        <div class="lc-main-col">
          <div class="lc-top-grid is-three-col">
            <!-- XP Donut Ring Card -->
            <div class="lc-card lc-donut-card">
              <div class="lc-donut-wrap">
                <svg class="lc-donut-svg" viewBox="0 0 112 112" aria-label="Tiến độ XP lên Rank kế tiếp">
                  <g transform="rotate(140 56 56)">
                    <circle class="lc-donut-track" cx="56" cy="56" r="${r}" fill="none" stroke-width="6.5" stroke-linecap="round" stroke-dasharray="${segLen.toFixed(1)} ${circ.toFixed(1)}" stroke-dashoffset="${o1.toFixed(1)}"/>
                    <circle class="lc-donut-seg is-vocab" cx="56" cy="56" r="${r}" fill="none" stroke-width="6.5" stroke-linecap="round" stroke-dasharray="${s1Fill.toFixed(1)} ${circ.toFixed(1)}" stroke-dashoffset="${o1.toFixed(1)}"/>

                    <circle class="lc-donut-track" cx="56" cy="56" r="${r}" fill="none" stroke-width="6.5" stroke-linecap="round" stroke-dasharray="${segLen.toFixed(1)} ${circ.toFixed(1)}" stroke-dashoffset="${o2.toFixed(1)}"/>
                    <circle class="lc-donut-seg is-kanji" cx="56" cy="56" r="${r}" fill="none" stroke-width="6.5" stroke-linecap="round" stroke-dasharray="${s2Fill.toFixed(1)} ${circ.toFixed(1)}" stroke-dashoffset="${o2.toFixed(1)}"/>

                    <circle class="lc-donut-track" cx="56" cy="56" r="${r}" fill="none" stroke-width="6.5" stroke-linecap="round" stroke-dasharray="${segLen.toFixed(1)} ${circ.toFixed(1)}" stroke-dashoffset="${o3.toFixed(1)}"/>
                    <circle class="lc-donut-seg is-pv" cx="56" cy="56" r="${r}" fill="none" stroke-width="6.5" stroke-linecap="round" stroke-dasharray="${s3Fill.toFixed(1)} ${circ.toFixed(1)}" stroke-dashoffset="${o3.toFixed(1)}"/>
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
                  <span>Kanji</span>
                  <strong>${fmt(bd.kanjiMastered)}<b>/${fmt(bd.kanjiTotal || 2211)}</b></strong>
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
                  <span class="lc-muted-label">Huy hiệu Nhật Bản</span>
                  <strong class="lc-big-num">${fmt(bd.badgesUnlocked)} <small>/ ${fmt(bd.badgesTotal)}</small></strong>
                </div>
                <span class="lc-current-emblem" style="border-color:${escapeHtml(rankInfo.color)}">${escapeHtml(rankInfo.icon)}</span>
              </div>
              <div class="lc-badges-strip">${miniBadgesHtml}</div>
              <div class="lc-locked-badge">
                <small>Danh hiệu cấp kế tiếp</small>
                <strong>${nextTier
                  ? `${escapeHtml(nextTier.icon)} ${escapeHtml(nextTier.badgeName)} <em>(còn ${fmt(rankInfo.xpToNext)} XP)</em>`
                  : "🐉 Đã đạt đỉnh Kiếm Thánh Nhật Ngữ!"}</strong>
              </div>
            </div>

            <!-- Equipped Collectible Anime Character Card -->
            <div class="lc-card lc-anime-showcase-card">
              ${showcaseHtml}
            </div>
          </div>

          <!-- Wide 10-Tier Japanese Dojo Rank Roadmap Track -->
          <div class="lc-card lc-roadmap-card">
            <div class="lc-roadmap-head">
              <div>
                <strong>Lộ trình 10 cấp Đạo quán Nhật Ngữ (見習い → 剣聖)</strong>
                <small>${nextTier
                  ? `Cần thêm <b>${fmt(rankInfo.xpToNext)} XP</b> để thăng cấp ${escapeHtml(nextTier.title)}`
                  : "Bạn đã chạm đỉnh 剣聖 · Kiếm Thánh Nhật Ngữ!"}</small>
              </div>
              <button type="button" class="lc-link-btn" data-open-rank-modal>Chi tiết 10 mốc →</button>
            </div>
            <div class="lc-progress-bar">
              <i style="width:${pct}%;background:linear-gradient(90deg, ${escapeHtml(rankInfo.color)}, #fbbf24)"></i>
            </div>
            <div class="lc-tier-strip">${roadmapDotsHtml}</div>
          </div>
        </div>
      </div>`;
  }

  /* =====================================================================
     JAPANESE RANK ROADMAP MODAL
     ===================================================================== */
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
            <p class="eyebrow" style="color:var(--coin-text, #b4691e)">ĐẠO QUÁN TIẾNG NHẬT KOTOBA · 10 CẤP BẬC</p>
            <h3 id="rank-modal-title">Lộ trình thăng cấp Nhật Ngữ (見習い → 剣聖)</h3>
            <p>XP hiện tại: <b>${fmt(currentXp)} XP</b> · Hạng <b>#${fmt(lastRankInfo.globalRank)}</b> (Top ${lastRankInfo.topPercent}%) · Giới hạn 500 XP/ngày (từ vựng, Kanji, luyện dịch, phỏng vấn).</p>
          </div>
          <button type="button" class="lc-modal-close" data-close-rank-modal aria-label="Đóng">×</button>
        </div>
        <div class="lc-modal-list">
          ${tiers.map((t) => {
            const need = t.minXp > currentXp ? `Còn ${fmt(t.minXp - currentXp)} XP` : (t.current ? "Đang ở cấp này" : "Đã chinh phục");
            const range = t.nextXp > 0 ? `${fmt(t.minXp)} – ${fmt(t.nextXp - 1)} XP` : `${fmt(t.minXp)}+ XP`;
            return `
              <div class="lc-modal-row ${t.current ? "is-current" : ""} ${t.unlocked ? "is-unlocked" : ""}">
                <span class="lc-modal-icon" style="border-color:${escapeHtml(t.color)}">${escapeHtml(t.icon)}</span>
                <div class="lc-modal-info">
                  <strong>Lv.${t.level} · ${escapeHtml(t.title)}</strong>
                  <small>Huy hiệu Nhật Bản: ${escapeHtml(t.badgeName)}</small>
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
    window.kotobaScrollLock?.lock("rank-modal");
  }

  function closeRankRoadmapModal() {
    const modal = $("#rank-roadmap-modal");
    if (modal) modal.hidden = true;
    window.kotobaScrollLock?.unlock("rank-modal");
  }

  /* =====================================================================
     COLLECTIBLE ANIME CHARACTER GAME CARD STUDIO MODAL
     ===================================================================== */
  function ensureAnimeStudioModal() {
    let modal = $("#anime-card-studio-modal");
    if (modal) return modal;
    modal = document.createElement("div");
    modal.id = "anime-card-studio-modal";
    modal.className = "lc-modal-backdrop anime-studio-backdrop";
    modal.hidden = true;
    modal.innerHTML = `
      <div class="lc-modal-card anime-studio-dialog" role="dialog" aria-modal="true" aria-labelledby="anime-studio-title">
        <div class="lc-modal-head anime-studio-head">
          <div>
            <p class="eyebrow" style="color:var(--coin-text, #b4691e)">BỘ SƯU TẬP THẺ GAME NHÂN VẬT NHẬT BẢN · ANIME TCG</p>
            <h3 id="anime-studio-title">Sổ Tay Sưu Tập &amp; Cửa Hàng Thẻ Anime</h3>
            <p class="anime-studio-sub">Chọn bộ Anime/Manga Nhật yêu thích, đổi thẻ <b>R / SR / SSR / UR</b> bằng xu, cất vào Sổ tay sưu tập &amp; gắn lên Hồ sơ!</p>
          </div>
          <div class="anime-studio-head-right">
            <span class="anime-studio-wallet" id="anime-studio-wallet">🪙 0 xu</span>
            <button type="button" class="lc-modal-close" data-close-anime-studio aria-label="Đóng">×</button>
          </div>
        </div>

        <div class="anime-studio-body">
          <div class="anime-studio-tabs" role="tablist">
            <button type="button" class="anime-studio-tab is-active" data-anime-tab="shop">🎴 Cửa hàng thẻ Anime/Manga</button>
            <button type="button" class="anime-studio-tab" data-anime-tab="collection" id="anime-collection-tab-btn">📔 Sổ tay sưu tập (0)</button>
          </div>

          <div id="anime-studio-shop-pane">
            <div class="anime-series-bar">
              <form class="anime-search-form" id="anime-series-search-form">
                <input type="search" id="anime-series-search-input" placeholder="Tìm bất kỳ bộ Anime / Manga Nhật nào (VD: Bleach, Haikyuu, Chainsaw Man, Gintama, Ghibli…)">
                <button type="submit" class="button button-primary button-small" id="anime-series-search-btn">⌕ Tìm bộ truyện</button>
                <button type="button" class="button button-outline button-small" id="anime-series-reset-btn" hidden>↺ Bộ nổi bật</button>
              </form>
              <div class="anime-series-chips" id="anime-series-chips"></div>
            </div>

            <div class="anime-active-series-banner" id="anime-active-series-banner" hidden>
              <div>
                <strong id="anime-active-series-title">One Piece</strong>
                <small id="anime-active-series-ja" lang="ja">ワンピース</small>
              </div>
              <button type="button" class="button button-outline button-small" id="anime-set-favorite-btn">★ Đặt làm bộ yêu thích</button>
            </div>

            <div class="tcg-grid" id="anime-shop-cards-grid"></div>
          </div>

          <div id="anime-studio-collection-pane" hidden>
            <div id="anime-owned-binder-root"></div>
          </div>
        </div>
      </div>`;
    document.body.appendChild(modal);

    modal.addEventListener("submit", async (event) => {
      if (event.target.id === "anime-series-search-form") {
        event.preventDefault();
        const q = ($("#anime-series-search-input")?.value || "").trim();
        await searchAnimeSeries(q, $("#anime-series-search-btn"));
      }
    });

    return modal;
  }

  async function openAnimeCardStudioModal(initialTab = "shop") {
    if (!state.authenticated) return showAuth();
    const modal = ensureAnimeStudioModal();
    animeStudio.open = true;
    animeStudio.tab = initialTab === "collection" ? "collection" : "shop";
    modal.hidden = false;
    window.kotobaScrollLock?.lock("anime-cards-modal");
    syncAnimeStudioTabs();

    try {
      const col = await api("/api/anime-cards/collection", { background: true });
      animeStudio.collection = col;
      animeStudio.featuredSeries = Array.isArray(col.featuredSeries) ? col.featuredSeries : [];
      syncAnimeStudioHeader();
      renderSeriesChips();
      renderOwnedCollectionGrid();

      // Auto-select user's favorite series if it matches a featured series
      if (!animeStudio.activeSeriesData) {
        const fav = (col.favoriteAnimeSeries || "").toLowerCase();
        const matchFav = fav
          ? animeStudio.featuredSeries.find((s) => (s.title || "").toLowerCase() === fav || (s.titleJa || "").toLowerCase() === fav)
          : null;
        const targetId = matchFav ? matchFav.mediaId : (animeStudio.featuredSeries[0]?.mediaId || 21);
        await selectAnimeSeries(targetId);
      } else {
        renderShopCardsGrid();
      }
    } catch (error) {
      toast(error.message || "Không tải được bộ sưu tập thẻ Anime.", "error");
    }
  }

  function closeAnimeCardStudioModal() {
    const modal = $("#anime-card-studio-modal");
    if (modal) modal.hidden = true;
    animeStudio.open = false;
    window.kotobaScrollLock?.unlock("anime-cards-modal");
  }

  function syncAnimeStudioTabs() {
    const isShop = animeStudio.tab === "shop";
    document.querySelectorAll("[data-anime-tab]").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.animeTab === animeStudio.tab);
    });
    if ($("#anime-studio-shop-pane")) $("#anime-studio-shop-pane").hidden = !isShop;
    if ($("#anime-studio-collection-pane")) $("#anime-studio-collection-pane").hidden = isShop;
  }

  function syncAnimeStudioHeader() {
    const col = animeStudio.collection;
    if (!col) return;
    if ($("#anime-studio-wallet")) $("#anime-studio-wallet").textContent = `🪙 ${fmt(col.pointsBalance)} xu`;
    if ($("#anime-collection-tab-btn")) $("#anime-collection-tab-btn").textContent = `📔 Sổ tay sưu tập (${col.ownedCount || 0})`;
  }

  function renderSeriesChips() {
    const wrap = $("#anime-series-chips");
    if (!wrap) return;
    const list = animeStudio.searchResults.length ? animeStudio.searchResults : animeStudio.featuredSeries;
    const resetBtn = $("#anime-series-reset-btn");
    if (resetBtn) resetBtn.hidden = animeStudio.searchResults.length === 0;

    wrap.innerHTML = list.map((s) => {
      const active = Number(s.mediaId) === Number(animeStudio.activeMediaId);
      return `
        <button type="button" class="anime-series-chip ${active ? "is-active" : ""}" data-select-anime-series="${s.mediaId}" style="--series-accent:${escapeHtml(s.accentColor || "#1e3a5f")}">
          <span>${escapeHtml(s.emblem || "🎬")}</span>
          <strong>${escapeHtml(s.title)}</strong>
          ${s.titleJa ? `<small lang="ja">${escapeHtml(s.titleJa)}</small>` : ""}
        </button>`;
    }).join("");
  }

  async function searchAnimeSeries(query, triggerBtn = null) {
    if (!query) {
      animeStudio.searchResults = [];
      animeStudio.searchQuery = "";
      renderSeriesChips();
      return;
    }
    await withButtonLoading(triggerBtn, "Đang tìm…", async () => {
      try {
        const res = await api(`/api/anime-cards/series?q=${encodeURIComponent(query)}`);
        const found = Array.isArray(res?.series) ? res.series : [];
        if (!found.length) {
          toast(`Không tìm thấy bộ Anime/Manga khớp "${query}". Hãy thử tên tiếng Anh hoặc Romaji (VD: Bleach, Gintama, Haikyuu).`, "info", 4200);
          return;
        }
        animeStudio.searchResults = found;
        animeStudio.searchQuery = query;
        renderSeriesChips();
        await selectAnimeSeries(found[0].mediaId);
      } catch (error) {
        toast(error.message || "Không tìm kiếm được bộ truyện.", "error");
      }
    });
  }

  async function selectAnimeSeries(mediaId, force = false) {
    const id = Number(mediaId);
    if (!id) return;
    animeStudio.activeMediaId = id;
    renderSeriesChips();

    const grid = $("#anime-shop-cards-grid");
    if (!force && animeStudio.seriesCache.has(id)) {
      animeStudio.activeSeriesData = animeStudio.seriesCache.get(id);
      renderShopCardsGrid();
      return;
    }

    if (grid) grid.innerHTML = inlineLoadingMarkup("Đang tải dàn nhân vật & hình ảnh thẻ game…");
    try {
      const data = await api(`/api/anime-cards/series/${encodeURIComponent(id)}/characters`);
      animeStudio.seriesCache.set(id, data);
      animeStudio.activeSeriesData = data;
      if (animeStudio.collection && typeof data.pointsBalance === "number") {
        animeStudio.collection.pointsBalance = data.pointsBalance;
        syncAnimeStudioHeader();
      }
      renderShopCardsGrid();
    } catch (error) {
      if (grid) grid.innerHTML = `<p class="book-list-empty">${escapeHtml(error.message || "Không tải được danh sách nhân vật.")}</p>`;
    }
  }

  function renderShopCardsGrid() {
    const data = animeStudio.activeSeriesData;
    const grid = $("#anime-shop-cards-grid");
    const banner = $("#anime-active-series-banner");
    if (!data || !grid) return;

    if (banner) {
      banner.hidden = false;
      if ($("#anime-active-series-title")) $("#anime-active-series-title").textContent = data.seriesTitle || "";
      if ($("#anime-active-series-ja")) $("#anime-active-series-ja").textContent = data.seriesTitleJa || "";
      const favBtn = $("#anime-set-favorite-btn");
      if (favBtn) {
        const isFav = (animeStudio.collection?.favoriteAnimeSeries || "").toLowerCase() === (data.seriesTitle || "").toLowerCase();
        favBtn.textContent = isFav ? "★ Bộ truyện yêu thích của bạn" : "☆ Đặt làm bộ yêu thích";
        favBtn.classList.toggle("is-active", isFav);
      }
    }

    const cards = Array.isArray(data.cards) ? data.cards : [];
    const balance = Number(animeStudio.collection?.pointsBalance ?? data.pointsBalance ?? 0);
    if (!cards.length) {
      grid.innerHTML = `<p class="book-list-empty">Chưa có thẻ nhân vật cho bộ này.</p>`;
      return;
    }
    grid.innerHTML = cards.map((card) => buildTcgCardHtml(card, { mode: "shop", pointsBalance: balance })).join("");
  }

  function renderBinderPocketHtml(slotIndex, card, { arrangeMode, pickedSlot }) {
    const slotNum = String(slotIndex + 1).padStart(2, "0");
    const isPicked = arrangeMode && pickedSlot === slotIndex;
    const isDropTarget = arrangeMode && pickedSlot !== null && pickedSlot !== slotIndex;

    if (card) {
      return `
        <div class="binder-pocket is-filled ${isPicked ? "is-picked" : ""} ${isDropTarget ? "is-drop-target" : ""}" data-binder-slot="${slotIndex}">
          <div class="binder-pocket-bar">
            <span class="binder-slot-num">#${slotNum} · <small lang="ja">第${slotIndex + 1}枠</small></span>
            ${card.equipped ? `<span class="binder-equipped-dot">★ Hồ sơ</span>` : ""}
          </div>
          <div class="binder-pocket-sleeve">
            ${buildTcgCardHtml(card, { mode: "collection", arrangeMode, isPicked, slotIndex })}
            <div class="binder-sleeve-gloss" aria-hidden="true"></div>
          </div>
        </div>`;
    }

    return `
      <div class="binder-pocket is-empty ${isDropTarget ? "is-drop-target" : ""}" data-binder-slot="${slotIndex}">
        <div class="binder-pocket-bar">
          <span class="binder-slot-num">#${slotNum} · <small lang="ja">第${slotIndex + 1}枠</small></span>
          <span class="binder-empty-label">Ô trống</span>
        </div>
        <div class="binder-empty-sleeve">
          <span class="binder-empty-kanji" lang="ja">空</span>
          <small>${isDropTarget ? "Bấm để đặt thẻ vào ô này" : "Chưa có thẻ trong ô"}</small>
          ${isDropTarget
            ? `<button type="button" class="button button-primary button-small" data-binder-pick-slot="${slotIndex}">📥 Đặt thẻ vào #${slotNum}</button>`
            : `<button type="button" class="button button-outline button-small" data-anime-tab="shop">＋ Sưu tầm thẻ</button>`}
        </div>
      </div>`;
  }

  function renderOwnedCollectionGrid() {
    const root = $("#anime-owned-binder-root");
    if (!root) return;
    const owned = animeStudio.collection?.ownedCards || [];
    const ownerName = lastDisplayName || state.name || "Người học Kotoba";

    const rarityCounts = { UR: 0, SSR: 0, SR: 0, R: 0 };
    let totalPower = 0;
    owned.forEach((c) => {
      const r = String(c.rarity || "R").toUpperCase();
      if (rarityCounts[r] !== undefined) rarityCounts[r]++;
      totalPower += Number(c.power) || ((Number(c.statVocab) || 75) + (Number(c.statKanji) || 75) + (Number(c.statKaiwa) || 75));
    });

    const filter = animeStudio.binderRarityFilter || "ALL";
    const isFiltered = filter !== "ALL";
    const { clean: slotMap, byId } = reconcileBinderSlots(owned);

    let maxUsedSlot = -1;
    Object.keys(slotMap).forEach((k) => {
      const n = Number(k);
      if (n > maxUsedSlot) maxUsedSlot = n;
    });

    const filteredList = isFiltered
      ? owned.filter((c) => String(c.rarity || "R").toUpperCase() === filter)
      : null;

    const totalSpreads = isFiltered
      ? Math.max(1, Math.ceil((filteredList.length || 1) / BINDER_POCKETS_PER_SPREAD))
      : Math.max(animeStudio.binderMinSpreads, Math.ceil((maxUsedSlot + 2) / BINDER_POCKETS_PER_SPREAD));

    if (animeStudio.binderPage >= totalSpreads) animeStudio.binderPage = Math.max(0, totalSpreads - 1);
    const pageIdx = animeStudio.binderPage;
    const startSlot = pageIdx * BINDER_POCKETS_PER_SPREAD;
    const totalPockets = totalSpreads * BINDER_POCKETS_PER_SPREAD;

    const getCardAtSlot = (slotIdx) => {
      if (isFiltered) return filteredList[slotIdx] || null;
      const cid = slotMap[slotIdx];
      return cid !== undefined ? (byId.get(String(cid)) || null) : null;
    };

    const leftPockets = [];
    const rightPockets = [];
    for (let i = 0; i < 4; i++) {
      const sLeft = startSlot + i;
      const sRight = startSlot + 4 + i;
      leftPockets.push(renderBinderPocketHtml(sLeft, getCardAtSlot(sLeft), {
        arrangeMode: !isFiltered && animeStudio.binderArrangeMode,
        pickedSlot: animeStudio.binderPickedSlot
      }));
      rightPockets.push(renderBinderPocketHtml(sRight, getCardAtSlot(sRight), {
        arrangeMode: !isFiltered && animeStudio.binderArrangeMode,
        pickedSlot: animeStudio.binderPickedSlot
      }));
    }

    const leftPageNum = pageIdx * 2 + 1;
    const rightPageNum = pageIdx * 2 + 2;

    root.innerHTML = `
      <div class="binder-toolbar">
        <div class="binder-meta-pills">
          <span class="binder-stat-pill is-main">📔 <b>${owned.length}</b> / ${totalPockets} ô</span>
          <span class="binder-stat-pill is-ur">UR <b>${rarityCounts.UR}</b></span>
          <span class="binder-stat-pill is-ssr">SSR <b>${rarityCounts.SSR}</b></span>
          <span class="binder-stat-pill is-sr">SR <b>${rarityCounts.SR}</b></span>
          <span class="binder-stat-pill is-r">R <b>${rarityCounts.R}</b></span>
          <span class="binder-stat-pill is-pwr">⚡ ${fmt(totalPower)}</span>
        </div>

        <div class="binder-toolbar-right">
          <div class="binder-filter-group" role="group" aria-label="Lọc theo độ hiếm">
            ${["ALL", "UR", "SSR", "SR", "R"].map((r) => `
              <button type="button" class="binder-filter-chip ${filter === r ? "is-active" : ""}" data-binder-filter="${r}">
                ${r === "ALL" ? "Tất cả" : r}
              </button>`).join("")}
          </div>
          ${!isFiltered && owned.length > 0 ? `
            <button type="button" class="button ${animeStudio.binderArrangeMode ? "button-primary" : "button-outline"} button-small" data-binder-toggle-arrange>
              ${animeStudio.binderArrangeMode ? "✓ Xong sắp xếp" : "⇄ Xếp vị trí thẻ"}
            </button>` : ""}
        </div>
      </div>

      ${animeStudio.binderArrangeMode && !isFiltered ? `
        <div class="binder-arrange-hint">
          <span>⇄ <b>Chế độ sắp xếp sổ tay:</b> ${animeStudio.binderPickedSlot !== null
            ? `Đang cầm thẻ ở <b>ô #${String(animeStudio.binderPickedSlot + 1).padStart(2, "0")}</b> — hãy bấm vào bất kỳ ô trống hoặc thẻ khác để đặt / hoán đổi vị trí!`
            : "Bấm <b>Chọn để đổi ô</b> trên một thẻ, sau đó chọn ô muốn bỏ thẻ vào."}</span>
          <button type="button" class="mini-action-btn" data-binder-toggle-arrange>Đóng sắp xếp</button>
        </div>` : ""}

      <div class="binder-book">
        <div class="binder-cover-head">
          <div class="binder-cover-title">
            <span class="binder-emblem" lang="ja">帳</span>
            <div>
              <strong lang="ja">コレクション手帳 · Sổ Tay Sưu Tập Thẻ Nhân Vật</strong>
              <small>Chủ sổ: <b>${escapeHtml(ownerName)}</b>${animeStudio.collection?.favoriteAnimeSeries ? ` · Yêu thích: ${escapeHtml(animeStudio.collection.favoriteAnimeSeries)}` : ""}</small>
            </div>
          </div>
          <span class="binder-spread-tag">Trang ${leftPageNum}–${rightPageNum}</span>
        </div>

        <div class="binder-spread">
          <section class="binder-page is-left" aria-label="Trang trái sổ tay">
            <div class="binder-page-grid">${leftPockets.join("")}</div>
            <div class="binder-page-foot"><span>Trang ${leftPageNum}</span><span lang="ja">左ページ</span></div>
          </section>

          <div class="binder-spine" aria-hidden="true">
            <span class="binder-ring"></span>
            <span class="binder-ring"></span>
            <span class="binder-ring"></span>
            <span class="binder-ring"></span>
            <span class="binder-ring"></span>
            <span class="binder-ring"></span>
          </div>

          <section class="binder-page is-right" aria-label="Trang phải sổ tay">
            <div class="binder-page-grid">${rightPockets.join("")}</div>
            <div class="binder-page-foot"><span lang="ja">右ページ</span><span>Trang ${rightPageNum}</span></div>
          </section>
        </div>

        <div class="binder-pager">
          <button type="button" class="button button-outline button-small binder-nav-btn" data-binder-page="${pageIdx - 1}" ${pageIdx <= 0 ? "disabled" : ""}>← Lật trang trước</button>
          <div class="binder-page-dots">
            ${Array.from({ length: totalSpreads }, (_, idx) => `
              <button type="button" class="binder-dot ${idx === pageIdx ? "is-active" : ""}" data-binder-page="${idx}" aria-label="Tờ ${idx + 1}">
                Tờ ${idx + 1}
              </button>`).join("")}
            ${!isFiltered && totalSpreads < 10 ? `<button type="button" class="binder-dot is-add" data-binder-add-spread title="Thêm 1 tờ sổ mới (+8 ô)">＋ Thêm trang</button>` : ""}
          </div>
          <button type="button" class="button button-outline button-small binder-nav-btn" data-binder-page="${pageIdx + 1}" ${pageIdx >= totalSpreads - 1 ? "disabled" : ""}>Lật trang sau →</button>
        </div>
      </div>`;
  }

  function handleBinderPickOrPlace(slotIdx) {
    const idx = Number(slotIdx);
    if (!Number.isInteger(idx) || idx < 0) return;
    if (animeStudio.binderPickedSlot === null) {
      if (animeStudio.binderSlotMap[idx] === undefined) return;
      animeStudio.binderPickedSlot = idx;
      renderOwnedCollectionGrid();
      return;
    }
    const fromSlot = animeStudio.binderPickedSlot;
    if (fromSlot === idx) {
      animeStudio.binderPickedSlot = null;
      renderOwnedCollectionGrid();
      return;
    }
    const fromCard = animeStudio.binderSlotMap[fromSlot];
    const toCard = animeStudio.binderSlotMap[idx];
    if (fromCard !== undefined) {
      animeStudio.binderSlotMap[idx] = fromCard;
      if (toCard !== undefined) animeStudio.binderSlotMap[fromSlot] = toCard;
      else delete animeStudio.binderSlotMap[fromSlot];
      saveBinderSlotMap(animeStudio.binderSlotMap);
      toast(`Đã đặt thẻ vào ô #${String(idx + 1).padStart(2, "0")} trong sổ tay!`, "success", 2200);
    }
    animeStudio.binderPickedSlot = null;
    renderOwnedCollectionGrid();
  }

  async function redeemAnimeCard(cardKey, seriesId, triggerBtn) {
    await withButtonLoading(triggerBtn, "Đang mở thẻ…", async () => {
      try {
        const res = await api("/api/anime-cards/redeem", {
          method: "POST",
          body: JSON.stringify({ cardKey, seriesId: Number(seriesId) })
        });
        animeStudio.seriesCache.delete(Number(seriesId));
        if (typeof res.pointsBalance === "number") {
          if ($("#topbar-points-value")) $("#topbar-points-value").textContent = String(res.pointsBalance);
          if ($("#home-points-balance")) $("#home-points-balance").textContent = String(res.pointsBalance);
          if ($("#rewards-tab-points")) $("#rewards-tab-points").textContent = String(res.pointsBalance);
        }
        const col = await api("/api/anime-cards/collection", { background: true });
        animeStudio.collection = col;
        syncAnimeStudioHeader();
        renderOwnedCollectionGrid();
        await selectAnimeSeries(Number(seriesId), true);
        window.markRewardsDirty?.();
        invalidateLeaderboardCache();
        window.refreshDashboardStats?.({ triggerCelebration: false });
        toast(`🎴 Chúc mừng! Đã sở hữu thẻ [${res.card?.rarity}] ${res.card?.characterName}!`, "reward", 4200);
      } catch (error) {
        toast(error.message || "Không thể đổi thẻ nhân vật.", "error");
      }
    });
  }

  async function equipAnimeCard(cardId, triggerBtn) {
    await withButtonLoading(triggerBtn, "Đang cập nhật…", async () => {
      try {
        await api("/api/anime-cards/equip", {
          method: "POST",
          body: JSON.stringify({ cardId: Number(cardId) || 0 })
        });
        animeStudio.seriesCache.clear();
        const col = await api("/api/anime-cards/collection", { background: true });
        animeStudio.collection = col;
        syncAnimeStudioHeader();
        renderOwnedCollectionGrid();
        if (animeStudio.activeMediaId) {
          await selectAnimeSeries(animeStudio.activeMediaId, true);
        }
        invalidateLeaderboardCache();
        window.refreshDashboardStats?.({ triggerCelebration: false });
        if ($("#view-home")?.classList.contains("active")) {
          loadLeaderboard(leaderboardState.category, true);
        }
        toast(Number(cardId) > 0 ? "★ Đã gắn thẻ nhân vật lên Hồ sơ & Bảng xếp hạng!" : "Đã gỡ thẻ khỏi hồ sơ.", "success");
      } catch (error) {
        toast(error.message || "Không thể cập nhật thẻ.", "error");
      }
    });
  }

  async function setFavoriteSeries(seriesTitle, triggerBtn) {
    if (!seriesTitle) return;
    await withButtonLoading(triggerBtn, "Đang lưu…", async () => {
      try {
        const res = await api("/api/anime-cards/favorite", {
          method: "POST",
          body: JSON.stringify({ seriesTitle })
        });
        if (animeStudio.collection) animeStudio.collection.favoriteAnimeSeries = res.favoriteAnimeSeries;
        renderShopCardsGrid();
        invalidateLeaderboardCache();
        window.refreshDashboardStats?.({ triggerCelebration: false });
        toast(`★ Đã lưu "${seriesTitle}" làm bộ Anime/Manga yêu thích của bạn!`, "success");
      } catch (error) {
        toast(error.message, "error");
      }
    });
  }

  /* =====================================================================
     USER LEADERBOARD (BẢNG XẾP HẠNG REALTIME + FLIP RANK ANIMATION)
     ===================================================================== */
  function invalidateLeaderboardCache() {
    leaderboardState.cacheByCategory = {};
    window.invalidateApiCache?.("lb-xp", "lb-kanji", "lb-vocab", "lb-streak");
  }

  function categoryMetricLabel(category, value) {
    const v = fmt(value);
    switch (category) {
      case "kanji": return `${v} chữ Kanji`;
      case "vocab": return `${v} từ đã thuộc`;
      case "streak": return `${v} ngày`;
      default: return `${v} XP`;
    }
  }

  function captureLeaderboardPositions(host) {
    const rowRects = new Map();
    const podiumRects = new Map();
    if (!host) return { rowRects, podiumRects };
    host.querySelectorAll(".lb-row[data-user-id]").forEach((el) => {
      const uid = el.dataset.userId;
      if (!uid) return;
      const r = el.getBoundingClientRect();
      rowRects.set(uid, { top: r.top, left: r.left });
    });
    host.querySelectorAll(".lb-podium-card[data-user-id]").forEach((el) => {
      const uid = el.dataset.userId;
      if (!uid) return;
      const r = el.getBoundingClientRect();
      podiumRects.set(uid, { top: r.top, left: r.left });
    });
    return { rowRects, podiumRects };
  }

  function playLeaderboardFlipAnimation(host, prevRects) {
    if (!host || !prevRects) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;

    const movingEls = [];
    host.querySelectorAll(".lb-row[data-user-id]").forEach((el) => {
      const old = prevRects.rowRects.get(el.dataset.userId);
      if (!old) return;
      const next = el.getBoundingClientRect();
      const dy = old.top - next.top;
      if (Math.abs(dy) >= 2) {
        el.style.transition = "none";
        el.style.transform = `translate3d(0, ${dy.toFixed(1)}px, 0)`;
        el.style.position = "relative";
        el.style.zIndex = dy > 0 ? "6" : "2";
        el.classList.add("is-flip-moving");
        movingEls.push(el);
      }
    });

    host.querySelectorAll(".lb-podium-card[data-user-id]").forEach((el) => {
      const old = prevRects.podiumRects.get(el.dataset.userId);
      if (!old) return;
      const next = el.getBoundingClientRect();
      const dx = old.left - next.left;
      const dy = old.top - next.top;
      if (Math.abs(dx) >= 2 || Math.abs(dy) >= 2) {
        el.style.transition = "none";
        el.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`;
        el.style.position = "relative";
        el.style.zIndex = el.classList.contains("is-rank-up") ? "6" : "2";
        el.classList.add("is-flip-moving");
        movingEls.push(el);
      }
    });

    if (!movingEls.length) return;
    // Commit inverted positions in a single layout flush
    void host.offsetHeight;

    requestAnimationFrame(() => {
      movingEls.forEach((el) => {
        el.style.transition = "transform 680ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 420ms ease, background-color 420ms ease";
        el.style.transform = "translate3d(0, 0, 0)";
      });
      setTimeout(() => {
        movingEls.forEach((el) => {
          el.style.transition = "";
          el.style.transform = "";
          el.style.zIndex = "";
          el.style.position = "";
          el.classList.remove("is-flip-moving");
        });
      }, 730);
    });
  }

  function bindRealtimeRankAndLeaderboard() {
    if (leaderboardState.realtimeBound || !window.kotobaRealtime?.on) return;
    leaderboardState.realtimeBound = true;

    window.kotobaRealtime.on("rank-updated", () => {
      if (!state.authenticated) return;
      clearTimeout(leaderboardState.rtRankTimer);
      leaderboardState.rtRankTimer = setTimeout(() => {
        window.refreshDashboardStats?.({ triggerCelebration: true, force: true });
      }, 220);
    });

    window.kotobaRealtime.on("leaderboard-updated", () => {
      if (!state.authenticated) return;
      invalidateLeaderboardCache();
      const homeActive = $("#view-home")?.classList.contains("active");
      const host = $("#leaderboard-panel");
      if (!homeActive || !host || host.hidden) return;

      clearTimeout(leaderboardState.rtLeaderboardTimer);
      leaderboardState.rtLeaderboardTimer = setTimeout(() => {
        loadLeaderboard(leaderboardState.category, true, { animateMove: true, silent: true });
      }, 280);
    });

    window.kotobaRealtime.on("ws-open", () => {
      const badge = $("#lb-live-badge");
      if (badge) {
        badge.classList.add("is-online");
        badge.classList.remove("is-offline");
        badge.innerHTML = `<i class="lb-live-dot" aria-hidden="true"></i> LIVE Realtime`;
      }
    });
  }

  async function loadLeaderboard(category = leaderboardState.category, force = false, opts = {}) {
    if (!state.authenticated) return null;
    bindRealtimeRankAndLeaderboard();
    const cat = ["xp", "kanji", "vocab", "streak"].includes(category) ? category : "xp";
    const sameCategory = leaderboardState.category === cat;
    leaderboardState.category = cat;
    const host = $("#leaderboard-panel");
    if (!host) return null;

    const { animateMove = sameCategory, silent = false } = opts;

    if (!force && leaderboardState.cacheByCategory[cat]) {
      renderLeaderboardSection(leaderboardState.cacheByCategory[cat], { animateMove: false });
      return leaderboardState.cacheByCategory[cat];
    }

    if (leaderboardState.inFlight && silent) return leaderboardState.inFlight;

    host.hidden = false;
    if (!silent) {
      if (!host.children.length) {
        host.innerHTML = inlineLoadingMarkup("Đang tải Bảng xếp hạng Đạo quán Kotoba…");
      } else {
        setBoxLoading(host, true);
      }
    }

    const task = (async () => {
      try {
        if (force) window.invalidateApiCache?.(`lb-${cat}`);
        const data = await api(`/api/leaderboard?category=${encodeURIComponent(cat)}&limit=10`, {
          background: silent || !force,
          etagCacheKey: `lb-${cat}`,
          persistCache: true,
          ttlMs: 25_000,
          timeoutMs: 15000
        });
        leaderboardState.cacheByCategory[cat] = data;
        leaderboardState.lastUpdatedAt = Date.now();
        renderLeaderboardSection(data, { animateMove: animateMove && sameCategory });
        return data;
      } catch (error) {
        if (force && !silent) toast(error.message || "Không tải được bảng xếp hạng.", "error");
        return null;
      } finally {
        if (!silent) setBoxLoading(host, false);
        leaderboardState.inFlight = null;
      }
    })();
    leaderboardState.inFlight = task;
    return task;
  }

  function renderLeaderboardAvatar(entry) {
    const safeUrl = typeof entry.avatarUrl === "string" && entry.avatarUrl.startsWith("https://") ? entry.avatarUrl : "";
    const ch = (entry.displayName || "?").trim().charAt(0).toUpperCase();
    return safeUrl
      ? `<span class="lb-avatar has-photo"><img src="${escapeHtml(safeUrl)}" alt="${escapeHtml(entry.displayName)}" loading="lazy" referrerpolicy="no-referrer"></span>`
      : `<span class="lb-avatar">${escapeHtml(ch)}</span>`;
  }

  function renderMiniAnimeBadge(card) {
    if (!card) return `<span class="lb-no-card">—</span>`;
    const rm = rarityMeta(card.rarity);
    const imgUrl = typeof card.imageUrl === "string" && card.imageUrl.startsWith("https://") ? card.imageUrl : "";
    return `
      <span class="lb-anime-chip ${rm.cls}" title="${escapeHtml(card.characterName)} (${escapeHtml(card.seriesTitle)})">
        ${imgUrl ? `<img src="${escapeHtml(imgUrl)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : ""}
        <b class="lb-anime-rar">${rm.code}</b>
        <span>${escapeHtml(card.characterName)}</span>
      </span>`;
  }

  function renderLeaderboardSection(data, options = {}) {
    const host = $("#leaderboard-panel");
    if (!host || !data) return;
    host.hidden = false;

    const cat = data.category || leaderboardState.category || "xp";
    const entries = Array.isArray(data.entries) ? data.entries : [];
    const myEntry = data.myEntry || null;
    const totalUsers = Number(data.totalUsers) || entries.length;
    const shouldAnimate = Boolean(options.animateMove) && host.dataset.renderedCat === cat;

    // FIRST: Snapshot screen positions & previous ranks BEFORE patching DOM
    const prevRects = shouldAnimate ? captureLeaderboardPositions(host) : null;
    const prevSnap = shouldAnimate ? (leaderboardState.lastSnapshotByCategory[cat] || new Map()) : new Map();

    const movementByUser = new Map();
    const nextSnap = new Map();
    entries.forEach((u) => {
      const uid = String(u.userId);
      const prev = prevSnap.get(uid);
      if (prev) {
        const rankDelta = prev.rank - u.rank; // positive = climbed UP!
        const metricDelta = (Number(u.metricValue) || 0) - (Number(prev.metricValue) || 0);
        if (rankDelta !== 0 || metricDelta > 0) {
          movementByUser.set(uid, { rankDelta, metricDelta });
        }
      }
      nextSnap.set(uid, { rank: u.rank, metricValue: Number(u.metricValue) || 0 });
    });
    leaderboardState.lastSnapshotByCategory[cat] = nextSnap;

    const top3 = entries.slice(0, 3);
    const podiumOrder = top3.length === 3 ? [top3[1], top3[0], top3[2]] : top3;
    const wsOnline = Boolean(window.kotobaRealtime?.isConnected?.());
    const liveTimeStr = new Intl.DateTimeFormat("vi-VN", { hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(new Date());

    const podiumHtml = podiumOrder.length ? `
      <div class="lb-podium">
        ${podiumOrder.map((u) => {
          const medal = u.rank === 1 ? "🥇" : u.rank === 2 ? "🥈" : "🥉";
          const mv = movementByUser.get(String(u.userId));
          const moveCls = mv?.rankDelta > 0 ? "is-rank-up" : mv?.rankDelta < 0 ? "is-rank-down" : (mv?.metricDelta > 0 ? "is-metric-up" : "");
          const deltaChip = mv?.rankDelta > 0
            ? `<span class="lb-rank-delta is-up">▲ +${mv.rankDelta}</span>`
            : mv?.rankDelta < 0
              ? `<span class="lb-rank-delta is-down">▼ ${Math.abs(mv.rankDelta)}</span>`
              : "";
          return `
            <article class="lb-podium-card is-rank-${u.rank} ${u.isMe ? "is-me" : ""} ${moveCls}" data-user-id="${u.userId}">
              <span class="lb-podium-medal">${medal} #${u.rank} ${deltaChip}</span>
              ${renderLeaderboardAvatar(u)}
              <strong class="lb-podium-name">${escapeHtml(u.displayName)} ${u.equippedBadgeIcon ? `<em class="lb-badge-em">${escapeHtml(u.equippedBadgeIcon)}</em>` : ""}</strong>
              <span class="lb-podium-tier" style="color:${escapeHtml(u.rankColor)}">${escapeHtml(u.rankIcon)} ${escapeHtml(u.rankTitle)}</span>
              <div class="lb-podium-metric">${categoryMetricLabel(cat, u.metricValue)}${mv?.metricDelta > 0 ? ` <em class="lb-metric-bump">+${fmt(mv.metricDelta)}</em>` : ""}</div>
              ${u.equippedCard ? `<div class="lb-podium-card-tag">${renderMiniAnimeBadge(u.equippedCard)}</div>` : ""}
            </article>`;
        }).join("")}
      </div>` : "";

    const myMove = myEntry ? movementByUser.get(String(myEntry.userId)) : null;
    const myDeltaHtml = myMove?.rankDelta > 0
      ? ` <span class="lb-rank-delta is-up">▲ Tăng ${myMove.rankDelta} hạng!</span>`
      : myMove?.rankDelta < 0
        ? ` <span class="lb-rank-delta is-down">▼ Giảm ${Math.abs(myMove.rankDelta)} hạng</span>`
        : "";

    const myBannerHtml = myEntry ? `
      <div class="lb-my-standing ${myMove?.rankDelta > 0 ? "is-rank-up" : ""}">
        <div class="lb-my-left">
          <span class="lb-my-rank-pill">Hạng của bạn: <b>#${myEntry.rank}</b> / ${fmt(totalUsers)}</span>${myDeltaHtml}
          <span>${escapeHtml(myEntry.rankIcon)} <b>${escapeHtml(myEntry.rankTitle)}</b> · ${categoryMetricLabel(cat, myEntry.metricValue)}</span>
        </div>
        <div class="lb-my-right">
          ${myEntry.rank === 1
            ? `<span class="lb-king-tag">👑 Bạn đang dẫn đầu Đạo quán!</span>`
            : `<span class="lb-gap-tag">Cần thêm <b>${categoryMetricLabel(cat, data.gapToAbove)}</b> để vượt qua <b>${escapeHtml(data.aboveUserName || `#${myEntry.rank - 1}`)}</b></span>`}
        </div>
      </div>` : "";

    const rowsHtml = entries.map((u) => {
      const rankChip = u.rank === 1 ? "🥇" : u.rank === 2 ? "🥈" : u.rank === 3 ? "🥉" : `#${u.rank}`;
      const mv = movementByUser.get(String(u.userId));
      const moveCls = mv?.rankDelta > 0 ? "is-rank-up" : mv?.rankDelta < 0 ? "is-rank-down" : (mv?.metricDelta > 0 ? "is-metric-up" : "");
      const deltaBadge = mv?.rankDelta > 0
        ? `<span class="lb-rank-delta is-up" title="Tăng ${mv.rankDelta} bậc">▲ +${mv.rankDelta}</span>`
        : mv?.rankDelta < 0
          ? `<span class="lb-rank-delta is-down" title="Giảm ${Math.abs(mv.rankDelta)} bậc">▼ ${Math.abs(mv.rankDelta)}</span>`
          : "";
      const bumpBadge = mv?.metricDelta > 0
        ? `<span class="lb-metric-bump">+${fmt(mv.metricDelta)}</span>`
        : "";
      return `
        <div class="lb-row ${u.isMe ? "is-me" : ""} ${moveCls}" data-user-id="${u.userId}">
          <div class="lb-col-rank">
            <span class="lb-rank-num ${u.rank <= 3 ? "is-top3" : ""}">${rankChip}</span>
            ${deltaBadge}
          </div>
          <div class="lb-col-user">
            ${renderLeaderboardAvatar(u)}
            <div class="lb-user-meta">
              <div class="lb-user-name-line">
                <strong>${escapeHtml(u.displayName)}</strong>
                ${u.isMe ? `<span class="lb-you-pill">Bạn</span>` : ""}
                ${u.equippedBadgeIcon ? `<span title="Huy hiệu Nhật Bản">${escapeHtml(u.equippedBadgeIcon)}</span>` : ""}
              </div>
              <small style="color:${escapeHtml(u.rankColor)}">${escapeHtml(u.rankIcon)} Lv.${u.rankLevel} · ${escapeHtml(u.rankTitle)}</small>
            </div>
          </div>
          <div class="lb-col-card">${renderMiniAnimeBadge(u.equippedCard)}</div>
          <div class="lb-col-stats">
            <span class="lb-stat-main">${categoryMetricLabel(cat, u.metricValue)} ${bumpBadge}</span>
            <small>XP ${fmt(u.totalXp)} · 漢 ${fmt(u.kanjiMastered)} · 言 ${fmt(u.vocabMastered)} · 🔥 ${u.currentStreak}</small>
          </div>
        </div>`;
    }).join("");

    host.dataset.renderedCat = cat;
    host.innerHTML = `
      <div class="lb-shell">
        <div class="lb-header">
          <div>
            <div class="lb-eyebrow-row">
              <p class="eyebrow" style="margin:0">BẢNG XẾP HẠNG ĐẠO QUÁN · LEADERBOARD</p>
              <span class="lb-live-badge ${wsOnline ? "is-online" : "is-offline"}" id="lb-live-badge" title="Tự động cập nhật thứ hạng trực tiếp qua WebSocket">
                <i class="lb-live-dot" aria-hidden="true"></i> ${wsOnline ? "LIVE Realtime" : "Đang kết nối…"}
              </span>
              <small class="lb-sync-time">Cập nhật ${liveTimeStr}</small>
            </div>
            <h2>Top 10 Bảng xếp hạng (trong ${fmt(totalUsers)} thành viên)</h2>
          </div>
          <div class="lb-header-actions">
            <div class="lb-cat-tabs" role="tablist" aria-label="Tiêu chí xếp hạng">
              <button type="button" class="lb-cat-tab ${cat === "xp" ? "is-active" : ""}" data-lb-cat="xp">👑 Tổng XP</button>
              <button type="button" class="lb-cat-tab ${cat === "kanji" ? "is-active" : ""}" data-lb-cat="kanji">漢 Kanji</button>
              <button type="button" class="lb-cat-tab ${cat === "vocab" ? "is-active" : ""}" data-lb-cat="vocab">言 Từ vựng</button>
              <button type="button" class="lb-cat-tab ${cat === "streak" ? "is-active" : ""}" data-lb-cat="streak">🔥 Chuỗi ngày</button>
            </div>
            <button type="button" class="button button-outline button-small" data-lb-refresh title="Cập nhật bảng xếp hạng mới nhất">↻ Làm mới</button>
          </div>
        </div>

        ${myBannerHtml}
        ${podiumHtml}

        <div class="lb-table-wrap">
          <div class="lb-row is-head">
            <div class="lb-col-rank">Hạng</div>
            <div class="lb-col-user">Học viên &amp; Cấp bậc</div>
            <div class="lb-col-card">Thẻ nhân vật Anime</div>
            <div class="lb-col-stats">Thành tích</div>
          </div>
          <div class="lb-rows">${rowsHtml || `<p class="book-list-empty">Chưa có dữ liệu xếp hạng.</p>`}</div>
        </div>
      </div>`;

    // INVERT & PLAY: Smoothly glide rows & podium cards to their new ranks!
    if (shouldAnimate && prevRects) {
      playLeaderboardFlipAnimation(host, prevRects);
      clearTimeout(leaderboardState.clearHighlightsTimer);
      leaderboardState.clearHighlightsTimer = setTimeout(() => {
        host.querySelectorAll(".is-rank-up, .is-rank-down, .is-metric-up").forEach((el) => {
          el.classList.remove("is-rank-up", "is-rank-down", "is-metric-up");
        });
      }, 3600);
    }
  }

  function resetRankAndLeaderboardUi() {
    lastRankInfo = null;
    animeStudio.collection = null;
    animeStudio.activeSeriesData = null;
    animeStudio.seriesCache.clear();
    animeStudio.searchResults = [];
    animeStudio.binderPage = 0;
    animeStudio.binderArrangeMode = false;
    animeStudio.binderPickedSlot = null;
    animeStudio.binderSlotMap = {};
    leaderboardState.cacheByCategory = {};
    leaderboardState.lastSnapshotByCategory = {};
    clearTimeout(leaderboardState.rtLeaderboardTimer);
    clearTimeout(leaderboardState.rtRankTimer);
    clearTimeout(leaderboardState.clearHighlightsTimer);
    closeRankRoadmapModal();
    closeAnimeCardStudioModal();
    const lbHost = $("#leaderboard-panel");
    if (lbHost) {
      delete lbHost.dataset.renderedCat;
      lbHost.hidden = true;
      lbHost.innerHTML = "";
    }
  }

  document.addEventListener("click", (event) => {
    if (event.target.closest("[data-open-rank-modal]")) {
      openRankRoadmapModal();
      return;
    }
    if (event.target.closest("[data-close-rank-modal]") || event.target.id === "rank-roadmap-modal") {
      closeRankRoadmapModal();
      return;
    }
    if (event.target.closest("[data-open-anime-studio]")) {
      const tab = event.target.closest("[data-open-anime-studio]").dataset.openAnimeStudio || "shop";
      openAnimeCardStudioModal(tab);
      return;
    }
    if (event.target.closest("[data-close-anime-studio]") || event.target.id === "anime-card-studio-modal") {
      closeAnimeCardStudioModal();
      return;
    }
    if (event.target.closest("[data-scroll-leaderboard]")) {
      const lb = $("#leaderboard-panel");
      if (lb) {
        if (lb.hidden || !lb.children.length) loadLeaderboard(leaderboardState.category, false);
        lb.scrollIntoView({ behavior: "smooth", block: "start" });
      }
      return;
    }

    const animeTabBtn = event.target.closest("[data-anime-tab]");
    if (animeTabBtn) {
      animeStudio.tab = animeTabBtn.dataset.animeTab === "collection" ? "collection" : "shop";
      syncAnimeStudioTabs();
      return;
    }
    if (event.target.closest("#anime-series-reset-btn")) {
      animeStudio.searchResults = [];
      animeStudio.searchQuery = "";
      if ($("#anime-series-search-input")) $("#anime-series-search-input").value = "";
      renderSeriesChips();
      return;
    }
    const seriesChip = event.target.closest("[data-select-anime-series]");
    if (seriesChip) {
      selectAnimeSeries(seriesChip.dataset.selectAnimeSeries);
      return;
    }
    if (event.target.closest("#anime-set-favorite-btn")) {
      if (animeStudio.activeSeriesData?.seriesTitle) {
        setFavoriteSeries(animeStudio.activeSeriesData.seriesTitle, event.target.closest("#anime-set-favorite-btn"));
      }
      return;
    }
    const redeemCardBtn = event.target.closest("[data-redeem-anime-card]");
    if (redeemCardBtn) {
      redeemAnimeCard(redeemCardBtn.dataset.redeemAnimeCard, redeemCardBtn.dataset.seriesId, redeemCardBtn);
      return;
    }
    const equipCardBtn = event.target.closest("[data-equip-anime-card]");
    if (equipCardBtn) {
      equipAnimeCard(equipCardBtn.dataset.equipAnimeCard, equipCardBtn);
      return;
    }

    // Collector Card Binder interactions
    const binderFilterBtn = event.target.closest("[data-binder-filter]");
    if (binderFilterBtn) {
      animeStudio.binderRarityFilter = binderFilterBtn.dataset.binderFilter || "ALL";
      animeStudio.binderPage = 0;
      animeStudio.binderPickedSlot = null;
      renderOwnedCollectionGrid();
      return;
    }
    if (event.target.closest("[data-binder-toggle-arrange]")) {
      animeStudio.binderArrangeMode = !animeStudio.binderArrangeMode;
      animeStudio.binderPickedSlot = null;
      renderOwnedCollectionGrid();
      return;
    }
    const binderPickBtn = event.target.closest("[data-binder-pick-slot]");
    if (binderPickBtn) {
      handleBinderPickOrPlace(binderPickBtn.dataset.binderPickSlot);
      return;
    }
    const binderPageBtn = event.target.closest("[data-binder-page]");
    if (binderPageBtn && !binderPageBtn.disabled) {
      animeStudio.binderPage = Math.max(0, Number(binderPageBtn.dataset.binderPage) || 0);
      renderOwnedCollectionGrid();
      return;
    }
    if (event.target.closest("[data-binder-add-spread]")) {
      animeStudio.binderMinSpreads = Math.min(10, animeStudio.binderMinSpreads + 1);
      animeStudio.binderPage = animeStudio.binderMinSpreads - 1;
      renderOwnedCollectionGrid();
      return;
    }

    const lbCatBtn = event.target.closest("[data-lb-cat]");
    if (lbCatBtn) {
      loadLeaderboard(lbCatBtn.dataset.lbCat, false);
      return;
    }
    if (event.target.closest("[data-lb-refresh]")) {
      loadLeaderboard(leaderboardState.category, true, { animateMove: true, silent: false });
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      if ($("#anime-card-studio-modal") && !$("#anime-card-studio-modal").hidden) {
        closeAnimeCardStudioModal();
        return;
      }
      if ($("#rank-roadmap-modal") && !$("#rank-roadmap-modal").hidden) {
        closeRankRoadmapModal();
      }
    }
  });

  window.renderRankProfileCard = renderRankProfileCard;
  window.openAnimeCardStudioModal = openAnimeCardStudioModal;
  window.loadLeaderboard = loadLeaderboard;
  window.invalidateLeaderboardCache = invalidateLeaderboardCache;
  window.resetRankAndLeaderboardUi = resetRankAndLeaderboardUi;
})();
