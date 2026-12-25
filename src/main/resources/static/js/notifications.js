const notificationsUi = {
  items: [],
  unreadCount: 0,
  open: false,
  loading: false,
  loaded: false,
  realtimeBound: false
};

function bindNotificationEvents() {
  const btn = $("#topbar-notif-btn");
  const popover = $("#notif-popover");
  if (!btn || !popover) return;

  btn.addEventListener("click", (event) => {
    event.stopPropagation();
    toggleNotificationPopover();
  });

  $("#notif-close-btn")?.addEventListener("click", () => setNotificationPopoverOpen(false));
  $("#notif-mark-all-btn")?.addEventListener("click", (event) => markAllNotificationsRead(event.currentTarget));
  $("#notif-list")?.addEventListener("click", handleNotificationClick);

  document.addEventListener("click", (event) => {
    if (!notificationsUi.open) return;
    if (event.target.closest("#topbar-notif-wrap")) return;
    setNotificationPopoverOpen(false);
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && notificationsUi.open) {
      setNotificationPopoverOpen(false);
    }
  });

  if (!notificationsUi.realtimeBound && window.kotobaRealtime?.on) {
    notificationsUi.realtimeBound = true;
    window.kotobaRealtime.on("notification", handleRealtimeNotification);
  }
}

function updateNotificationBadge(count) {
  const safeCount = Math.max(0, Number(count) || 0);
  notificationsUi.unreadCount = safeCount;

  const badge = $("#topbar-notif-badge");
  if (badge) {
    badge.textContent = safeCount > 99 ? "99+" : String(safeCount);
    badge.hidden = safeCount === 0;
  }

  const unreadPill = $("#notif-unread-label");
  if (unreadPill) {
    unreadPill.textContent = `${safeCount} chưa đọc`;
    unreadPill.hidden = safeCount === 0;
  }

  const markAllBtn = $("#notif-mark-all-btn");
  if (markAllBtn) {
    markAllBtn.hidden = safeCount === 0;
  }
}

function setNotificationPopoverOpen(open) {
  const btn = $("#topbar-notif-btn");
  const popover = $("#notif-popover");
  notificationsUi.open = Boolean(open);
  if (btn) btn.setAttribute("aria-expanded", String(notificationsUi.open));
  if (popover) popover.hidden = !notificationsUi.open;
  if (notificationsUi.open) {
    if (notificationsUi.loaded) {
      renderNotificationList();
    } else {
      loadNotifications(false);
    }
  }
}

function toggleNotificationPopover() {
  if (!state.authenticated) return;
  setNotificationPopoverOpen(!notificationsUi.open);
}

async function loadNotifications(silent = true, force = false) {
  if (!state.authenticated) return;
  if (!force && notificationsUi.loaded && silent) return;
  const listEl = $("#notif-list");
  if (!silent && listEl && !notificationsUi.items.length) {
    listEl.innerHTML = inlineLoadingMarkup("Đang tải thông báo…");
  }
  notificationsUi.loading = true;
  try {
    const res = await api("/api/notifications", { background: silent, etagCacheKey: "notifications-list" });
    notificationsUi.items = Array.isArray(res?.items) ? res.items : [];
    notificationsUi.loaded = true;
    updateNotificationBadge(res?.unreadCount ?? 0);
    renderNotificationList();
  } catch (error) {
    if (!silent) toast(error.message, "error");
  } finally {
    notificationsUi.loading = false;
  }
}

function resetNotificationsUi() {
  notificationsUi.items = [];
  notificationsUi.unreadCount = 0;
  notificationsUi.loaded = false;
  setNotificationPopoverOpen(false);
  updateNotificationBadge(0);
  const listEl = $("#notif-list");
  if (listEl) listEl.innerHTML = "";
}

function formatNotifRelativeTime(iso) {
  if (!iso) return "";
  const time = new Date(iso).getTime();
  if (!Number.isFinite(time)) return "";
  const diffSec = Math.max(0, Math.floor((Date.now() - time) / 1000));
  if (diffSec < 60) return "Vừa xong";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} phút trước`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} giờ trước`;
  if (diffSec < 7 * 86400) return `${Math.floor(diffSec / 86400)} ngày trước`;
  return new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short" }).format(new Date(time));
}

