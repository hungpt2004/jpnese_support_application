const kaiwaState = {
  hub: null,
  activeTab: "random",
  drawerTab: "chat",
  activeRoom: null,
  searching: false,
  matchTimerId: null,
  matchPollId: null,
  matchStartedAt: 0,
  waitingRoomId: null,
  callStartedAt: 0,
  callTimerId: null,
  localStream: null,
  screenStream: null,
  micOn: true,
  camOn: true,
  screenSharing: false,
  peers: new Map(), // userId -> { pc, name, stream, micOn, camOn, screenSharing, isHost }
  chatMessages: [],
  celebrityData: null,
  realtimeBound: false,
  speechRec: null
};

const ICE_SERVERS = {
  iceServers: [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" }
  ]
};

function bindKaiwaEvents() {
  const view = $("#view-kaiwa");
  if (!view) return;

  view.addEventListener("click", (event) => {
    const tabBtn = event.target.closest("[data-kaiwa-tab]");
    if (tabBtn) {
      setKaiwaTab(tabBtn.dataset.kaiwaTab);
      return;
    }

    const drawerBtn = event.target.closest("[data-drawer-tab]");
    if (drawerBtn) {
      setKaiwaDrawerTab(drawerBtn.dataset.drawerTab);
      return;
    }

    const joinBtn = event.target.closest("[data-kaiwa-join]");
    if (joinBtn) {
      requestJoinKaiwaRoom(Number(joinBtn.dataset.kaiwaJoin));
      return;
    }

    const topupBtn = event.target.closest("[data-topup-coins]");
    if (topupBtn) {
      topUpKaiwaCoins(Number(topupBtn.dataset.topupCoins));
      return;
    }

    const hireBtn = event.target.closest("[data-hire-celeb]");
    if (hireBtn) {
      openCelebrityBookModal(hireBtn.dataset.hireCeleb);
      return;
    }

    const openBookingRoom = event.target.closest("[data-open-booking-room]");
    if (openBookingRoom) {
      reopenKaiwaRoom(Number(openBookingRoom.dataset.openBookingRoom));
      return;
    }

    const reactBtn = event.target.closest("[data-kaiwa-react]");
    if (reactBtn) {
      sendKaiwaReaction(reactBtn.dataset.kaiwaReact);
      return;
    }

    const quickJa = event.target.closest("[data-quick-ja]");
    if (quickJa) {
      sendKaiwaChatText(quickJa.dataset.quickJa);
      return;
    }

    const sendTopicBtn = event.target.closest("[data-send-topic-id]");
    if (sendTopicBtn) {
      const topic = (kaiwaState.hub?.topics || []).find((t) => t.id === sendTopicBtn.dataset.sendTopicId);
      if (topic) broadcastKaiwaTopic(topic);
      return;
    }

    const approveBtn = event.target.closest("[data-kaiwa-approve]");
    if (approveBtn) {
      moderateKaiwaMember("approve", Number(approveBtn.dataset.kaiwaApprove));
      return;
    }

    const rejectBtn = event.target.closest("[data-kaiwa-reject]");
    if (rejectBtn) {
      moderateKaiwaMember("reject", Number(rejectBtn.dataset.kaiwaReject));
      return;
    }

    const kickBtn = event.target.closest("[data-kaiwa-kick]");
    if (kickBtn) {
      moderateKaiwaMember("kick", Number(kickBtn.dataset.kaiwaKick));
      return;
    }

    const speakEl = event.target.closest("[data-kaiwa-speak]");
    if (speakEl && typeof speakJapaneseText === "function") {
      speakJapaneseText(speakEl.dataset.kaiwaSpeak);
    }
  });

  $("#kaiwa-start-match-btn")?.addEventListener("click", startRandomKaiwaMatch);
  $("#kaiwa-cancel-match-btn")?.addEventListener("click", cancelRandomKaiwaMatch);
  $("#kaiwa-cancel-wait-btn")?.addEventListener("click", cancelWaitingApproval);
  $("#kaiwa-refresh-rooms")?.addEventListener("click", loadKaiwaHub);
  $("#kaiwa-convert-pts-btn")?.addEventListener("click", convertRewardPointsToKaiwaCoins);
  $("#kaiwa-create-room-form")?.addEventListener("submit", createGroupKaiwaRoom);
  $("#kaiwa-join-code-form")?.addEventListener("submit", joinKaiwaRoomByCode);
  $("#kaiwa-book-close")?.addEventListener("click", () => { $("#kaiwa-book-modal").hidden = true; });
  $("#kaiwa-book-duration")?.addEventListener("change", updateBookingTotalText);
  $("#kaiwa-book-form")?.addEventListener("submit", submitCelebrityBooking);

  $("#kaiwa-host-pending-pill")?.addEventListener("click", () => setKaiwaDrawerTab("members"));
  $("#kaiwa-copy-code-btn")?.addEventListener("click", () => {
    const code = kaiwaState.activeRoom?.roomCode;
    if (!code) return;
    navigator.clipboard?.writeText(code)
      .then(() => toast(`Đã sao chép mã phòng: ${code}`, "success"))
      .catch(() => toast("Không sao chép được mã phòng.", "error"));
  });

  $("#kaiwa-chat-form")?.addEventListener("submit", (event) => {
    event.preventDefault();
    const input = $("#kaiwa-chat-input");
    const text = (input?.value || "").trim();
    if (!text) return;
    input.value = "";
    sendKaiwaChatText(text);
  });

  $("#kaiwa-quick-vocab-form")?.addEventListener("submit", saveQuickKaiwaVocab);
  $("#kaiwa-mic-btn")?.addEventListener("click", toggleKaiwaMic);
  $("#kaiwa-cam-btn")?.addEventListener("click", toggleKaiwaCam);
  $("#kaiwa-screen-btn")?.addEventListener("click", toggleKaiwaScreenShare);
  $("#kaiwa-next-topic-btn")?.addEventListener("click", cycleKaiwaTopic);
  $("#kaiwa-next-partner-btn")?.addEventListener("click", switchToNextRandomPartner);
  $("#kaiwa-leave-call-btn")?.addEventListener("click", leaveKaiwaCall);

  bindKaiwaRealtime();
}

