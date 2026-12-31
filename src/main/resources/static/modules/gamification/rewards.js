const rewardState = {
  summary: null,
  loading: false,
  dirty: false,
  inFlight: null,
  rulesOpen: false
};

const IT_INTERVIEW_GUIDE_PHRASES = [
  { ja: "結論から申し上げますと、…", reading: "けつろんからもうしあげますと", vi: "Nếu nói từ kết luận trước thì…" },
  { ja: "私の強みは、粘り強く課題解決に取り組む点です。", reading: "わたしのつよみは、ねばりづよくかだいかいけつにとりくむてんです。", vi: "Điểm mạnh của tôi là kiên trì giải quyết vấn đề đến cùng." },
  { ja: "まずログを確認し、原因を切り分けました。", reading: "まずログをかくにんし、げんいんをきりわけました。", vi: "Trước tiên tôi kiểm tra log và khoanh vùng nguyên nhân." },
  { ja: "報連相を徹底し、手戻りを防ぐようにしています。", reading: "ほうれんそうをてっていし、てもどりをふせぐようにしています。", vi: "Tôi thực hiện báo cáo - liên lạc - thảo luận kỹ để tránh làm lại." },
  { ja: "貴社の技術力とチーム開発の文化に魅力を感じました。", reading: "きしゃのぎじゅつりょくとチームかいはつのぶんかにみりょくをかんじました。", vi: "Tôi bị thu hút bởi năng lực kỹ thuật và văn hóa làm việc nhóm của quý công ty." },
  { ja: "未経験の領域でも、公式ドキュメントを読みながらキャッチアップできます。", reading: "みけいけんのりょういきでも、こうしきドキュメントをよみながらキャッチアップできます。", vi: "Ngay cả ở mảng chưa có kinh nghiệm, tôi vẫn có thể đọc tài liệu chính thức để nắm bắt nhanh." },
  { ja: "コードレビューを通じて、可読性と保守性を意識するようになりました。", reading: "コードレビューをつうじて、かどくせいとほしゅせいをいしきするようになりました。", vi: "Qua code review, tôi đã chú trọng hơn đến tính dễ đọc và bảo trì." },
  { ja: "今後は設計から運用まで一貫して担当できるエンジニアを目指しています。", reading: "こんごはせっけいからうんようまでいっかんしてたんとうできるエンジニアをめざしています。", vi: "Trong tương lai, tôi hướng tới trở thành kỹ sư có thể đảm nhiệm xuyên suốt từ thiết kế đến vận hành." }
];

function syncPointsDisplays(summary) {
  const balance = Number(summary?.pointsBalance ?? 0);
  if ($("#topbar-points-value")) $("#topbar-points-value").textContent = balance;
  if ($("#home-points-balance")) $("#home-points-balance").textContent = balance;
  if ($("#rewards-tab-points")) $("#rewards-tab-points").textContent = balance;
  if ($("#game-reward-points")) $("#game-reward-points").textContent = `🪙 ${balance}`;

  const badgeChip = $("#profile-badge-chip");
  if (badgeChip) {
    if (summary?.equippedBadgeIcon) {
      badgeChip.textContent = summary.equippedBadgeIcon;
      badgeChip.title = summary.rank || "Huy hiệu Kotoba";
      badgeChip.hidden = false;
    } else {
      badgeChip.hidden = true;
      badgeChip.textContent = "";
    }
  }
}

function resetRewardsUi() {
  rewardState.summary = null;
  rewardState.dirty = false;
  rewardState.inFlight = null;
  window.kotobaScrollLock?.unlock("reward-modal");
  syncPointsDisplays({ pointsBalance: 0, equippedBadgeIcon: "" });
  const panel = $("#rewards-panel");
  if (panel) panel.innerHTML = "";
}

function markRewardsDirty() {
  rewardState.dirty = true;
  window.invalidateApiCache?.("rewards-summary", "dashboard");
}
window.markRewardsDirty = markRewardsDirty;

async function loadRewardsSummary(force = false) {
  if (!state.authenticated) return null;
  if (!force && rewardState.summary !== null && !rewardState.dirty) {
    syncPointsDisplays(rewardState.summary);
    const panel = $("#rewards-panel");
    if (panel && !panel.children.length) renderRewardsPanel();
    return rewardState.summary;
  }
  if (rewardState.inFlight) return rewardState.inFlight;
  rewardState.loading = true;
  setBoxLoading($("#rewards-catalog-grid"), true);
  rewardState.inFlight = (async () => {
    try {
      if (force || rewardState.dirty) window.invalidateApiCache?.("rewards-summary");
      const summary = await api("/api/rewards/summary", {
        background: true,
        etagCacheKey: "rewards-summary",
        persistCache: true,
        ttlMs: 120_000
      });
      rewardState.summary = summary;
      rewardState.dirty = false;
      syncPointsDisplays(summary);
      renderRewardsPanel();
      return summary;
    } catch (error) {
      // Keep silent during initial load if offline
      return null;
    } finally {
      rewardState.loading = false;
      rewardState.inFlight = null;
      setBoxLoading($("#rewards-catalog-grid"), false);
    }
  })();
  return rewardState.inFlight;
}