function renderNotificationList() {
  const listEl = $("#notif-list");
  if (!listEl) return;
  if (!notificationsUi.items.length) {
    listEl.innerHTML = `
      <div class="notif-empty">
        <span class="notif-empty-mark" aria-hidden="true">言</span>
        <strong>Chưa có thông báo nào</strong>
        <p>Khi có người học khác lưu sổ từ công khai của bạn, thông báo sẽ hiện tại đây.</p>
      </div>`;
    return;
  }

  listEl.innerHTML = notificationsUi.items.map((item) => {
    const unread = !item.isRead;
    const glyph = item.type === "BOOK_SAVED" ? "共" : "言";
    return `
      <button type="button" class="notif-item ${unread ? "is-unread" : ""}" data-notif-id="${item.id}" data-notif-type="${escapeHtml(item.type || "")}" data-notif-ref="${item.referenceId || ""}" data-notif-title="${escapeHtml(item.referenceTitle || "")}">
        <span class="notif-item-mark" aria-hidden="true">${glyph}</span>
        <span class="notif-item-body">
          <span class="notif-item-title">${escapeHtml(item.title || "Thông báo mới")}</span>
          <span class="notif-item-msg">${escapeHtml(item.message || "")}</span>
          <small class="notif-item-time">${escapeHtml(formatNotifRelativeTime(item.createdAt))}</small>
        </span>
        ${unread ? `<span class="notif-unread-dot" aria-label="Chưa đọc"></span>` : ""}
      </button>`;
  }).join("");
}

function handleRealtimeNotification(payload) {
  if (!state.authenticated || !payload?.notification) return;
  const incoming = payload.notification;
  notificationsUi.items = [
    incoming,
    ...notificationsUi.items.filter((item) => String(item.id) !== String(incoming.id))
  ].slice(0, 40);
  updateNotificationBadge(payload.unreadCount ?? (notificationsUi.unreadCount + 1));
  if (notificationsUi.open) {
    renderNotificationList();
  }
  if (incoming.message) {
    toast(incoming.message, "info", 5200);
  }
  if ($("#view-vocabulary")?.classList.contains("active") && typeof loadVocabulary === "function") {
    loadVocabulary(true);
  }
}

async function handleNotificationClick(event) {
  const row = event.target.closest("[data-notif-id]");
  if (!row) return;
  const notifId = Number(row.dataset.notifId);
  const type = row.dataset.notifType;
  const refTitle = row.dataset.notifTitle || "";

  const targetItem = notificationsUi.items.find((item) => Number(item.id) === notifId);
  if (targetItem && !targetItem.isRead) {
    targetItem.isRead = true;
    renderNotificationList();
    updateNotificationBadge(Math.max(0, notificationsUi.unreadCount - 1));
    api(`/api/notifications/${encodeURIComponent(notifId)}/read`, {
      method: "POST",
      body: JSON.stringify({}),
      background: true
    }).then((res) => {
      if (res && typeof res.unreadCount === "number") updateNotificationBadge(res.unreadCount);
    }).catch(() => {});
  }

  setNotificationPopoverOpen(false);
  if (type === "BOOK_SAVED") {
    if (refTitle) state.deckFilter = refTitle;
    if (typeof loadVocabulary === "function") {
      await navigate("vocabulary");
      await loadVocabulary(true);
      setVocabTab("list");
    }
  }
}

async function markAllNotificationsRead(triggerBtn = null) {
  await withButtonLoading(triggerBtn, "Đang xử lý…", async () => {
    try {
      await api("/api/notifications/read-all", { method: "POST", body: JSON.stringify({}) });
      notificationsUi.items = notificationsUi.items.map((item) => ({ ...item, isRead: true }));
      updateNotificationBadge(0);
      renderNotificationList();
      toast("Đã đánh dấu tất cả thông báo là đã đọc.", "success");
    } catch (error) {
      toast(error.message, "error");
    }
  });
}

window.bindNotificationEvents = bindNotificationEvents;
window.loadNotifications = loadNotifications;
window.updateNotificationBadge = updateNotificationBadge;
window.resetNotificationsUi = resetNotificationsUi;