function bindKaiwaRealtime() {
  if (kaiwaState.realtimeBound || !window.kotobaRealtime) return;
  kaiwaState.realtimeBound = true;
  const rt = window.kotobaRealtime;

  rt.on("connected", (msg) => {
    if ($("#kaiwa-online-count") && msg.onlineCount != null) {
      $("#kaiwa-online-count").textContent = String(msg.onlineCount);
    }
  });

  rt.on("kaiwa-match-found", (msg) => {
    if (!msg.room) return;
    showMatchSuccessAndEnter(msg.room, msg.initiatorUserId);
  });

  rt.on("kaiwa-join-request", (msg) => {
    if (!kaiwaState.activeRoom || Number(msg.roomId) !== Number(kaiwaState.activeRoom.id)) return;
    toast(`🔔 ${msg.requester?.name || "Một bạn"} vừa xin vào phòng Kaiwa!`, "info", 4200);
  });

  rt.on("kaiwa-join-approved", (msg) => {
    if (!msg.room) return;
    $("#kaiwa-waiting-overlay").hidden = true;
    kaiwaState.waitingRoomId = null;
    toast("✓ Chủ phòng đã duyệt! Đang vào cuộc gọi Kaiwa…", "success");
    enterKaiwaCallRoom(msg.room, msg.room.myUserId);
  });

  rt.on("kaiwa-join-rejected", (msg) => {
    if (Number(msg.roomId) !== Number(kaiwaState.waitingRoomId)) return;
    $("#kaiwa-waiting-overlay").hidden = true;
    kaiwaState.waitingRoomId = null;
    toast(`Yêu cầu vào phòng “${msg.roomTitle || ""}” đã bị từ chối.`, "error");
    loadKaiwaHub();
  });

  rt.on("kaiwa-kicked", (msg) => {
    if (!kaiwaState.activeRoom || Number(msg.roomId) !== Number(kaiwaState.activeRoom.id)) return;
    toast(msg.reason || "Chủ phòng đã mời bạn ra khỏi phòng.", "error", 4500);
    cleanupActiveCallLocalOnly();
    loadKaiwaHub();
  });

  rt.on("kaiwa-room-closed", (msg) => {
    if (Number(msg.roomId) === Number(kaiwaState.waitingRoomId)) {
      $("#kaiwa-waiting-overlay").hidden = true;
      kaiwaState.waitingRoomId = null;
      toast("Phòng đã đóng.", "info");
      loadKaiwaHub();
      return;
    }
    if (kaiwaState.activeRoom && Number(msg.roomId) === Number(kaiwaState.activeRoom.id)) {
      toast("Cuộc trò chuyện đã kết thúc (đối phương đã rời phòng).", "info");
      cleanupActiveCallLocalOnly();
      loadKaiwaHub();
    }
  });

  rt.on("kaiwa-room-updated", (msg) => {
    if (!kaiwaState.activeRoom || !msg.room || Number(msg.room.id) !== Number(kaiwaState.activeRoom.id)) return;
    kaiwaState.activeRoom = msg.room;
    syncCallRoomMetadata();
    renderKaiwaMembersDrawer();
  });

  rt.on("kaiwa-peer-joined", async (msg) => {
    if (!kaiwaState.activeRoom || Number(msg.roomId) !== Number(kaiwaState.activeRoom.id)) return;
    const myId = kaiwaState.activeRoom.myUserId;
    if (Number(msg.userId) === Number(myId)) return;
    appendSystemChat(`${msg.name || "Thành viên mới"} đã tham gia phòng.`);
    const shouldInitiate = Number(msg.initiatorUserId) === Number(myId) || Number(myId) > Number(msg.userId);
    await ensurePeerConnection(msg.userId, msg.name, shouldInitiate);
    renderVideoGrid();
  });

  rt.on("kaiwa-peer-left", (msg) => {
    if (!kaiwaState.activeRoom || Number(msg.roomId) !== Number(kaiwaState.activeRoom.id)) return;
    removePeerConnection(msg.userId);
    appendSystemChat(`${msg.name || "Thành viên"} đã ${msg.kicked ? "bị mời ra khỏi" : "rời"} phòng.`);
    renderVideoGrid();
  });

  rt.on("webrtc-offer", async (msg) => {
    if (!kaiwaState.activeRoom || Number(msg.roomId) !== Number(kaiwaState.activeRoom.id)) return;
    try {
      const peer = await ensurePeerConnection(msg.fromUserId, msg.fromName, false);
      await peer.pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
      const answer = await peer.pc.createAnswer();
      await peer.pc.setLocalDescription(answer);
      window.kotobaRealtime.send({
        type: "webrtc-answer",
        roomId: kaiwaState.activeRoom.id,
        targetUserId: msg.fromUserId,
        sdp: peer.pc.localDescription
      });
    } catch (err) {
      console.error("Failed handling WebRTC offer:", err);
    }
  });

  rt.on("webrtc-answer", async (msg) => {
    if (!kaiwaState.activeRoom || Number(msg.roomId) !== Number(kaiwaState.activeRoom.id)) return;
    const peer = kaiwaState.peers.get(String(msg.fromUserId));
    if (!peer) return;
    try {
      await peer.pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
    } catch (err) {
      console.error("Failed handling WebRTC answer:", err);
    }
  });

  rt.on("webrtc-ice", async (msg) => {
    if (!kaiwaState.activeRoom || Number(msg.roomId) !== Number(kaiwaState.activeRoom.id)) return;
    const peer = kaiwaState.peers.get(String(msg.fromUserId));
    if (!peer || !msg.candidate) return;
    try {
      await peer.pc.addIceCandidate(new RTCIceCandidate(msg.candidate));
    } catch {
      // Ignore late ICE candidates
    }
  });

  rt.on("kaiwa-media-state", (msg) => {
    if (!kaiwaState.activeRoom || Number(msg.roomId) !== Number(kaiwaState.activeRoom.id)) return;
    const peer = kaiwaState.peers.get(String(msg.userId));
    if (peer) {
      peer.micOn = Boolean(msg.micOn);
      peer.camOn = Boolean(msg.camOn);
      peer.screenSharing = Boolean(msg.screenSharing);
      renderVideoGrid();
    }
  });

  rt.on("kaiwa-chat", (msg) => {
    if (!kaiwaState.activeRoom || Number(msg.roomId) !== Number(kaiwaState.activeRoom.id)) return;
    appendChatBubble(msg.senderName, msg.message, Number(msg.senderId) === Number(kaiwaState.activeRoom.myUserId));
  });

  rt.on("kaiwa-reaction", (msg) => {
    if (!kaiwaState.activeRoom || Number(msg.roomId) !== Number(kaiwaState.activeRoom.id)) return;
    spawnKaiwaReaction(msg.emoji || "👏", msg.senderName || "");
  });

  rt.on("kaiwa-topic", (msg) => {
    if (!kaiwaState.activeRoom || Number(msg.roomId) !== Number(kaiwaState.activeRoom.id)) return;
    if (msg.topic) renderTopicRibbon(msg.topic);
  });
}

function setKaiwaTab(tab) {
  kaiwaState.activeTab = tab;
  document.querySelectorAll("[data-kaiwa-tab]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.kaiwaTab === tab);
  });
  document.querySelectorAll("[data-kaiwa-panel]").forEach((panel) => {
    panel.hidden = panel.dataset.kaiwaPanel !== tab;
  });
}

function setKaiwaDrawerTab(tab) {
  kaiwaState.drawerTab = tab;
  document.querySelectorAll("[data-drawer-tab]").forEach((btn) => {
    btn.classList.toggle("is-active", btn.dataset.drawerTab === tab);
  });
  document.querySelectorAll("[data-drawer-pane]").forEach((pane) => {
    pane.hidden = pane.dataset.drawerPane !== tab;
  });
}