function showFloatingRewardGain(points) {
  const hud = $("#game-hud");
  if (!hud || points <= 0) return;
  const pill = document.createElement("span");
  pill.className = "game-point-float";
  pill.textContent = `+${points} 🪙`;
  hud.appendChild(pill);
  setTimeout(() => pill.remove(), 1400);
}

async function recordVocabReward({ entryId, gameMode, combo = 0, remainingSeconds = 0, usedHint = false, isRetry = false }) {
  if (!state.authenticated || !entryId || window.kotobaVocabTextbooks?.isTextbookEntryId?.(entryId)) return null;
  try {
    const res = await api("/api/rewards/vocab-answer", {
      method: "POST",
      background: true,
      body: JSON.stringify({ entryId, gameMode, combo, remainingSeconds, usedHint, isRetry })
    });
    syncPointsDisplays(res);
    if (res.awardedPoints > 0) {
      rewardState.dirty = true;
      showFloatingRewardGain(res.awardedPoints);
      window.refreshDashboardStats?.({ triggerCelebration: true });
    }
    return res;
  } catch {
    return null;
  }
}

async function recordGameSessionBonus({ gameMode, correctCount, totalCount }) {
  if (!state.authenticated || totalCount < 1) return null;
  try {
    const res = await api("/api/rewards/session-bonus", {
      method: "POST",
      background: true,
      body: JSON.stringify({ gameMode, correctCount, totalCount })
    });
    syncPointsDisplays(res);
    await loadRewardsSummary(true);
    window.refreshDashboardStats?.({ triggerCelebration: true });
    return res;
  } catch {
    return null;
  }
}

