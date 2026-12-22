const rewardState = {
  summary: null,
  loading: false,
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
  syncPointsDisplays({ pointsBalance: 0, equippedBadgeIcon: "" });
  const panel = $("#rewards-panel");
  if (panel) panel.innerHTML = "";
}

async function loadRewardsSummary() {
  if (!state.authenticated) return null;
  rewardState.loading = true;
  setBoxLoading($("#rewards-catalog-grid"), true);
  try {
    const summary = await api("/api/rewards/summary", { background: true });
    rewardState.summary = summary;
    syncPointsDisplays(summary);
    renderRewardsPanel();
    return summary;
  } catch (error) {
    // Keep silent during initial load if offline
    return null;
  } finally {
    rewardState.loading = false;
    setBoxLoading($("#rewards-catalog-grid"), false);
  }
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
  if (!state.authenticated || !entryId) return null;
  try {
    const res = await api("/api/rewards/vocab-answer", {
      method: "POST",
      background: true,
      body: JSON.stringify({ entryId, gameMode, combo, remainingSeconds, usedHint, isRetry })
    });
    syncPointsDisplays(res);
    if (res.awardedPoints > 0) {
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
    await loadRewardsSummary();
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
        actionHtml = `<button type="button" class="button button-primary button-small" data-open-reward-modal="guide">📖 Mở cẩm nang</button>`;
      } else if (item.code === "certificate-kotoba") {
        actionHtml = `<button type="button" class="button button-primary button-small" data-open-reward-modal="certificate">🏅 Xem chứng nhận</button>`;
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
    ? s.recentEvents.slice(0, 8).map((ev) => `
      <div class="reward-event-row">
        <span>${escapeHtml(ev.reason)}</span>
        <strong>+${ev.points} điểm</strong>
      </div>`).join("")
    : `<p class="book-list-empty">Chưa có lịch sử cộng điểm hôm nay.</p>`;

  container.innerHTML = `
    <div class="rewards-overview-card">
      <div class="rewards-wallet-main">
        <span class="eyebrow">VÍ ĐIỂM TỪ VỰNG</span>
        <div class="rewards-balance-row">
          <strong class="rewards-balance-num">🪙 ${s.pointsBalance} <small>điểm hiện có</small></strong>
          <span class="rewards-rank-pill">${escapeHtml(s.rank || "初級 · Tân binh Kotoba")}</span>
        </div>
        <div class="rewards-stats-strip">
          <span>Tổng đã tích: <b>${s.totalPointsEarned}</b> điểm</span>
          <span>Số câu đúng: <b>${s.totalCorrectAnswers}</b></span>
          <span>Hôm nay: <b>${s.dailyEarned} / ${s.dailyCap}</b> điểm</span>
        </div>
        <div class="rewards-daily-track" title="Giới hạn điểm thưởng mỗi ngày để khuyến khích ôn đều đặn">
          <i style="width:${dailyPct}%"></i>
        </div>
      </div>
      <div class="rewards-wallet-actions">
        <button type="button" class="button button-primary" data-go-games-from-rewards>🎮 Chơi game kiếm thêm điểm</button>
        <button type="button" class="button button-outline button-small" id="toggle-reward-rules">${rewardState.rulesOpen ? "Ẩn luật tính điểm ↑" : "ⓘ Xem cách tính điểm"}</button>
      </div>
    </div>

    <div class="rewards-rules-box" id="rewards-rules-box" ${rewardState.rulesOpen ? "" : "hidden"}>
      <h4>Quy tắc cộng điểm khi trả lời đúng từ vựng</h4>
      <ul>
        <li><strong>Điểm cơ bản theo chế độ:</strong> Thiên thạch Hán tự <b>+16</b> · Gõ cứu núi <b>+15</b> · Trảm ma ngữ vựng <b>+13</b> · Đảo chữ <b>+12</b> · Thám tử âm thanh <b>+12</b> · Phản xạ nhanh <b>+10</b> · Cung điện ký ức <b>+10</b> · Ghép thẻ <b>+8</b>.</li>
        <li><strong>Thưởng mức độ thuộc từ:</strong> Từ đánh dấu <b>Thuộc</b> được thưởng thêm <b>+50% điểm cơ bản</b>; từ <b>Sơ sơ</b> được thưởng thêm <b>+20%</b> (và từ đã thuộc sẽ xuất hiện ít hơn trong ôn tập thông minh).</li>
        <li><strong>Thưởng chuỗi Combo:</strong> từ ×3 đúng liên tiếp <b>+3</b>, từ ×5 <b>+6</b>, từ ×8 <b>+10</b>.</li>
        <li><strong>Thưởng tốc độ (Phản xạ nhanh):</strong> trả lời còn ≥ 8 giây <b>+5</b>, ≥ 4 giây <b>+2</b>.</li>
        <li><strong>Dùng gợi ý / Ôn lại câu sai:</strong> giảm còn tối thiểu <b>+4</b> điểm; cùng 1 từ trả lời từ lần thứ 3 trong ngày tối đa <b>+2</b> điểm.</li>
        <li><strong>Thưởng hoàn thành ván (≥ 3 câu):</strong> Đạt 100% <b>+35 điểm</b> · Đạt ≥ 80% <b>+20 điểm</b> (tối đa 500 điểm/ngày).</li>
      </ul>
    </div>

    <div class="rewards-section-head">
      <h2>Quà tặng có thể đổi</h2>
      <span>Trả lời đúng từ vựng trong bộ từ để tích lũy điểm</span>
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
  } else {
    const todayStr = new Intl.DateTimeFormat("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date());
    const userName = state.name || "Người học Kotoba";
    const totalPts = rewardState.summary?.totalPointsEarned || 0;
    body.innerHTML = `
      <div class="certificate-sheet">
        <span class="cert-seal">言</span>
        <p class="eyebrow">CHỨNG NHẬN KIÊN TRÌ · KOTOBA</p>
        <h2>Chứng Nhận Thành Tích Học Tập</h2>
        <p>Trân trọng ghi nhận học viên</p>
        <strong class="cert-name">${escapeHtml(userName)}</strong>
        <p>Đã tích lũy <b>${totalPts} điểm</b> qua quá trình rèn luyện từ vựng tiếng Nhật chuyên ngành IT trên Kotoba.</p>
        <div class="cert-footer">
          <span>Ngày cấp: ${escapeHtml(todayStr)}</span>
          <span>Danh hiệu: ${escapeHtml(rewardState.summary?.rank || "達人")}</span>
        </div>
      </div>`;
  }
  modal.hidden = false;
}

function bindRewardsEvents() {
  document.addEventListener("click", async (event) => {
    const panel = event.target.closest("#rewards-panel");
    if (!panel) return;

    if (event.target.closest("#toggle-reward-rules")) {
      rewardState.rulesOpen = !rewardState.rulesOpen;
      const box = $("#rewards-rules-box");
      if (box) box.hidden = !rewardState.rulesOpen;
      event.target.closest("#toggle-reward-rules").textContent = rewardState.rulesOpen ? "Ẩn luật tính điểm ↑" : "ⓘ Xem cách tính điểm";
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
      const modal = $("#reward-content-modal");
      if (modal) modal.hidden = true;
    }
  });
}

document.addEventListener("DOMContentLoaded", bindRewardsEvents);