async function loadKaiwaHub() {
  if (!state.authenticated) return;
  window.kotobaRealtime?.connect();
  try {
    const hub = await api("/api/kaiwa/hub");
    kaiwaState.hub = hub;
    renderKaiwaHub(hub);
  } catch (error) {
    toast(error.message, "error");
  }
}

function renderKaiwaHub(hub) {
  if ($("#kaiwa-coin-pill strong")) $("#kaiwa-coin-pill strong").textContent = String(hub.coinBalance ?? 0);
  if ($("#kaiwa-wallet-balance")) $("#kaiwa-wallet-balance").textContent = String(hub.coinBalance ?? 0);
  if ($("#kaiwa-reward-pts")) $("#kaiwa-reward-pts").textContent = String(hub.rewardPointsBalance ?? 0);
  if ($("#kaiwa-online-count")) $("#kaiwa-online-count").textContent = String(hub.onlineCount ?? 1);
  if ($("#kaiwa-searching-count")) $("#kaiwa-searching-count").textContent = String(hub.searchingCount ?? 0);

  const convertBtn = $("#kaiwa-convert-pts-btn");
  if (convertBtn) {
    convertBtn.disabled = (hub.rewardPointsBalance || 0) < 50;
  }

  // Group rooms list
  const rooms = Array.isArray(hub.rooms) ? hub.rooms : [];
  const roomsEl = $("#kaiwa-rooms-list");
  if (roomsEl) {
    roomsEl.innerHTML = rooms.map((room) => {
      const statusLabel = room.myStatus === "APPROVED"
        ? "✓ Đã tham gia — Vào lại"
        : room.myStatus === "PENDING"
          ? "⏳ Đang chờ chủ phòng duyệt"
          : room.requiresApproval
            ? "✋ Xin vào phòng (Chủ phòng duyệt)"
            : "📹 Tham gia ngay";
      return `
        <article class="kaiwa-room-card">
          <div class="kaiwa-room-card-top">
            <span class="trans-level-chip">${escapeHtml(room.jlptLevel)}</span>
            <span class="kaiwa-room-lock">${room.requiresApproval ? "🔒 Cần chủ phòng duyệt" : "🔓 Vào tự do"}</span>
          </div>
          <h3>${escapeHtml(room.title)}</h3>
          <p class="kaiwa-room-topic">${escapeHtml(room.topic)}</p>
          <div class="kaiwa-room-meta">
            <span>👑 Chủ phòng: <b>${escapeHtml(room.hostName)}</b></span>
            <span>👥 ${room.approvedCount} / ${room.maxParticipants} người · Mã: <code>${escapeHtml(room.roomCode)}</code></span>
          </div>
          <button type="button" class="button ${room.myStatus === "APPROVED" ? "button-primary" : "button-outline"} button-full" data-kaiwa-join="${room.id}">${statusLabel}</button>
        </article>`;
    }).join("");
    $("#kaiwa-rooms-empty").hidden = rooms.length > 0;
  }

  // Celebrities list
  const celebs = Array.isArray(hub.celebrities) ? hub.celebrities : [];
  const celebEl = $("#kaiwa-celebrities-grid");
  if (celebEl) {
    celebEl.innerHTML = celebs.map((c) => `
      <article class="kaiwa-celeb-card">
        <div class="kaiwa-celeb-head">
          <span class="kaiwa-celeb-avatar" style="background:${escapeHtml(c.accentColor)}22;border-color:${escapeHtml(c.accentColor)}55">${escapeHtml(c.avatarEmoji)}</span>
          <div>
            <strong>${escapeHtml(c.name)}</strong>
            <small>${escapeHtml(c.nameJa)} · ⭐ ${c.rating} (${c.sessionsCount} buổi)</small>
          </div>
          <span class="kaiwa-celeb-fee">🪙 ${c.feePer15Min} Xu/15p</span>
        </div>
        <p class="kaiwa-celeb-role">${escapeHtml(c.role)}</p>
        <p class="kaiwa-celeb-spec">Chuyên môn: <b>${escapeHtml(c.specialty)}</b> · Phù hợp <b>${escapeHtml(c.jlptFocus)}</b></p>
        <button type="button" class="button button-primary button-full" data-hire-celeb="${escapeHtml(c.code)}">📹 Đặt gọi Kaiwa 1-1 (${c.feePer15Min} Xu)</button>
      </article>`).join("");
  }

  const bookings = Array.isArray(hub.bookings) ? hub.bookings : [];
  const bookingSec = $("#kaiwa-bookings-section");
  const bookingList = $("#kaiwa-bookings-list");
  if (bookingSec && bookingList) {
    bookingSec.hidden = bookings.length === 0;
    bookingList.innerHTML = bookings.map((b) => `
      <div class="kaiwa-booking-row">
        <div>
          <strong>${escapeHtml(b.celebrityName)}</strong>
          <small>${b.durationMinutes} phút · ${b.feeCoins} Xu · Chủ đề: ${escapeHtml(b.topic)}</small>
        </div>
        ${b.roomId ? `<button type="button" class="button button-outline button-small" data-open-booking-room="${b.roomId}">Vào phòng VIP →</button>` : ""}
      </div>`).join("");
  }
}

/* ===== Game-Style Random Matchmaking Ring ===== */
async function startRandomKaiwaMatch() {
  if (!state.authenticated) return showAuth();
  window.kotobaRealtime?.connect();
  const jlptLevel = $("#kaiwa-match-level")?.value || "ANY";
  const callMode = $("#kaiwa-match-mode")?.value || "VIDEO";
  const topic = ($("#kaiwa-match-topic")?.value || "").trim();

  openMatchOverlay("Đang tìm bạn luyện Kaiwa tiếng Nhật…", "Hệ thống đang ghép ngẫu nhiên theo thời gian thực. Giữ tab mở để kết nối ngay!");

  try {
    const res = await api("/api/kaiwa/match/start", {
      method: "POST",
      body: JSON.stringify({ jlptLevel, callMode, topic })
    });
    if (res.status === "MATCHED" && res.room) {
      showMatchSuccessAndEnter(res.room, res.initiatorUserId);
    } else {
      startMatchStatusPoll();
    }
  } catch (error) {
    closeMatchOverlay();
    toast(error.message, "error");
  }
}