function renderRewardsPanel() {
  const container = $("#rewards-panel");
  if (!container) return;
  const s = rewardState.summary;
  if (!s) {
    container.innerHTML = `<div class="rewards-loading">Đang tải thông tin điểm thưởng &amp; quà tặng…</div>`;
    return;
  }

  const dailyPct = Math.min(100, Math.round(((s.dailyEarned || 0) * 100) / Math.max(1, s.dailyCap || 500)));
  const catalogHtml = (s.catalog || []).map((item) => {
    const canAfford = s.pointsBalance >= item.cost;
    const isBadge = item.type === "badge";
    let actionHtml = "";
    if (item.owned && !item.repeatable) {
      if (isBadge) {
        actionHtml = item.equipped
          ? `<button type="button" class="button button-outline button-small" data-equip-badge="">Gỡ huy hiệu</button>`
          : `<button type="button" class="button button-primary button-small" data-equip-badge="${escapeHtml(item.code)}">Gắn lên hồ sơ</button>`;
      } else if (item.code === "guide-jlpt-pdf") {
        actionHtml = `<button type="button" class="button button-primary button-small" data-open-reward-modal="guide">📜 Mở bí kíp</button>`;
      } else if (item.code === "ema-jlpt-wish") {
        actionHtml = `<button type="button" class="button button-primary button-small" data-open-reward-modal="ema">🪵 Mở thẻ Ema</button>`;
      } else if (item.code === "certificate-kotoba") {
        actionHtml = `<button type="button" class="button button-primary button-small" data-open-reward-modal="certificate">🏯 Xem bằng chứng nhận</button>`;
      } else {
        actionHtml = `<span class="reward-owned-tag">✓ Đã sở hữu</span>`;
      }
    } else {
      actionHtml = `<button type="button" class="button button-primary button-small" data-redeem-code="${escapeHtml(item.code)}" ${canAfford ? "" : "disabled"}>${canAfford ? `Đổi ngay (${item.cost} điểm)` : `Thiếu ${item.cost - s.pointsBalance} điểm`}</button>`;
    }

    return `
      <article class="reward-gift-card ${item.owned && !item.repeatable ? "is-owned" : ""} ${item.equipped ? "is-equipped" : ""}">
        <div class="reward-gift-top">
          <span class="reward-gift-icon">${escapeHtml(item.icon)}</span>
          <span class="reward-gift-cost">🪙 ${item.cost} điểm</span>
        </div>
        <h3>${escapeHtml(item.name)}</h3>
        <p>${escapeHtml(item.perk)}</p>
        <div class="reward-gift-foot">
          <span class="reward-type-tag">${item.repeatable ? "Đổi nhiều lần" : item.owned ? "Đã mở khóa" : "Mở khóa vĩnh viễn"}</span>
          ${actionHtml}
        </div>
      </article>`;
  }).join("");

  const redemptionsHtml = (s.redemptions || []).length
    ? s.redemptions.map((r) => `
      <div class="reward-history-row">
        <span class="reward-history-icon">${escapeHtml(r.icon || "🎁")}</span>
        <div class="reward-history-copy">
          <strong>${escapeHtml(r.rewardName)}</strong>
          <small>Mã quà: <code>${escapeHtml(r.voucherCode)}</code> · -${r.pointsSpent} điểm</small>
        </div>
        <button type="button" class="mini-action-btn" data-copy-voucher="${escapeHtml(r.voucherCode)}">Copy mã</button>
      </div>`).join("")
    : `<p class="book-list-empty">Bạn chưa đổi món quà nào. Hãy chơi mini-game từ vựng để tích điểm!</p>`;

  const eventsHtml = (s.recentEvents || []).length
    ? s.recentEvents.slice(0, 10).map((ev) => {
        const pts = Number(ev.points) || 0;
        const ptsText = pts >= 0 ? `+${pts} xu` : `${pts} xu`;
        return `
      <div class="reward-event-row">
        <span>${escapeHtml(ev.reason)}</span>
        <strong class="${pts < 0 ? "is-spent" : ""}">${ptsText}</strong>
      </div>`;
      }).join("")
    : `<p class="book-list-empty">Chưa có lịch sử cộng điểm hôm nay.</p>`;

  const eqCard = s.equippedCard || null;
  container.innerHTML = `
    <div class="rewards-overview-card">
      <div class="rewards-wallet-main">
        <span class="eyebrow">VÍ XU ĐẠO QUÁN KOTOBA</span>
        <div class="rewards-balance-row">
          <strong class="rewards-balance-num">🪙 ${s.pointsBalance} <small>xu hiện có</small></strong>
          <span class="rewards-rank-pill">${escapeHtml(s.rank || "見習い · Tập sự Đạo quán")}</span>
        </div>
        <div class="rewards-stats-strip">
          <span>Tổng đã tích: <b>${s.totalPointsEarned}</b> XP</span>
          <span>Số câu đúng: <b>${s.totalCorrectAnswers}</b></span>
          <span>Hôm nay: <b>${s.dailyEarned} / ${s.dailyCap}</b> xu</span>
        </div>
        <div class="rewards-daily-track" title="Giới hạn điểm thưởng mỗi ngày để khuyến khích ôn đều đặn">
          <i style="width:${dailyPct}%"></i>
        </div>
      </div>
      <div class="rewards-wallet-actions">
        <button type="button" class="button button-primary" data-open-anime-studio="shop">🎴 Đổi thẻ nhân vật Anime</button>
        <button type="button" class="button button-outline button-small" data-go-games-from-rewards>🎮 Chơi game kiếm xu</button>
        <button type="button" class="button button-outline button-small" id="toggle-reward-rules">${rewardState.rulesOpen ? "Ẩn gợi ý kiếm xu ↑" : "ⓘ Cách kiếm xu"}</button>
      </div>
    </div>

    <div class="rewards-anime-promo">
      <div class="rewards-anime-promo-copy">
        <span class="eyebrow">THẺ GAME NHÂN VẬT ANIME &amp; MANGA NHẬT BẢN</span>
        <h3>Sưu tầm thẻ <b>R · SR · SSR · UR</b> từ bộ truyện bạn yêu thích</h3>
        <p>${eqCard
          ? `Đang gắn trên hồ sơ: <b>[${escapeHtml(eqCard.rarity)}] ${escapeHtml(eqCard.characterName)}</b> (${escapeHtml(eqCard.seriesTitle)}).`
          : "Chọn One Piece, Naruto, Kimetsu no Yaiba, Jujutsu Kaisen, Conan, Frieren… hoặc tìm bất kỳ bộ Anime/Manga nào để đổi thẻ!"}</p>
      </div>
      <div class="rewards-anime-promo-actions">
        <button type="button" class="button button-primary" data-open-anime-studio="shop">✦ Mở Cửa hàng Thẻ Anime</button>
        <button type="button" class="button button-outline button-small" data-open-anime-studio="collection">📔 Mở Sổ tay sưu tập</button>
      </div>
    </div>

    <div class="rewards-rules-box" id="rewards-rules-box" ${rewardState.rulesOpen ? "" : "hidden"}>
      <h4>Các hoạt động tích lũy Xu &amp; XP trên Kotoba</h4>
      <ul>
        <li><strong>Luyện dịch đọc hiểu AI:</strong> Hoàn thành và chấm điểm bài dịch tiếng Nhật để nhận xu tự động theo chất lượng bài làm.</li>
        <li><strong>Flashcard Từ vựng &amp; Kanji:</strong> Học thuộc từ mới trên Flashcard từ vựng, Flashcard Kanji và luyện tập viết nét Kanji mỗi ngày.</li>
        <li><strong>Kiểm tra Kanji theo combo:</strong> Giữ chuỗi trả lời đúng liên tiếp (combo) trong bài kiểm tra Kanji để nhận thưởng xu.</li>
        <li><strong>Mini-game từ vựng &amp; Phỏng vấn IT:</strong> Trả lời đúng trong các trò chơi từ vựng và lưu câu trả lời phỏng vấn IT hoàn chỉnh.</li>
        <li><strong>Chống lạm phát &amp; công bằng:</strong> Hệ thống áp dụng hạn mức thưởng hằng ngày theo từng hoạt động để bảng xếp hạng luôn minh bạch.</li>
      </ul>
    </div>

    <div class="rewards-section-head">
      <h2>Quà tặng &amp; Vật phẩm văn hóa Nhật Bản</h2>
      <span>Dùng xu đổi huy hiệu đền Nhật, bùa Omamori, Daruma, Ema &amp; Bằng chứng nhận</span>
    </div>
    <div class="rewards-catalog-grid">${catalogHtml}</div>

    <div class="rewards-bottom-grid">
      <section class="rewards-subcard">
        <h3>🎁 Quà đã đổi &amp; Mã quà tặng</h3>
        <div class="reward-history-list">${redemptionsHtml}</div>
      </section>
      <section class="rewards-subcard">
        <h3>📈 Lịch sử cộng điểm gần đây</h3>
        <div class="reward-event-list">${eventsHtml}</div>
      </section>
    </div>

    <div class="reward-modal-backdrop" id="reward-content-modal" hidden>
      <article class="reward-content-dialog" role="dialog" aria-modal="true">
        <button type="button" class="modal-close" id="reward-modal-close" aria-label="Đóng">×</button>
        <div id="reward-modal-body"></div>
      </article>
    </div>`;
}