function openMatchOverlay(title, subtitle) {
  kaiwaState.searching = true;
  kaiwaState.matchStartedAt = Date.now();
  const overlay = $("#kaiwa-match-overlay");
  $("#kaiwa-spinner-stage")?.classList.remove("is-matched");
  $("#kaiwa-match-overlay-title").textContent = title;
  $("#kaiwa-match-overlay-sub").textContent = subtitle;
  $("#kaiwa-match-status-mini").textContent = "ĐANG TÌM ĐỐI TƯỢNG";
  $("#kaiwa-match-elapsed").textContent = "00:00";
  overlay.hidden = false;

  clearInterval(kaiwaState.matchTimerId);
  kaiwaState.matchTimerId = setInterval(() => {
    const sec = Math.max(0, Math.floor((Date.now() - kaiwaState.matchStartedAt) / 1000));
    const mm = String(Math.floor(sec / 60)).padStart(2, "0");
    const ss = String(sec % 60).padStart(2, "0");
    if ($("#kaiwa-match-elapsed")) $("#kaiwa-match-elapsed").textContent = `${mm}:${ss}`;
  }, 250);
}

function startMatchStatusPoll() {
  clearInterval(kaiwaState.matchPollId);
  kaiwaState.matchPollId = setInterval(async () => {
    if (!kaiwaState.searching) {
      clearInterval(kaiwaState.matchPollId);
      return;
    }
    try {
      const st = await api("/api/kaiwa/match/status");
      if (st.status === "IDLE" && kaiwaState.searching) {
        // Might have been matched by WebSocket right before poll tick
      }
    } catch {
      // ignore poll failure
    }
  }, 3500);
}

function closeMatchOverlay() {
  kaiwaState.searching = false;
  clearInterval(kaiwaState.matchTimerId);
  clearInterval(kaiwaState.matchPollId);
  if ($("#kaiwa-match-overlay")) $("#kaiwa-match-overlay").hidden = true;
}

async function cancelRandomKaiwaMatch() {
  closeMatchOverlay();
  try {
    await api("/api/kaiwa/match/cancel", { method: "POST" });
    toast("Đã hủy tìm đối tượng Kaiwa.", "info");
  } catch {
    // ignore
  }
}

function showMatchSuccessAndEnter(room, initiatorUserId) {
  kaiwaState.searching = false;
  clearInterval(kaiwaState.matchTimerId);
  clearInterval(kaiwaState.matchPollId);

  const overlay = $("#kaiwa-match-overlay");
  if (overlay) {
    overlay.hidden = false;
    $("#kaiwa-spinner-stage")?.classList.add("is-matched");
    $("#kaiwa-match-status-mini").textContent = "GHÉP THÀNH CÔNG!";
    $("#kaiwa-match-overlay-title").textContent = "🎉 Đã tìm thấy bạn luyện Kaiwa!";
    $("#kaiwa-match-overlay-sub").textContent = `${room.title} · Đang mở cuộc gọi FaceTime…`;
  }
  setTimeout(() => {
    if (overlay) overlay.hidden = true;
    enterKaiwaCallRoom(room, initiatorUserId);
  }, 950);
}

/* ===== Multi-User Rooms, Host Approval & Kick ===== */
async function createGroupKaiwaRoom(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const fd = new FormData(form);
  const payload = {
    title: String(fd.get("title") || "").trim(),
    topic: String(fd.get("topic") || "").trim(),
    jlptLevel: String(fd.get("jlptLevel") || "N3"),
    maxParticipants: Number(fd.get("maxParticipants") || 6),
    requiresApproval: Boolean(fd.get("requiresApproval")),
    callMode: "VIDEO"
  };
  try {
    const room = await api("/api/kaiwa/rooms", { method: "POST", body: JSON.stringify(payload) });
    form.reset();
    await enterKaiwaCallRoom(room, room.hostUserId);
    toast(`Đã tạo phòng “${room.title}” (Mã: ${room.roomCode}).`, "success");
  } catch (error) {
    toast(error.message, "error");
  }
}

async function joinKaiwaRoomByCode(event) {
  event.preventDefault();
  const code = ($("#kaiwa-join-code-input")?.value || "").trim().toUpperCase();
  if (!code) return;
  try {
    const res = await api("/api/kaiwa/rooms/join-code", { method: "POST", body: JSON.stringify({ roomCode: code }) });
    handleJoinRoomResult(res);
  } catch (error) {
    toast(error.message, "error");
  }
}

async function requestJoinKaiwaRoom(roomId) {
  try {
    const res = await api(`/api/kaiwa/rooms/${encodeURIComponent(roomId)}/request-join`, { method: "POST" });
    handleJoinRoomResult(res);
  } catch (error) {
    toast(error.message, "error");
  }
}

async function reopenKaiwaRoom(roomId) {
  try {
    const room = await api(`/api/kaiwa/rooms/${encodeURIComponent(roomId)}`);
    await enterKaiwaCallRoom(room, room.myUserId);
  } catch (error) {
    toast(error.message, "error");
  }
}

function handleJoinRoomResult(res) {
  if (res.status === "APPROVED" && res.room) {
    enterKaiwaCallRoom(res.room, res.room.myUserId);
    return;
  }
  if (res.status === "PENDING" && res.room) {
    kaiwaState.waitingRoomId = res.room.id;
    window.kotobaRealtime?.send({ type: "kaiwa-subscribe", roomId: res.room.id });
    $("#kaiwa-waiting-room-name").textContent = `Đã gửi yêu cầu tới chủ phòng ${res.room.hostName} để vào “${res.room.title}”.`;
    $("#kaiwa-waiting-overlay").hidden = false;
  }
}

async function cancelWaitingApproval() {
  const rid = kaiwaState.waitingRoomId;
  kaiwaState.waitingRoomId = null;
  $("#kaiwa-waiting-overlay").hidden = true;
  if (rid) {
    window.kotobaRealtime?.send({ type: "kaiwa-unsubscribe", roomId: rid });
    try {
      await api(`/api/kaiwa/rooms/${encodeURIComponent(rid)}/leave`, { method: "POST" });
    } catch {
      // ignore
    }
  }
  loadKaiwaHub();
}

async function moderateKaiwaMember(action, targetUserId) {
  if (!kaiwaState.activeRoom || !targetUserId) return;
  const rid = kaiwaState.activeRoom.id;
  try {
    const updated = await api(`/api/kaiwa/rooms/${encodeURIComponent(rid)}/${action}/${encodeURIComponent(targetUserId)}`, {
      method: "POST"
    });
    kaiwaState.activeRoom = updated;
    syncCallRoomMetadata();
    renderKaiwaMembersDrawer();
    const labelMap = {
      approve: "✓ Đã duyệt thành viên vào phòng!",
      reject: "Đã từ chối yêu cầu.",
      kick: "Đã mời thành viên ra khỏi phòng."
    };
    toast(labelMap[action] || "Đã cập nhật phòng.", "success");
  } catch (error) {
    toast(error.message, "error");
  }
}

/* ===== Paid Celebrity Wallet & Booking ===== */
async function topUpKaiwaCoins(amount) {
  try {
    const res = await api("/api/kaiwa/wallet/topup", { method: "POST", body: JSON.stringify({ amount }) });
    toast(`🪙 Đã nạp +${amount} Xu Kaiwa! Số dư: ${res.coinBalance} Xu.`, "reward");
    loadKaiwaHub();
  } catch (error) {
    toast(error.message, "error");
  }
}

async function convertRewardPointsToKaiwaCoins() {
  try {
    const res = await api("/api/kaiwa/wallet/convert-points", { method: "POST", body: JSON.stringify({ points: 50 }) });
    toast(`🪙 Đã đổi 50 điểm từ vựng → +50 Xu Kaiwa!`, "reward");
    if (typeof loadRewardsSummary === "function") loadRewardsSummary();
    loadKaiwaHub();
  } catch (error) {
    toast(error.message, "error");
  }
}

function openCelebrityBookModal(code) {
  const celeb = (kaiwaState.hub?.celebrities || []).find((c) => c.code === code);
  if (!celeb) return;
  kaiwaState.celebrityData = celeb;
  $("#kaiwa-book-code").value = celeb.code;
  $("#kaiwa-book-head").innerHTML = `
    <span class="kaiwa-celeb-avatar" style="font-size:32px">${escapeHtml(celeb.avatarEmoji)}</span>
    <div>
      <strong>${escapeHtml(celeb.name)}</strong>
      <small>${escapeHtml(celeb.role)}</small>
    </div>`;
  $("#kaiwa-book-topic").value = celeb.specialty;
  updateBookingTotalText();
  $("#kaiwa-book-modal").hidden = false;
}

function updateBookingTotalText() {
  const celeb = kaiwaState.celebrityData;
  if (!celeb) return;
  const dur = Number($("#kaiwa-book-duration")?.value || 15);
  const total = celeb.feePer15Min * (dur / 15);
  $("#kaiwa-book-total").innerHTML = `Tổng chi phí: <strong>${total} Xu</strong> (${dur} phút)`;
}

async function submitCelebrityBooking(event) {
  event.preventDefault();
  const payload = {
    celebrityCode: $("#kaiwa-book-code")?.value,
    durationMinutes: Number($("#kaiwa-book-duration")?.value || 15),
    topic: ($("#kaiwa-book-topic")?.value || "").trim()
  };
  try {
    const res = await api("/api/kaiwa/celebrities/book", { method: "POST", body: JSON.stringify(payload) });
    $("#kaiwa-book-modal").hidden = true;
    toast(`⭐ Đặt lịch thành công (-${res.booking.feeCoins} Xu)! Đang kết nối cuộc gọi VIP…`, "reward");
    await enterKaiwaCallRoom(res.room, res.room.myUserId);
  } catch (error) {
    toast(error.message, "error");
  }
}

/* ===== Messenger / FaceTime Call Stage + WebRTC ===== */
async function enterKaiwaCallRoom(room, initiatorUserId) {
  cleanupPeersOnly();
  kaiwaState.activeRoom = room;
  kaiwaState.chatMessages = [];
  kaiwaState.screenSharing = false;
  kaiwaState.callStartedAt = Date.now();

  $("#kaiwa-hub").hidden = true;
  $("#kaiwa-call-stage").hidden = false;
  $("#kaiwa-chat-log").innerHTML = "";
  setKaiwaDrawerTab("chat");

  const isRandom = room.roomType === "RANDOM";
  const isCelebrity = room.roomType === "CELEBRITY";
  $("#kaiwa-next-partner-btn").hidden = !isRandom;

  syncCallRoomMetadata();
  renderTopicSideList();
  if (room.starterTopic) renderTopicRibbon(room.starterTopic);
  renderKaiwaMembersDrawer();

  window.kotobaRealtime?.connect();
  window.kotobaRealtime?.send({ type: "kaiwa-subscribe", roomId: room.id });

  await startLocalMedia(room.callMode !== "VOICE");

  clearInterval(kaiwaState.callTimerId);
  kaiwaState.callTimerId = setInterval(() => {
    const sec = Math.max(0, Math.floor((Date.now() - kaiwaState.callStartedAt) / 1000));
    const mm = String(Math.floor(sec / 60)).padStart(2, "0");
    const ss = String(sec % 60).padStart(2, "0");
    if ($("#kaiwa-call-timer")) $("#kaiwa-call-timer").textContent = `${mm}:${ss}`;
  }, 1000);

  if (isCelebrity && room.celebrity) {
    appendSystemChat(`Buổi Kaiwa 1-1 cùng ${room.celebrity.name} đã bắt đầu!`);
    appendChatBubble(room.celebrity.nameJa, `${room.celebrity.greetingJa}\n(${room.celebrity.greetingVi})`, false);
    if (typeof speakJapaneseText === "function") {
      speakJapaneseText(room.celebrity.greetingJa);
    }
  } else {
    appendSystemChat(`Đã vào phòng (${room.roomCode}). Nhắn tin hoặc nói tiếng Nhật trực tiếp!`);
    const myId = room.myUserId;
    const otherPeers = (room.peers || []).filter((p) => Number(p.userId) !== Number(myId));
    for (const peer of otherPeers) {
      const shouldInitiate = Number(initiatorUserId) === Number(myId) || Number(myId) > Number(peer.userId);
      await ensurePeerConnection(peer.userId, peer.name, shouldInitiate);
    }
  }
  renderVideoGrid();
}

function syncCallRoomMetadata() {
  const room = kaiwaState.activeRoom;
  if (!room) return;
  const badgeMap = { RANDOM: "🎲 Ghép ngẫu nhiên 1-1", CELEBRITY: "⭐ Mentor VIP 1-1", GROUP: "👥 Phòng nhóm" };
  $("#kaiwa-call-type-badge").textContent = badgeMap[room.roomType] || "Kaiwa";
  $("#kaiwa-call-title").textContent = room.title;
  $("#kaiwa-call-sub").textContent = `${room.jlptLevel} · ${room.topic}`;
  $("#kaiwa-call-code").textContent = room.roomCode;

  const pendingCount = Array.isArray(room.pendingRequests) ? room.pendingRequests.length : 0;
  const pendingPill = $("#kaiwa-host-pending-pill");
  if (pendingPill) {
    pendingPill.hidden = !(room.isHost && pendingCount > 0);
    $("#kaiwa-pending-count").textContent = String(pendingCount);
  }
  $("#kaiwa-drawer-member-badge").textContent = String((room.peers || []).length || 1);
}

async function startLocalMedia(wantVideo) {
  stopLocalMedia();
  if (!navigator.mediaDevices?.getUserMedia) {
    kaiwaState.micOn = false;
    kaiwaState.camOn = false;
    updateMediaDockButtons();
    return;
  }
  try {
    kaiwaState.localStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: wantVideo });
    kaiwaState.micOn = true;
    kaiwaState.camOn = wantVideo;
  } catch {
    try {
      kaiwaState.localStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      kaiwaState.micOn = true;
      kaiwaState.camOn = false;
      toast("Không mở được camera — cuộc gọi tiếp tục ở chế độ âm thanh.", "info");
    } catch {
      kaiwaState.localStream = null;
      kaiwaState.micOn = false;
      kaiwaState.camOn = false;
      toast("Trình duyệt chưa cấp quyền micro/camera — bạn vẫn có thể nghe & nhắn tin trong phòng.", "info");
    }
  }
  updateMediaDockButtons();
}