function openRewardContentModal(kind) {
  const modal = $("#reward-content-modal");
  const body = $("#reward-modal-body");
  if (!modal || !body) return;
  if (modal.parentElement !== document.body) {
    document.body.appendChild(modal);
  }
  if (kind === "guide") {
    body.innerHTML = `
      <p class="eyebrow">QUÀ TẶNG ĐÃ MỞ KHÓA</p>
      <h3>📘 Cẩm nang mẫu câu phỏng vấn IT chuẩn Nhật</h3>
      <p class="lead">Chạm nút Copy bên cạnh để dùng ngay trong phần Luyện phỏng vấn.</p>
      <div class="guide-phrases-list">
        ${IT_INTERVIEW_GUIDE_PHRASES.map((p) => `
          <div class="guide-phrase-item">
            <div>
              <strong lang="ja">${escapeHtml(p.ja)}</strong>
              <small lang="ja">${escapeHtml(p.reading)}</small>
              <span>${escapeHtml(p.vi)}</span>
            </div>
            <button type="button" class="mini-action-btn" data-copy-voucher="${escapeHtml(p.ja)}">Copy</button>
          </div>`).join("")}
      </div>`;
  } else if (kind === "ema") {
    const todayStr = new Intl.DateTimeFormat("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date());
    const userName = state.name || "Người học Kotoba";
    body.innerHTML = `
      <div class="ema-plaque-sheet">
        <div class="ema-rope" aria-hidden="true">🎀</div>
        <span class="ema-kanji-stamp" lang="ja">合格祈願</span>
        <p class="eyebrow">THẺ GỖ EMA ĐỀN NHẬT · 合格絵馬</p>
        <h2 lang="ja">JLPT 合格・日本語上達</h2>
        <p class="ema-wish-text">Cầu chúc <b>${escapeHtml(userName)}</b> chinh phục mục tiêu JLPT, thông thạo Hán tự và tự tin tỏa sáng trong sự nghiệp IT tại Nhật Bản!</p>
        <div class="ema-footer">
          <span lang="ja">奉納日: ${escapeHtml(todayStr)}</span>
          <span lang="ja">Kotoba 神社</span>
        </div>
      </div>`;
  } else {
    const todayStr = new Intl.DateTimeFormat("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date());
    const userName = state.name || "Người học Kotoba";
    const totalPts = rewardState.summary?.totalPointsEarned || 0;
    body.innerHTML = `
      <div class="certificate-sheet">
        <span class="cert-seal" lang="ja">免許皆伝</span>
        <p class="eyebrow">BẰNG CHỨNG NHẬN ĐẠO QUÁN · 免許皆伝</p>
        <h2>Chứng Nhận Kiên Trì Nhật Ngữ</h2>
        <p>Trân trọng trao tặng học viên</p>
        <strong class="cert-name">${escapeHtml(userName)}</strong>
        <p>Đã tích lũy <b>${totalPts} XP</b> qua hành trình rèn luyện từ vựng, Kanji &amp; phỏng vấn IT tiếng Nhật tại Kotoba.</p>
        <div class="cert-footer">
          <span>Ngày cấp: ${escapeHtml(todayStr)}</span>
          <span>Cấp bậc: ${escapeHtml(rewardState.summary?.rank || "達人")}</span>
        </div>
      </div>`;
  }
  modal.hidden = false;
  window.kotobaScrollLock?.lock("reward-modal");
}

function closeRewardContentModal() {
  const modal = $("#reward-content-modal");
  if (modal) modal.hidden = true;
  window.kotobaScrollLock?.unlock("reward-modal");
}

function bindRewardsEvents() {
  document.addEventListener("click", async (event) => {
    const panel = event.target.closest("#rewards-panel");
    if (!panel) return;

    if (event.target.closest("#toggle-reward-rules")) {
      rewardState.rulesOpen = !rewardState.rulesOpen;
      const box = $("#rewards-rules-box");
      if (box) box.hidden = !rewardState.rulesOpen;
      event.target.closest("#toggle-reward-rules").textContent = rewardState.rulesOpen ? "Ẩn gợi ý kiếm xu ↑" : "ⓘ Cách kiếm xu";
      return;
    }

    if (event.target.closest("[data-go-games-from-rewards]")) {
      setVocabTab("quiz");
      return;
    }

    const redeemBtn = event.target.closest("[data-redeem-code]");
    if (redeemBtn) {
      const code = redeemBtn.dataset.redeemCode;
      await withButtonLoading(redeemBtn, "Đang đổi quà…", async () => {
        try {
          const res = await api("/api/rewards/redeem", {
            method: "POST",
            body: JSON.stringify({ rewardCode: code })
          });
          rewardState.summary = res.summary;
          syncPointsDisplays(res.summary);
          renderRewardsPanel();
          window.refreshDashboardStats?.({ triggerCelebration: true });
          toast(`🎁 Đổi thành công: ${res.redemption.rewardName} (${res.redemption.voucherCode})!`, "reward", 4500);
        } catch (error) {
          toast(error.message, "error");
        }
      });
      return;
    }

    const equipBtn = event.target.closest("[data-equip-badge]");
    if (equipBtn) {
      await withButtonLoading(equipBtn, "Đang cập nhật…", async () => {
        try {
          const summary = await api("/api/rewards/equip", {
            method: "POST",
            body: JSON.stringify({ rewardCode: equipBtn.dataset.equipBadge || "" })
          });
          rewardState.summary = summary;
          syncPointsDisplays(summary);
          renderRewardsPanel();
          window.refreshDashboardStats?.({ triggerCelebration: false });
          toast(equipBtn.dataset.equipBadge ? "Đã gắn huy hiệu lên hồ sơ của bạn." : "Đã gỡ huy hiệu.", "success");
        } catch (error) {
          toast(error.message, "error");
        }
      });
      return;
    }

    const copyBtn = event.target.closest("[data-copy-voucher]");
    if (copyBtn) {
      navigator.clipboard?.writeText(copyBtn.dataset.copyVoucher)
        .then(() => toast("Đã sao chép vào clipboard.", "success"))
        .catch(() => toast("Không thể sao chép.", "error"));
      return;
    }

    const modalBtn = event.target.closest("[data-open-reward-modal]");
    if (modalBtn) {
      openRewardContentModal(modalBtn.dataset.openRewardModal);
      return;
    }

    if (event.target.closest("#reward-modal-close") || event.target === $("#reward-content-modal")) {
      closeRewardContentModal();
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      const modal = $("#reward-content-modal");
      if (modal && !modal.hidden) closeRewardContentModal();
    }
  });
}

document.addEventListener("DOMContentLoaded", bindRewardsEvents);