function stopLocalMedia() {
  if (kaiwaState.screenStream) {
    kaiwaState.screenStream.getTracks().forEach((t) => t.stop());
    kaiwaState.screenStream = null;
  }
  if (kaiwaState.localStream) {
    kaiwaState.localStream.getTracks().forEach((t) => t.stop());
    kaiwaState.localStream = null;
  }
  kaiwaState.screenSharing = false;
}

async function ensurePeerConnection(peerUserId, peerName, shouldInitiate) {
  const key = String(peerUserId);
  if (kaiwaState.peers.has(key)) return kaiwaState.peers.get(key);

  const pc = new RTCPeerConnection(ICE_SERVERS);
  const remoteStream = new MediaStream();
  const peerObj = {
    userId: peerUserId,
    name: peerName || `Bạn học #${peerUserId}`,
    pc,
    stream: remoteStream,
    micOn: true,
    camOn: true,
    screenSharing: false
  };
  kaiwaState.peers.set(key, peerObj);

  if (kaiwaState.localStream) {
    kaiwaState.localStream.getTracks().forEach((track) => {
      pc.addTrack(track, kaiwaState.localStream);
    });
  }

  pc.ontrack = (event) => {
    const incoming = event.streams?.[0];
    if (incoming) {
      incoming.getTracks().forEach((t) => {
        if (!remoteStream.getTracks().some((ex) => ex.id === t.id)) remoteStream.addTrack(t);
      });
    } else if (event.track) {
      remoteStream.addTrack(event.track);
    }
    renderVideoGrid();
  };

  pc.onicecandidate = (event) => {
    if (event.candidate && kaiwaState.activeRoom) {
      window.kotobaRealtime?.send({
        type: "webrtc-ice",
        roomId: kaiwaState.activeRoom.id,
        targetUserId: peerUserId,
        candidate: event.candidate
      });
    }
  };

  if (shouldInitiate) {
    try {
      const offer = await pc.createOffer({ offerToReceiveAudio: true, offerToReceiveVideo: true });
      await pc.setLocalDescription(offer);
      window.kotobaRealtime?.send({
        type: "webrtc-offer",
        roomId: kaiwaState.activeRoom.id,
        targetUserId: peerUserId,
        sdp: pc.localDescription
      });
    } catch (err) {
      console.error("Failed creating WebRTC offer:", err);
    }
  }

  return peerObj;
}

function removePeerConnection(peerUserId) {
  const key = String(peerUserId);
  const peer = kaiwaState.peers.get(key);
  if (!peer) return;
  try {
    peer.pc.close();
  } catch {
    // ignore
  }
  kaiwaState.peers.delete(key);
}

function cleanupPeersOnly() {
  kaiwaState.peers.forEach((peer) => {
    try {
      peer.pc.close();
    } catch {
      // ignore
    }
  });
  kaiwaState.peers.clear();
}

function renderVideoGrid() {
  const grid = $("#kaiwa-video-grid");
  const room = kaiwaState.activeRoom;
  if (!grid || !room) return;

  const myName = state.name || "Bạn";
  const cards = [];

  // If Celebrity VIP call, show Celebrity Persona stage tile
  if (room.roomType === "CELEBRITY" && room.celebrity) {
    const c = room.celebrity;
    cards.push(`
      <article class="kaiwa-video-tile is-celebrity">
        <div class="kaiwa-celeb-stage">
          <div class="kaiwa-celeb-orb">${escapeHtml(c.avatarEmoji)}</div>
          <strong>${escapeHtml(c.name)}</strong>
          <small>${escapeHtml(c.nameJa)} · Mentor đang kết nối</small>
          <p class="kaiwa-celeb-sub" lang="ja">${escapeHtml(c.greetingJa)}</p>
          <div class="kaiwa-celeb-stage-btns">
            <button type="button" class="mini-action-btn" data-kaiwa-speak="${escapeHtml(c.greetingJa)}">🔊 Nghe chào</button>
          </div>
        </div>
        <div class="kaiwa-tile-label"><span>⭐ ${escapeHtml(c.nameJa)}</span><span>🔊</span></div>
      </article>`);
  }

  // Remote peers
  const remotePeers = room.peers?.filter((p) => Number(p.userId) !== Number(room.myUserId)) || [];
  remotePeers.forEach((rp) => {
    const conn = kaiwaState.peers.get(String(rp.userId));
    const hasVideoTrack = Boolean(conn?.stream?.getVideoTracks()?.some((t) => t.readyState === "live") && (conn.camOn || conn.screenSharing));
    const micOn = conn ? conn.micOn : true;
    const kickHtml = room.isHost
      ? `<button type="button" class="kaiwa-tile-kick" data-kaiwa-kick="${rp.userId}" title="Xóa người này khỏi phòng">✕ Mời ra</button>`
      : "";
    cards.push(`
      <article class="kaiwa-video-tile" data-peer-tile="${rp.userId}">
        <video class="kaiwa-video-el" autoplay playsinline data-remote-video="${rp.userId}" ${hasVideoTrack ? "" : "hidden"}></video>
        <div class="kaiwa-avatar-fallback" ${hasVideoTrack ? "hidden" : ""}>
          <span>${escapeHtml((rp.name || "U").charAt(0).toUpperCase())}</span>
          <small>Đang kết nối âm thanh / video</small>
        </div>
        ${kickHtml}
        <div class="kaiwa-tile-label">
          <span>${rp.isHost ? "👑 " : ""}${escapeHtml(rp.name)}</span>
          <span>${micOn ? "🎙" : "🔇"}</span>
        </div>
      </article>`);
  });

  // Waiting hint if Group Room currently only has Host
  if (room.roomType === "GROUP" && remotePeers.length === 0) {
    cards.push(`
      <article class="kaiwa-video-tile is-waiting-peer">
        <div class="kaiwa-avatar-fallback">
          <span>👥</span>
          <strong>Đang chờ thành viên khác</strong>
          <small>Chia sẻ mã phòng <code>${escapeHtml(room.roomCode)}</code> để mời bạn bè cùng vào gọi!</small>
        </div>
      </article>`);
  }

  // Local self tile
  const showLocalVideo = Boolean((kaiwaState.camOn || kaiwaState.screenSharing) && kaiwaState.localStream?.getVideoTracks()?.length);
  cards.push(`
    <article class="kaiwa-video-tile is-self">
      <video class="kaiwa-video-el is-mirror" id="kaiwa-local-video" autoplay playsinline muted ${showLocalVideo ? "" : "hidden"}></video>
      <div class="kaiwa-avatar-fallback" ${showLocalVideo ? "hidden" : ""}>
        <span>${escapeHtml(myName.charAt(0).toUpperCase())}</span>
        <small>${kaiwaState.camOn ? "Camera đang tắt" : "Chế độ chỉ âm thanh"}</small>
      </div>
      <div class="kaiwa-tile-label">
        <span>${room.isHost ? "👑 " : ""}${escapeHtml(myName)} (Bạn)</span>
        <span>${kaiwaState.micOn ? "🎙" : "🔇"}</span>
      </div>
    </article>`);

  grid.classList.toggle("is-single", cards.length === 1);
  grid.classList.toggle("is-duo", cards.length === 2);
  grid.innerHTML = cards.join("");

  // Attach MediaStreams to <video> DOM nodes
  const localVideo = $("#kaiwa-local-video");
  if (localVideo && showLocalVideo) {
    localVideo.srcObject = kaiwaState.screenSharing && kaiwaState.screenStream
      ? kaiwaState.screenStream
      : kaiwaState.localStream;
  }

  remotePeers.forEach((rp) => {
    const conn = kaiwaState.peers.get(String(rp.userId));
    const vEl = grid.querySelector(`[data-remote-video="${rp.userId}"]`);
    if (vEl && conn?.stream) {
      vEl.srcObject = conn.stream;
    }
  });
}

function renderKaiwaMembersDrawer() {
  const room = kaiwaState.activeRoom;
  if (!room) return;
  const approvedList = $("#kaiwa-approved-list");
  const pendingSec = $("#kaiwa-pending-section");
  const pendingList = $("#kaiwa-pending-list");

  const peers = room.peers || [];
  if (approvedList) {
    approvedList.innerHTML = peers.map((p) => `
      <div class="kaiwa-member-row">
        <span>${p.isHost ? "👑 " : "👤 "}${escapeHtml(p.name)}${Number(p.userId) === Number(room.myUserId) ? " (Bạn)" : ""}</span>
        ${room.isHost && Number(p.userId) !== Number(room.myUserId)
          ? `<button type="button" class="kaiwa-kick-btn" data-kaiwa-kick="${p.userId}">✕ Xóa</button>`
          : ""}
      </div>`).join("");
  }

  const pending = room.pendingRequests || [];
  if (pendingSec && pendingList) {
    pendingSec.hidden = !(room.isHost && pending.length > 0);
    pendingList.innerHTML = pending.map((req) => `
      <div class="kaiwa-member-row is-pending">
        <span>✋ <b>${escapeHtml(req.name)}</b> xin vào phòng</span>
        <div class="kaiwa-approve-actions">
          <button type="button" class="kaiwa-approve-btn" data-kaiwa-approve="${req.userId}">✓ Duyệt</button>
          <button type="button" class="kaiwa-reject-btn" data-kaiwa-reject="${req.userId}">✕</button>
        </div>
      </div>`).join("");
  }
}

function updateMediaDockButtons() {
  const micBtn = $("#kaiwa-mic-btn");
  const camBtn = $("#kaiwa-cam-btn");
  const scrBtn = $("#kaiwa-screen-btn");
  if (micBtn) {
    micBtn.classList.toggle("is-on", kaiwaState.micOn);
    micBtn.classList.toggle("is-off", !kaiwaState.micOn);
    micBtn.querySelector("span").textContent = kaiwaState.micOn ? "Mic bật" : "Mic tắt";
  }
  if (camBtn) {
    camBtn.classList.toggle("is-on", kaiwaState.camOn);
    camBtn.classList.toggle("is-off", !kaiwaState.camOn);
    camBtn.querySelector("span").textContent = kaiwaState.camOn ? "Cam bật" : "Cam tắt";
  }
  if (scrBtn) {
    scrBtn.classList.toggle("is-on", kaiwaState.screenSharing);
    scrBtn.querySelector("span").textContent = kaiwaState.screenSharing ? "Đang chia sẻ" : "Chia sẻ";
  }
  if (kaiwaState.activeRoom) {
    window.kotobaRealtime?.send({
      type: "kaiwa-media-state",
      roomId: kaiwaState.activeRoom.id,
      micOn: kaiwaState.micOn,
      camOn: kaiwaState.camOn,
      screenSharing: kaiwaState.screenSharing
    });
  }
}

function toggleKaiwaMic() {
  kaiwaState.micOn = !kaiwaState.micOn;
  kaiwaState.localStream?.getAudioTracks().forEach((t) => { t.enabled = kaiwaState.micOn; });
  updateMediaDockButtons();
  renderVideoGrid();
}

function toggleKaiwaCam() {
  if (!kaiwaState.localStream?.getVideoTracks()?.length) {
    toast("Thiết bị chưa có camera hoặc chưa cấp quyền.", "info");
    return;
  }
  kaiwaState.camOn = !kaiwaState.camOn;
  kaiwaState.localStream.getVideoTracks().forEach((t) => { t.enabled = kaiwaState.camOn; });
  updateMediaDockButtons();
  renderVideoGrid();
}

async function toggleKaiwaScreenShare() {
  if (kaiwaState.screenSharing) {
    stopScreenShareInternal();
    return;
  }
  if (!navigator.mediaDevices?.getDisplayMedia) {
    toast("Trình duyệt không hỗ trợ chia sẻ màn hình.", "error");
    return;
  }
  try {
    const scr = await navigator.mediaDevices.getDisplayMedia({ video: true });
    kaiwaState.screenStream = scr;
    kaiwaState.screenSharing = true;
    const screenTrack = scr.getVideoTracks()[0];
    kaiwaState.peers.forEach((peer) => {
      const sender = peer.pc.getSenders().find((s) => s.track?.kind === "video");
      if (sender) sender.replaceTrack(screenTrack);
    });
    screenTrack.onended = () => stopScreenShareInternal();
    updateMediaDockButtons();
    renderVideoGrid();
  } catch {
    toast("Đã hủy chia sẻ màn hình.", "info");
  }
}

function stopScreenShareInternal() {
  if (kaiwaState.screenStream) {
    kaiwaState.screenStream.getTracks().forEach((t) => t.stop());
    kaiwaState.screenStream = null;
  }
  kaiwaState.screenSharing = false;
  const camTrack = kaiwaState.localStream?.getVideoTracks()?.[0] || null;
  kaiwaState.peers.forEach((peer) => {
    const sender = peer.pc.getSenders().find((s) => s.track?.kind === "video");
    if (sender && camTrack) sender.replaceTrack(camTrack);
  });
  updateMediaDockButtons();
  renderVideoGrid();
}

async function sendKaiwaChatText(text) {
  const room = kaiwaState.activeRoom;
  if (!room || !text) return;
  if (room.roomType === "CELEBRITY") {
    appendChatBubble(state.name || "Bạn", text, true);
    try {
      const res = await api("/api/kaiwa/celebrities/reply", {
        method: "POST",
        body: JSON.stringify({ roomId: room.id, message: text })
      });
      const celebName = room.celebrity?.nameJa || "Mentor";
      appendChatBubble(celebName, `${res.replyJa}${res.feedback ? `\n💡 Góp ý: ${res.feedback}` : ""}`, false);
      if (typeof speakJapaneseText === "function" && res.replyJa) speakJapaneseText(res.replyJa);
    } catch (error) {
      toast(error.message, "error");
    }
    return;
  }

  if (window.kotobaRealtime?.isConnected()) {
    window.kotobaRealtime.send({ type: "kaiwa-chat", roomId: room.id, message: text });
  } else {
    appendChatBubble(state.name || "Bạn", text, true);
  }
}

function appendChatBubble(sender, message, isMe) {
  const log = $("#kaiwa-chat-log");
  if (!log) return;
  const row = document.createElement("div");
  row.className = `kaiwa-chat-msg ${isMe ? "is-me" : ""}`;
  row.innerHTML = `<small>${escapeHtml(sender || "Bạn")}</small><p>${escapeHtml(message).replace(/\n/g, "<br>")}</p>`;
  log.appendChild(row);
  log.scrollTop = log.scrollHeight;
}

function appendSystemChat(text) {
  const log = $("#kaiwa-chat-log");
  if (!log) return;
  const row = document.createElement("div");
  row.className = "kaiwa-chat-sys";
  row.textContent = text;
  log.appendChild(row);
  log.scrollTop = log.scrollHeight;
}

function sendKaiwaReaction(emoji) {
  const room = kaiwaState.activeRoom;
  if (!room) return;
  if (window.kotobaRealtime?.isConnected() && room.roomType !== "CELEBRITY") {
    window.kotobaRealtime.send({ type: "kaiwa-reaction", roomId: room.id, emoji });
  } else {
    spawnKaiwaReaction(emoji, state.name || "");
  }
}

function spawnKaiwaReaction(emoji, senderName) {
  const layer = $("#kaiwa-reaction-layer");
  if (!layer) return;
  const item = document.createElement("span");
  item.className = "kaiwa-react-float";
  item.textContent = senderName ? `${emoji} ${senderName}` : emoji;
  item.style.left = `${14 + Math.random() * 68}%`;
  layer.appendChild(item);
  setTimeout(() => item.remove(), 2100);
}

function renderTopicSideList() {
  const el = $("#kaiwa-topic-list");
  if (!el) return;
  const topics = kaiwaState.hub?.topics || [];
  el.innerHTML = topics.map((t) => `
    <article class="kaiwa-topic-card">
      <div class="kaiwa-topic-card-head">
        <span class="trans-level-chip">${escapeHtml(t.level)}</span>
        <strong>${escapeHtml(t.title)}</strong>
      </div>
      <p lang="ja">${escapeHtml(t.promptJa)}</p>
      <small>${escapeHtml(t.promptVi)}</small>
      <button type="button" class="button button-outline button-small" data-send-topic-id="${escapeHtml(t.id)}">🎲 Đưa lên màn hình gọi</button>
    </article>`).join("");
}

function cycleKaiwaTopic() {
  const topics = kaiwaState.hub?.topics || [];
  if (!topics.length) return;
  const randomTopic = topics[Math.floor(Math.random() * topics.length)];
  broadcastKaiwaTopic(randomTopic);
}

function broadcastKaiwaTopic(topic) {
  const room = kaiwaState.activeRoom;
  if (!room) return;
  if (window.kotobaRealtime?.isConnected() && room.roomType !== "CELEBRITY") {
    window.kotobaRealtime.send({ type: "kaiwa-topic", roomId: room.id, topic });
  } else {
    renderTopicRibbon(topic);
  }
}

function renderTopicRibbon(topic) {
  const el = $("#kaiwa-topic-ribbon");
  if (!el || !topic) return;
  el.hidden = false;
  el.innerHTML = `
    <div class="kaiwa-topic-ribbon-copy">
      <span class="trans-level-chip">${escapeHtml(topic.level || "Kaiwa")}</span>
      <div>
        <strong lang="ja">${escapeHtml(topic.promptJa || "")}</strong>
        <small>${escapeHtml(topic.promptVi || "")}</small>
      </div>
    </div>
    <button type="button" class="mini-action-btn" data-kaiwa-speak="${escapeHtml(topic.promptJa || "")}">🔊 Nghe câu gợi ý</button>`;
}

async function saveQuickKaiwaVocab(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const fd = new FormData(form);
  const japanese = String(fd.get("japanese") || "").trim();
  if (!japanese) return;
  try {
    await api("/api/vocabulary", {
      method: "POST",
      body: JSON.stringify({
        setName: "Kaiwa Notes",
        japanese,
        reading: String(fd.get("reading") || "").trim(),
        vietnamese: String(fd.get("vietnamese") || "").trim(),
        example: ""
      })
    });
    form.reset();
    toast(`Đã lưu “${japanese}” vào sổ “Kaiwa Notes”!`, "success");
    if (typeof loadVocabulary === "function") loadVocabulary();
  } catch (error) {
    toast(error.message, "error");
  }
}

async function switchToNextRandomPartner() {
  const currentRoomId = kaiwaState.activeRoom?.id || null;
  cleanupActiveCallLocalOnly();
  const jlptLevel = $("#kaiwa-match-level")?.value || "ANY";
  const callMode = $("#kaiwa-match-mode")?.value || "VIDEO";
  const topic = ($("#kaiwa-match-topic")?.value || "").trim();
  openMatchOverlay("Đang ghép đôi với người khác…", "Đang tìm một bạn luyện Kaiwa mới phù hợp với bạn!");
  try {
    const res = await api("/api/kaiwa/match/next", {
      method: "POST",
      body: JSON.stringify({ currentRoomId, jlptLevel, callMode, topic })
    });
    if (res.status === "MATCHED" && res.room) {
      showMatchSuccessAndEnter(res.room, res.initiatorUserId);
    } else {
      startMatchStatusPoll();
    }
  } catch (error) {
    closeMatchOverlay();
    toast(error.message, "error");
  }
}

async function leaveKaiwaCall() {
  const rid = kaiwaState.activeRoom?.id;
  cleanupActiveCallLocalOnly();
  if (rid) {
    window.kotobaRealtime?.send({ type: "kaiwa-unsubscribe", roomId: rid });
    try {
      await api(`/api/kaiwa/rooms/${encodeURIComponent(rid)}/leave`, { method: "POST" });
    } catch {
      // ignore if room already closed
    }
  }
  toast("Đã rời cuộc gọi Kaiwa.", "info");
  loadKaiwaHub();
}

function cleanupActiveCallLocalOnly() {
  clearInterval(kaiwaState.callTimerId);
  cleanupPeersOnly();
  stopLocalMedia();
  kaiwaState.activeRoom = null;
  if ($("#kaiwa-call-stage")) $("#kaiwa-call-stage").hidden = true;
  if ($("#kaiwa-hub")) $("#kaiwa-hub").hidden = false;
  if ($("#kaiwa-video-grid")) $("#kaiwa-video-grid").innerHTML = "";
}
