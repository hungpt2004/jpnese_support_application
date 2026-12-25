const kaiwaState = {
  hub: null,
  rtcConfig: null,
  activeTab: "random",
  drawerTab: "chat",
  activeRoom: null,
  enteringRoomId: null,
  mediaReady: false,
  queuedSignals: [],
  searching: false,
  matchTimerId: null,
  matchPollId: null,
  matchStartedAt: 0,
  waitingRoomId: null,
  callStartedAt: 0,
  callTimerId: null,
  statsTimerId: null,
  vadTimerId: null,
  localStream: null,
  screenStream: null,
  micOn: false,
  camOn: false,
  screenSharing: false,
  handRaised: false,
  subtitleOn: false,
  qualityMode: "auto", // auto | hd | saver | audio
  autoDegraded: false,
  badStatsStreak: 0,
  goodStatsStreak: 0,
  selectedCamId: "",
  selectedMicId: "",
  selectedSpeakerId: "",
  pinnedTileKey: null, // null | "self" | "peer-<id>"
  autoplayBlocked: false,
  audioCtx: null,
  localAnalyser: null,
  localSpeaking: false,
  peers: new Map(), // userId (string) -> peer connection state
  chatMessages: [],
  celebrityData: null,
  realtimeBound: false,
  speechRec: null,
  subtitleHideTimer: null
};

const FALLBACK_RTC_CONFIG = {
  iceServers: [
    { urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302", "stun:stun2.l.google.com:19302"] }
  ],
  iceCandidatePoolSize: 4,
  turnConfigured: false,
  sfuMode: "auto",
  sfuConfigured: false,
  maxP2pPeers: 4,
  adaptiveProfiles: {
    duo: { width: 1280, height: 720, fps: 30, maxVideoKbps: 1200, maxAudioKbps: 48 },
    smallGroup: { width: 640, height: 480, fps: 24, maxVideoKbps: 500, maxAudioKbps: 36 },
    largeGroup: { width: 480, height: 360, fps: 15, maxVideoKbps: 250, maxAudioKbps: 28 },
    saver: { width: 480, height: 270, fps: 15, maxVideoKbps: 220, maxAudioKbps: 24 }
  }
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
      requestJoinKaiwaRoom(Number(joinBtn.dataset.kaiwaJoin), joinBtn);
      return;
    }

    const topupBtn = event.target.closest("[data-topup-coins]");
    if (topupBtn) {
      topUpKaiwaCoins(Number(topupBtn.dataset.topupCoins), topupBtn);
      return;
    }

    const hireBtn = event.target.closest("[data-hire-celeb]");
    if (hireBtn) {
      openCelebrityBookModal(hireBtn.dataset.hireCeleb);
      return;
    }

    const openBookingRoom = event.target.closest("[data-open-booking-room]");
    if (openBookingRoom) {
      reopenKaiwaRoom(Number(openBookingRoom.dataset.openBookingRoom), openBookingRoom);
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
      moderateKaiwaMember("approve", Number(approveBtn.dataset.kaiwaApprove), approveBtn);
      return;
    }

    const rejectBtn = event.target.closest("[data-kaiwa-reject]");
    if (rejectBtn) {
      moderateKaiwaMember("reject", Number(rejectBtn.dataset.kaiwaReject), rejectBtn);
      return;
    }

    const kickBtn = event.target.closest("[data-kaiwa-kick]");
    if (kickBtn) {
      moderateKaiwaMember("kick", Number(kickBtn.dataset.kaiwaKick), kickBtn);
      return;
    }

    const pinBtn = event.target.closest("[data-kaiwa-pin]");
    if (pinBtn) {
      const key = pinBtn.dataset.kaiwaPin;
      kaiwaState.pinnedTileKey = kaiwaState.pinnedTileKey === key ? null : key;
      syncVideoGridDom();
      return;
    }

    const retryPeerBtn = event.target.closest("[data-kaiwa-retry-peer]");
    if (retryPeerBtn) {
      const uid = Number(retryPeerBtn.dataset.kaiwaRetryPeer);
      if (uid) restartPeerIce(uid, true);
      return;
    }

    const speakEl = event.target.closest("[data-kaiwa-speak]");
    if (speakEl && typeof speakJapaneseText === "function") {
      speakJapaneseText(speakEl.dataset.kaiwaSpeak);
    }
  });

  view.addEventListener("dblclick", (event) => {
    const tile = event.target.closest(".kaiwa-video-tile[data-tile-key]");
    if (!tile || event.target.closest("button")) return;
    const key = tile.dataset.tileKey;
    kaiwaState.pinnedTileKey = kaiwaState.pinnedTileKey === key ? null : key;
    syncVideoGridDom();
  });

  $("#kaiwa-start-match-btn")?.addEventListener("click", startRandomKaiwaMatch);
  $("#kaiwa-cancel-match-btn")?.addEventListener("click", cancelRandomKaiwaMatch);
  $("#kaiwa-cancel-wait-btn")?.addEventListener("click", cancelWaitingApproval);
  $("#kaiwa-refresh-rooms")?.addEventListener("click", (e) => loadKaiwaHub({ triggerBtn: e.currentTarget, force: true }));
  $("#kaiwa-convert-pts-btn")?.addEventListener("click", convertRewardPointsToKaiwaCoins);
  $("#kaiwa-create-room-form")?.addEventListener("submit", createGroupKaiwaRoom);
  $("#kaiwa-join-code-form")?.addEventListener("submit", joinKaiwaRoomByCode);
  $("#kaiwa-book-close")?.addEventListener("click", () => {
    $("#kaiwa-book-modal").hidden = true;
    window.kotobaScrollLock?.unlock("kaiwa-book-modal");
  });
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
  $("#kaiwa-hand-btn")?.addEventListener("click", toggleKaiwaHandRaise);
  $("#kaiwa-subtitle-btn")?.addEventListener("click", toggleKaiwaLiveSubtitle);
  $("#kaiwa-settings-btn")?.addEventListener("click", openKaiwaSettingsModal);
  $("#kaiwa-settings-close")?.addEventListener("click", () => { $("#kaiwa-settings-modal").hidden = true; });
  $("#kaiwa-quality-select")?.addEventListener("change", (e) => applyQualityMode(e.target.value));
  $("#kaiwa-cam-select")?.addEventListener("change", (e) => switchCameraDevice(e.target.value));
  $("#kaiwa-mic-select")?.addEventListener("change", (e) => switchMicDevice(e.target.value));
  $("#kaiwa-speaker-select")?.addEventListener("change", (e) => switchSpeakerDevice(e.target.value));
  $("#kaiwa-force-reconnect-btn")?.addEventListener("click", reconnectAllPeers);
  $("#kaiwa-fullscreen-btn")?.addEventListener("click", toggleCallFullscreen);
  $("#kaiwa-net-pill")?.addEventListener("click", openKaiwaSettingsModal);
  $("#kaiwa-autoplay-unlock-btn")?.addEventListener("click", unlockAllRemoteAudio);
  $("#kaiwa-ice-retry-btn")?.addEventListener("click", reconnectAllPeers);
  $("#kaiwa-call-stage")?.addEventListener("pointerdown", () => {
    if (kaiwaState.autoplayBlocked || (kaiwaState.audioCtx && kaiwaState.audioCtx.state === "suspended")) {
      unlockAllRemoteAudio();
    }
  }, { passive: true });
  $("#kaiwa-next-topic-btn")?.addEventListener("click", cycleKaiwaTopic);
  $("#kaiwa-next-partner-btn")?.addEventListener("click", switchToNextRandomPartner);
  $("#kaiwa-leave-call-btn")?.addEventListener("click", leaveKaiwaCall);

  window.addEventListener("pagehide", () => {
    const rid = kaiwaState.activeRoom?.id;
    if (!rid) return;
    try {
      window.kotobaRealtime?.send({ type: "kaiwa-unsubscribe", roomId: rid });
      const headers = { "Content-Type": "application/json" };
      if (state.csrfToken) headers["X-CSRF-TOKEN"] = state.csrfToken;
      fetch(`/api/kaiwa/rooms/${encodeURIComponent(rid)}/leave`, {
        method: "POST",
        credentials: "same-origin",
        headers,
        keepalive: true
      }).catch(() => {});
    } catch {
      // ignore unload error
    }
  });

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

  // Worst-case recovery: if WebSocket drops & reconnects mid-call, re-subscribe & announce peer-ready
  rt.on("ws-open", () => {
    const room = kaiwaState.activeRoom;
    if (room && room.roomType !== "CELEBRITY") {
      rt.send({ type: "kaiwa-subscribe", roomId: room.id });
      if (kaiwaState.mediaReady) {
        announcePeerReady();
      }
    } else if (kaiwaState.waitingRoomId) {
      rt.send({ type: "kaiwa-subscribe", roomId: kaiwaState.waitingRoomId });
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
    loadKaiwaHub({ background: true });
  });

  rt.on("kaiwa-kicked", (msg) => {
    if (!kaiwaState.activeRoom || Number(msg.roomId) !== Number(kaiwaState.activeRoom.id)) return;
    toast(msg.reason || "Chủ phòng đã mời bạn ra khỏi phòng.", "error", 4500);
    cleanupActiveCallLocalOnly();
    loadKaiwaHub({ background: true });
  });

  rt.on("kaiwa-room-closed", (msg) => {
    if (Number(msg.roomId) === Number(kaiwaState.waitingRoomId)) {
      $("#kaiwa-waiting-overlay").hidden = true;
      kaiwaState.waitingRoomId = null;
      toast("Phòng đã đóng.", "info");
      loadKaiwaHub({ background: true });
      return;
    }
    if (kaiwaState.activeRoom && Number(msg.roomId) === Number(kaiwaState.activeRoom.id)) {
      toast("Cuộc trò chuyện đã kết thúc (đối phương đã rời phòng).", "info");
      cleanupActiveCallLocalOnly();
      loadKaiwaHub({ background: true });
    }
  });

  rt.on("kaiwa-room-updated", (msg) => {
    if (!kaiwaState.activeRoom || !msg.room || Number(msg.room.id) !== Number(kaiwaState.activeRoom.id)) return;
    kaiwaState.activeRoom = msg.room;
    syncCallRoomMetadata();
    renderKaiwaMembersDrawer();
    syncVideoGridDom();
    rebalanceAllPeerEncodings();
  });

  rt.on("kaiwa-peer-joined", async (msg) => {
    if (!kaiwaState.activeRoom || Number(msg.roomId) !== Number(kaiwaState.activeRoom.id)) return;
    const myId = kaiwaState.activeRoom.myUserId;
    if (Number(msg.userId) === Number(myId)) return;
    appendSystemChat(`${msg.name || "Thành viên mới"} đã tham gia phòng.`);
    if (!kaiwaState.mediaReady) {
      kaiwaState.queuedSignals.push({ type: "kaiwa-peer-joined", msg });
      return;
    }
    await ensurePeerConnection(msg.userId, msg.name);
    broadcastCurrentMediaState();
    syncVideoGridDom();
    rebalanceAllPeerEncodings();
  });

  // Handshake trigger fired when a peer finishes local media setup or reconnects WS
  rt.on("kaiwa-peer-ready", async (msg) => {
    if (!kaiwaState.activeRoom || Number(msg.roomId) !== Number(kaiwaState.activeRoom.id)) return;
    const myId = kaiwaState.activeRoom.myUserId;
    if (Number(msg.userId) === Number(myId)) return;
    if (!kaiwaState.mediaReady) {
      kaiwaState.queuedSignals.push({ type: "kaiwa-peer-ready", msg });
      return;
    }
    const peer = await ensurePeerConnection(msg.userId, msg.name);
    peer.hasReceivedMediaState = true;
    peer.micOn = Boolean(msg.micOn);
    peer.camOn = Boolean(msg.camOn);
    peer.screenSharing = Boolean(msg.screenSharing);
    peer.handRaised = Boolean(msg.handRaised);
    if (peer.screenSharing) kaiwaState.pinnedTileKey = `peer-${peer.userId}`;

    // Reply with our own current media state so the new peer immediately knows our cam/mic status
    broadcastCurrentMediaState();

    // Deterministic initiation: ONLY the impolite peer (higher userId) initiates an offer if not yet connected
    if (!peer.polite) {
      const stateStr = peer.pc.connectionState || peer.pc.iceConnectionState;
      const needKick = !peer.pc.remoteDescription || stateStr === "new" || stateStr === "failed" || stateStr === "disconnected";
      if (needKick) {
        await negotiatePeerOffer(peer, stateStr === "failed" || stateStr === "disconnected");
      }
    }
    syncVideoGridDom();
  });

  rt.on("kaiwa-peer-left", (msg) => {
    if (!kaiwaState.activeRoom || Number(msg.roomId) !== Number(kaiwaState.activeRoom.id)) return;
    const leftKey = `peer-${msg.userId}`;
    if (kaiwaState.pinnedTileKey === leftKey) kaiwaState.pinnedTileKey = null;
    removePeerConnection(msg.userId);
    appendSystemChat(`${msg.name || "Thành viên"} đã ${msg.kicked ? "bị mời ra khỏi" : "rời"} phòng.`);
    syncVideoGridDom();
    rebalanceAllPeerEncodings();
  });

  rt.on("webrtc-offer", async (msg) => {
    if (!kaiwaState.activeRoom || Number(msg.roomId) !== Number(kaiwaState.activeRoom.id)) return;
    if (!kaiwaState.mediaReady) {
      kaiwaState.queuedSignals.push({ type: "webrtc-offer", msg });
      return;
    }
    await handleIncomingSessionDescription(msg.fromUserId, msg.fromName, msg.sdp);
  });

  rt.on("webrtc-answer", async (msg) => {
    if (!kaiwaState.activeRoom || Number(msg.roomId) !== Number(kaiwaState.activeRoom.id)) return;
    if (!kaiwaState.mediaReady) {
      kaiwaState.queuedSignals.push({ type: "webrtc-answer", msg });
      return;
    }
    await handleIncomingSessionDescription(msg.fromUserId, msg.fromName, msg.sdp);
  });

  rt.on("webrtc-ice", async (msg) => {
    if (!kaiwaState.activeRoom || Number(msg.roomId) !== Number(kaiwaState.activeRoom.id)) return;
    if (!kaiwaState.mediaReady) {
      kaiwaState.queuedSignals.push({ type: "webrtc-ice", msg });
      return;
    }
    await handleIncomingIceCandidate(msg.fromUserId, msg.fromName, msg.candidate);
  });

  rt.on("kaiwa-media-state", (msg) => {
    if (!kaiwaState.activeRoom || Number(msg.roomId) !== Number(kaiwaState.activeRoom.id)) return;
    const peer = kaiwaState.peers.get(String(msg.userId));
    if (!peer) return;
    const wasSharing = peer.screenSharing;
    peer.hasReceivedMediaState = true;
    peer.micOn = Boolean(msg.micOn);
    peer.camOn = Boolean(msg.camOn);
    peer.screenSharing = Boolean(msg.screenSharing);
    if (typeof msg.handRaised === "boolean") peer.handRaised = msg.handRaised;

    if (peer.screenSharing && !wasSharing) {
      kaiwaState.pinnedTileKey = `peer-${peer.userId}`;
      toast(`🖥 ${peer.name} đang chia sẻ màn hình.`, "info", 2800);
    } else if (!peer.screenSharing && wasSharing && kaiwaState.pinnedTileKey === `peer-${peer.userId}`) {
      kaiwaState.pinnedTileKey = null;
    }
    syncVideoGridDom();
  });

  rt.on("kaiwa-hand-raise", (msg) => {
    if (!kaiwaState.activeRoom || Number(msg.roomId) !== Number(kaiwaState.activeRoom.id)) return;
    const myId = kaiwaState.activeRoom.myUserId;
    if (Number(msg.userId) === Number(myId)) {
      kaiwaState.handRaised = Boolean(msg.raised);
    } else {
      const peer = kaiwaState.peers.get(String(msg.userId));
      if (peer) peer.handRaised = Boolean(msg.raised);
      if (msg.raised) toast(`✋ ${msg.name || "Thành viên"} đang giơ tay muốn nói!`, "info", 3200);
    }
    updateMediaDockButtons(false);
    syncVideoGridDom();
  });

  rt.on("kaiwa-subtitle", (msg) => {
    if (!kaiwaState.activeRoom || Number(msg.roomId) !== Number(kaiwaState.activeRoom.id)) return;
    showLiveSubtitleBanner(msg.senderName, msg.text, Boolean(msg.isFinal));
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

async function ensureRtcConfig() {
  if (kaiwaState.rtcConfig) return kaiwaState.rtcConfig;
  try {
    const cfg = await api("/api/kaiwa/rtc-config");
    if (cfg && Array.isArray(cfg.iceServers) && cfg.iceServers.length) {
      kaiwaState.rtcConfig = cfg;
      return cfg;
    }
  } catch {
    // Fallback to built-in STUN config
  }
  kaiwaState.rtcConfig = FALLBACK_RTC_CONFIG;
  return kaiwaState.rtcConfig;
}

function resetKaiwaUi() {
  kaiwaState.hub = null;
  window.kotobaScrollLock?.unlock("kaiwa-book-modal");
}
window.resetKaiwaUi = resetKaiwaUi;

async function loadKaiwaHub(opts = {}) {
  if (!state.authenticated) return;
  window.kotobaRealtime?.connect();
  const { background = false, triggerBtn = null, force = false } = opts;
  if (!force && !background && !triggerBtn && kaiwaState.hub) {
    return kaiwaState.hub;
  }
  const roomsEl = $("#kaiwa-rooms-list");
  if (!background) setBoxLoading(roomsEl, true);
  await withButtonLoading(triggerBtn, "Đang làm mới…", async () => {
    try {
      const hub = await api("/api/kaiwa/hub", { background });
      kaiwaState.hub = hub;
      renderKaiwaHub(hub);
    } catch (error) {
      if (!background) toast(error.message, "error");
    } finally {
      if (!background) setBoxLoading(roomsEl, false);
    }
  });
  return kaiwaState.hub;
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
  try {
    const ctx = getAudioContext();
    if (ctx && ctx.state === "suspended") ctx.resume().catch(() => {});
  } catch { /* ignore */ }
  window.kotobaRealtime?.connect();
  const jlptLevel = $("#kaiwa-match-level")?.value || "ANY";
  const callMode = $("#kaiwa-match-mode")?.value || "VIDEO";
  const topic = ($("#kaiwa-match-topic")?.value || "").trim();

  const startBtn = $("#kaiwa-start-match-btn");
  openMatchOverlay("Đang tìm bạn luyện Kaiwa tiếng Nhật…", "Hệ thống đang ghép ngẫu nhiên theo thời gian thực. Giữ tab mở để kết nối ngay!");

  await withButtonLoading(startBtn, "Đang ghép trận…", async () => {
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
  });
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
      const st = await api("/api/kaiwa/match/status", { background: true });
      if (st.status === "MATCHED" && st.room && kaiwaState.searching) {
        showMatchSuccessAndEnter(st.room, st.initiatorUserId);
      }
    } catch {
      // ignore poll failure
    }
  }, 2000);
}

function closeMatchOverlay() {
  kaiwaState.searching = false;
  clearInterval(kaiwaState.matchTimerId);
  clearInterval(kaiwaState.matchPollId);
  if ($("#kaiwa-match-overlay")) $("#kaiwa-match-overlay").hidden = true;
}

async function cancelRandomKaiwaMatch() {
  await withButtonLoading($("#kaiwa-cancel-match-btn"), "Đang hủy…", async () => {
    closeMatchOverlay();
    try {
      await api("/api/kaiwa/match/cancel", { method: "POST" });
      toast("Đã hủy tìm đối tượng Kaiwa.", "info");
    } catch {
      // ignore
    }
  });
}

function showMatchSuccessAndEnter(room, initiatorUserId) {
  if (!room || kaiwaState.enteringRoomId === room.id) return;
  kaiwaState.enteringRoomId = room.id;
  setTimeout(() => {
    if (kaiwaState.enteringRoomId === room.id) kaiwaState.enteringRoomId = null;
  }, 5000);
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
  }, 850);
}

/* ===== Multi-User Rooms, Host Approval & Kick ===== */
async function createGroupKaiwaRoom(event) {
  event.preventDefault();
  try {
    const ctx = getAudioContext();
    if (ctx && ctx.state === "suspended") ctx.resume().catch(() => {});
  } catch { /* ignore */ }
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
  const submitBtn = form.querySelector("button[type='submit']");
  await withButtonLoading(submitBtn, "Đang tạo phòng…", async () => {
    try {
      const room = await api("/api/kaiwa/rooms", { method: "POST", body: JSON.stringify(payload) });
      form.reset();
      await enterKaiwaCallRoom(room, room.hostUserId);
      toast(`Đã tạo phòng “${room.title}” (Mã: ${room.roomCode}).`, "success");
    } catch (error) {
      toast(error.message, "error");
    }
  });
}

async function joinKaiwaRoomByCode(event) {
  event.preventDefault();
  const code = ($("#kaiwa-join-code-input")?.value || "").trim().toUpperCase();
  if (!code) return;
  const submitBtn = event.currentTarget.querySelector("button[type='submit']");
  await withButtonLoading(submitBtn, "Đang vào…", async () => {
    try {
      const res = await api("/api/kaiwa/rooms/join-code", { method: "POST", body: JSON.stringify({ roomCode: code }) });
      handleJoinRoomResult(res);
    } catch (error) {
      toast(error.message, "error");
    }
  });
}

async function requestJoinKaiwaRoom(roomId, triggerBtn = null) {
  try {
    const ctx = getAudioContext();
    if (ctx && ctx.state === "suspended") ctx.resume().catch(() => {});
  } catch { /* ignore */ }
  await withButtonLoading(triggerBtn, "Đang gửi…", async () => {
    try {
      const res = await api(`/api/kaiwa/rooms/${encodeURIComponent(roomId)}/request-join`, { method: "POST" });
      handleJoinRoomResult(res);
    } catch (error) {
      toast(error.message, "error");
    }
  });
}

async function reopenKaiwaRoom(roomId, triggerBtn = null) {
  await withButtonLoading(triggerBtn, "Đang mở…", async () => {
    try {
      const room = await api(`/api/kaiwa/rooms/${encodeURIComponent(roomId)}`);
      await enterKaiwaCallRoom(room, room.myUserId);
    } catch (error) {
      toast(error.message, "error");
    }
  });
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
  await withButtonLoading($("#kaiwa-cancel-wait-btn"), "Đang hủy…", async () => {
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
    loadKaiwaHub({ background: true });
  });
}

async function moderateKaiwaMember(action, targetUserId, triggerBtn = null) {
  if (!kaiwaState.activeRoom || !targetUserId) return;
  const rid = kaiwaState.activeRoom.id;
  await withButtonLoading(triggerBtn, "", async () => {
    try {
      const updated = await api(`/api/kaiwa/rooms/${encodeURIComponent(rid)}/${action}/${encodeURIComponent(targetUserId)}`, {
        method: "POST"
      });
      kaiwaState.activeRoom = updated;
      syncCallRoomMetadata();
      renderKaiwaMembersDrawer();
      syncVideoGridDom();
      const labelMap = {
        approve: "✓ Đã duyệt thành viên vào phòng!",
        reject: "Đã từ chối yêu cầu.",
        kick: "Đã mời thành viên ra khỏi phòng."
      };
      toast(labelMap[action] || "Đã cập nhật phòng.", "success");
    } catch (error) {
      toast(error.message, "error");
    }
  });
}

/* ===== Paid Celebrity Wallet & Booking ===== */
async function topUpKaiwaCoins(amount, triggerBtn = null) {
  await withButtonLoading(triggerBtn, "Đang nạp…", async () => {
    try {
      const res = await api("/api/kaiwa/wallet/topup", { method: "POST", body: JSON.stringify({ amount }) });
      toast(`🪙 Đã nạp +${amount} Xu Kaiwa! Số dư: ${res.coinBalance} Xu.`, "reward");
      await loadKaiwaHub({ background: true });
    } catch (error) {
      toast(error.message, "error");
    }
  });
}

async function convertRewardPointsToKaiwaCoins() {
  const btn = $("#kaiwa-convert-pts-btn");
  await withButtonLoading(btn, "Đang đổi…", async () => {
    try {
      await api("/api/kaiwa/wallet/convert-points", { method: "POST", body: JSON.stringify({ points: 50 }) });
      toast(`🪙 Đã đổi 50 điểm từ vựng → +50 Xu Kaiwa!`, "reward");
      if (typeof loadRewardsSummary === "function") loadRewardsSummary(true);
      await loadKaiwaHub({ background: true, force: true });
    } catch (error) {
      toast(error.message, "error");
    }
  });
  if (kaiwaState.hub) renderKaiwaHub(kaiwaState.hub);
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
  window.kotobaScrollLock?.lock("kaiwa-book-modal");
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
  const submitBtn = event.currentTarget.querySelector("button[type='submit']");
  await withButtonLoading(submitBtn, "Đang đặt lịch…", async () => {
    try {
      const res = await api("/api/kaiwa/celebrities/book", { method: "POST", body: JSON.stringify(payload) });
      $("#kaiwa-book-modal").hidden = true;
      window.kotobaScrollLock?.unlock("kaiwa-book-modal");
      toast(`⭐ Đặt lịch thành công (-${res.booking.feeCoins} Xu)! Đang kết nối cuộc gọi VIP…`, "reward");
      await enterKaiwaCallRoom(res.room, res.room.myUserId);
    } catch (error) {
      toast(error.message, "error");
    }
  });
}

/* =========================================================================
   FACE-TIME WEBRTC ENGINE — W3C PERFECT NEGOTIATION + ANTI-LAG ADAPTIVE CORE
   ========================================================================= */

function getActiveAdaptiveProfile() {
  const profiles = (kaiwaState.rtcConfig || FALLBACK_RTC_CONFIG).adaptiveProfiles || FALLBACK_RTC_CONFIG.adaptiveProfiles;
  if (kaiwaState.qualityMode === "audio") return { width: 0, height: 0, fps: 0, maxVideoKbps: 0, maxAudioKbps: 32 };
  if (kaiwaState.qualityMode === "saver" || kaiwaState.autoDegraded) return profiles.saver;
  if (kaiwaState.qualityMode === "hd") return profiles.duo;

  const totalPeople = Math.max(2, (kaiwaState.activeRoom?.peers?.length || 1));
  if (totalPeople <= 2) return profiles.duo;
  if (totalPeople <= 4) return profiles.smallGroup;
  return profiles.largeGroup;
}

function buildVideoConstraints(deviceId) {
  const profile = getActiveAdaptiveProfile();
  const base = {
    width: { ideal: profile.width || 640, max: 1280 },
    height: { ideal: profile.height || 480, max: 720 },
    frameRate: { ideal: profile.fps || 24, max: 30 }
  };
  if (deviceId) base.deviceId = { exact: deviceId };
  return base;
}

function buildAudioConstraints(deviceId) {
  const base = {
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: true
  };
  if (deviceId) base.deviceId = { exact: deviceId };
  return base;
}

function describeMediaError(err, kindLabel) {
  const name = err?.name || "";
  if (name === "NotReadableError" || name === "TrackStartError" || name === "AbortError") {
    return `${kindLabel} đang bị ứng dụng hoặc tab trình duyệt khác chiếm dụng (ví dụ mở 2 cửa sổ trên cùng 1 máy). Bạn vẫn có thể chia sẻ màn hình hoặc nghe nói bình thường.`;
  }
  if (name === "NotAllowedError" || name === "PermissionDeniedError") {
    return `Trình duyệt đang chặn quyền ${kindLabel}. Hãy bấm biểu tượng ổ khóa trên thanh địa chỉ để cho phép rồi thử lại.`;
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return `Không tìm thấy thiết bị ${kindLabel} trên máy của bạn.`;
  }
  return `Không mở được ${kindLabel} (${name || "lỗi thiết bị"}). Cuộc gọi vẫn tiếp tục.`;
}

async function enterKaiwaCallRoom(room) {
  cleanupPeersOnly();
  stopStatsAndVadLoops();
  stopLiveSubtitleInternal();

  kaiwaState.activeRoom = room;
  kaiwaState.mediaReady = false;
  kaiwaState.queuedSignals = [];
  kaiwaState.chatMessages = [];
  kaiwaState.screenSharing = false;
  kaiwaState.handRaised = false;
  kaiwaState.pinnedTileKey = null;
  kaiwaState.autoDegraded = false;
  kaiwaState.badStatsStreak = 0;
  kaiwaState.goodStatsStreak = 0;
  kaiwaState.autoplayBlocked = false;
  kaiwaState.callStartedAt = Date.now();

  $("#kaiwa-hub").hidden = true;
  $("#kaiwa-call-stage").hidden = false;
  $("#kaiwa-chat-log").innerHTML = "";
  if ($("#kaiwa-video-grid")) $("#kaiwa-video-grid").innerHTML = "";
  if ($("#kaiwa-autoplay-banner")) $("#kaiwa-autoplay-banner").hidden = true;
  if ($("#kaiwa-subtitle-bar")) $("#kaiwa-subtitle-bar").hidden = true;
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

  // Fetch STUN/TURN + Adaptive Bitrate config in parallel with local media setup
  await Promise.all([
    ensureRtcConfig(),
    startLocalMedia(room.callMode !== "VOICE" && kaiwaState.qualityMode !== "audio")
  ]);

  // Guard: user might have clicked "Out cuộc gọi" while permission prompt was open
  if (!kaiwaState.activeRoom || kaiwaState.activeRoom.id !== room.id) {
    stopLocalMedia();
    return;
  }

  kaiwaState.mediaReady = true;
  syncVideoGridDom();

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
    appendSystemChat(`Đã vào phòng (${room.roomCode}). Kết nối WebRTC Perfect Negotiation đang khởi tạo…`);
    const myId = Number(room.myUserId);
    const otherPeers = (room.peers || []).filter((p) => Number(p.userId) !== myId);
    for (const p of otherPeers) {
      await ensurePeerConnection(p.userId, p.name);
    }

    // Drain any offers / answers / ICE candidates that arrived while local media prompt was open
    const backlog = kaiwaState.queuedSignals.splice(0);
    for (const item of backlog) {
      if (item.type === "webrtc-offer" || item.type === "webrtc-answer") {
        await handleIncomingSessionDescription(item.msg.fromUserId, item.msg.fromName, item.msg.sdp);
      } else if (item.type === "webrtc-ice") {
        await handleIncomingIceCandidate(item.msg.fromUserId, item.msg.fromName, item.msg.candidate);
      } else if (item.type === "kaiwa-peer-joined") {
        await ensurePeerConnection(item.msg.userId, item.msg.name);
      } else if (item.type === "kaiwa-peer-ready") {
        const peer = await ensurePeerConnection(item.msg.userId, item.msg.name);
        peer.hasReceivedMediaState = true;
        peer.micOn = Boolean(item.msg.micOn);
        peer.camOn = Boolean(item.msg.camOn);
        peer.screenSharing = Boolean(item.msg.screenSharing);
        peer.handRaised = Boolean(item.msg.handRaised);
      }
    }

    // Announce readiness + media state to all peers currently in the room
    announcePeerReady();

    // Impolite side (myId > peerId) kicks off initial offer if no description exchanged yet
    for (const peer of kaiwaState.peers.values()) {
      if (!peer.polite && !peer.pc.remoteDescription && peer.pc.signalingState === "stable") {
        await negotiatePeerOffer(peer, false);
      }
    }

    startStatsAndVadLoops();
  }
  syncVideoGridDom();
}

function announcePeerReady() {
  if (!kaiwaState.activeRoom) return;
  window.kotobaRealtime?.send({
    type: "kaiwa-peer-ready",
    roomId: kaiwaState.activeRoom.id,
    micOn: kaiwaState.micOn,
    camOn: kaiwaState.camOn,
    screenSharing: kaiwaState.screenSharing,
    handRaised: kaiwaState.handRaised
  });
}

function broadcastCurrentMediaState() {
  if (!kaiwaState.activeRoom) return;
  window.kotobaRealtime?.send({
    type: "kaiwa-media-state",
    roomId: kaiwaState.activeRoom.id,
    micOn: kaiwaState.micOn,
    camOn: kaiwaState.camOn,
    screenSharing: kaiwaState.screenSharing,
    handRaised: kaiwaState.handRaised
  });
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
    updateMediaDockButtons(false);
    toast("Trình duyệt không hỗ trợ WebRTC Camera/Mic — bạn vẫn có thể xem video & nhắn tin.", "info");
    return;
  }

  const audioConstraints = buildAudioConstraints(kaiwaState.selectedMicId);
  if (wantVideo) {
    try {
      kaiwaState.localStream = await navigator.mediaDevices.getUserMedia({
        audio: audioConstraints,
        video: buildVideoConstraints(kaiwaState.selectedCamId)
      });
      kaiwaState.micOn = kaiwaState.localStream.getAudioTracks().length > 0;
      kaiwaState.camOn = kaiwaState.localStream.getVideoTracks().length > 0;
      attachLocalVad();
      updateMediaDockButtons(false);
      return;
    } catch (videoErr) {
      // Fallback: try audio-only if camera failed or is locked by another window
      try {
        kaiwaState.localStream = await navigator.mediaDevices.getUserMedia({
          audio: audioConstraints,
          video: false
        });
        kaiwaState.micOn = kaiwaState.localStream.getAudioTracks().length > 0;
        kaiwaState.camOn = false;
        attachLocalVad();
        toast(describeMediaError(videoErr, "Camera"), "info", 5000);
        updateMediaDockButtons(false);
        return;
      } catch (audioErr) {
        kaiwaState.localStream = null;
        kaiwaState.micOn = false;
        kaiwaState.camOn = false;
        toast(describeMediaError(audioErr, "Micro/Camera"), "info", 5000);
        updateMediaDockButtons(false);
        return;
      }
    }
  }

  // Voice-only mode
  try {
    kaiwaState.localStream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints, video: false });
    kaiwaState.micOn = kaiwaState.localStream.getAudioTracks().length > 0;
    kaiwaState.camOn = false;
    attachLocalVad();
  } catch (audioErr) {
    kaiwaState.localStream = null;
    kaiwaState.micOn = false;
    kaiwaState.camOn = false;
    toast(describeMediaError(audioErr, "Micro"), "info", 4500);
  }
  updateMediaDockButtons(false);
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
  kaiwaState.localAnalyser = null;
  kaiwaState.localSpeaking = false;
  kaiwaState.screenSharing = false;
  kaiwaState.micOn = false;
  kaiwaState.camOn = false;
}

function getCurrentOutgoingVideoTrack() {
  if (kaiwaState.screenSharing && kaiwaState.screenStream) {
    const t = kaiwaState.screenStream.getVideoTracks()[0];
    if (t && t.readyState === "live") return t;
  }
  if (kaiwaState.camOn && kaiwaState.localStream) {
    const t = kaiwaState.localStream.getVideoTracks()[0];
    if (t && t.readyState === "live") return t;
  }
  return null;
}

function getCurrentOutgoingAudioTrack() {
  if (!kaiwaState.localStream) return null;
  const t = kaiwaState.localStream.getAudioTracks()[0];
  return t && t.readyState === "live" ? t : null;
}

/* ----- W3C Perfect Negotiation Peer Lifecycle ----- */

async function ensurePeerConnection(peerUserId, peerName) {
  const key = String(peerUserId);
  if (kaiwaState.peers.has(key)) {
    const existing = kaiwaState.peers.get(key);
    if (peerName && existing.name !== peerName) existing.name = peerName;
    return existing;
  }

  const myId = Number(kaiwaState.activeRoom?.myUserId || 0);
  const cfg = kaiwaState.rtcConfig || FALLBACK_RTC_CONFIG;
  const pc = new RTCPeerConnection({
    iceServers: cfg.iceServers,
    iceCandidatePoolSize: cfg.iceCandidatePoolSize || 4,
    bundlePolicy: "max-bundle",
    rtcpMuxPolicy: "require"
  });

  const remoteStream = new MediaStream();
  const remoteAudioStream = new MediaStream();
  const remoteVideoStream = new MediaStream();
  const peerObj = {
    userId: Number(peerUserId),
    name: peerName || `Bạn học #${peerUserId}`,
    pc,
    stream: remoteStream,
    audioStream: remoteAudioStream,
    videoStream: remoteVideoStream,
    polite: myId < Number(peerUserId),
    makingOffer: false,
    ignoreOffer: false,
    isSettingRemoteAnswerPending: false,
    pendingCandidates: [],
    iceRestartAttempts: 0,
    disconnectTimerId: null,
    iceWatchdogTimerId: null,
    hasShownIceWarning: false,
    audioTransceiver: null,
    videoTransceiver: null,
    hasReceivedMediaState: false,
    micOn: true,
    camOn: false,
    screenSharing: false,
    handRaised: false,
    speaking: false,
    connectionState: "connecting",
    stats: { rttMs: null, lossPct: 0, kbps: 0, quality: "good", relayType: "" },
    prevStats: null,
    audioAnalyser: null
  };
  kaiwaState.peers.set(key, peerObj);

  // ALWAYS allocate BOTH audio and video transceivers (sendrecv) so peers with no cam/mic
  // can still receive remote video/screen AND dynamically turn on cam or screen share later!
  const outAudio = getCurrentOutgoingAudioTrack();
  if (outAudio) {
    peerObj.audioTransceiver = pc.addTransceiver(outAudio, {
      direction: "sendrecv",
      streams: kaiwaState.localStream ? [kaiwaState.localStream] : []
    });
  } else {
    peerObj.audioTransceiver = pc.addTransceiver("audio", { direction: "sendrecv" });
  }

  const outVideo = getCurrentOutgoingVideoTrack();
  if (outVideo) {
    const sourceStream = kaiwaState.screenSharing && kaiwaState.screenStream
      ? kaiwaState.screenStream
      : kaiwaState.localStream;
    peerObj.videoTransceiver = pc.addTransceiver(outVideo, {
      direction: "sendrecv",
      streams: sourceStream ? [sourceStream] : []
    });
  } else {
    peerObj.videoTransceiver = pc.addTransceiver("video", { direction: "sendrecv" });
  }

  // Note: applyAdaptiveEncoding is called after ICE connects so WebKit/mobile negotiation stays clean.

  pc.ontrack = (event) => {
    const track = event.track;
    if (!track) return;
    if (!remoteStream.getTracks().some((t) => t.id === track.id)) {
      remoteStream.addTrack(track);
    }

    // Separate audio-only & video-only MediaStreams for iOS Safari & Android Chrome compatibility
    if (track.kind === "audio") {
      remoteAudioStream.getAudioTracks().forEach((old) => {
        if (old.id !== track.id && old.readyState === "ended") remoteAudioStream.removeTrack(old);
      });
      if (!remoteAudioStream.getAudioTracks().some((t) => t.id === track.id)) {
        remoteAudioStream.addTrack(track);
      }
      if (kaiwaState.audioCtx && kaiwaState.audioCtx.state === "running") {
        attachRemoteVad(peerObj);
      }
    } else if (track.kind === "video") {
      remoteVideoStream.getVideoTracks().forEach((old) => {
        if (old.id !== track.id && old.readyState === "ended") remoteVideoStream.removeTrack(old);
      });
      if (!remoteVideoStream.getVideoTracks().some((t) => t.id === track.id)) {
        remoteVideoStream.addTrack(track);
      }
    }

    track.onunmute = () => {
      syncVideoGridDom();
      const tile = document.querySelector(`.kaiwa-video-tile[data-tile-key="peer-${peerObj.userId}"]`);
      if (tile) {
        if (track.kind === "audio") safePlayMediaElement(tile.querySelector("audio"));
        if (track.kind === "video") safePlayMediaElement(tile.querySelector("video"));
      }
    };
    track.onmute = () => {
      syncVideoGridDom();
    };
    track.onended = () => {
      remoteStream.removeTrack(track);
      if (track.kind === "audio") remoteAudioStream.removeTrack(track);
      if (track.kind === "video") remoteVideoStream.removeTrack(track);
      syncVideoGridDom();
    };

    syncVideoGridDom();
  };

  pc.onicecandidate = (event) => {
    if (event.candidate && kaiwaState.activeRoom) {
      window.kotobaRealtime?.send({
        type: "webrtc-ice",
        roomId: kaiwaState.activeRoom.id,
        targetUserId: peerObj.userId,
        candidate: event.candidate.toJSON ? event.candidate.toJSON() : event.candidate
      });
    }
  };

  pc.onnegotiationneeded = async () => {
    // Only initiate automatically once ready; Perfect Negotiation handles collisions safely
    if (!kaiwaState.activeRoom || !kaiwaState.mediaReady) return;
    // Prevent both peers firing duplicate offers on initial transceiver setup:
    // On brand-new peer connection (no remoteDescription yet), only the impolite peer starts!
    if (!pc.remoteDescription && peerObj.polite) return;
    await negotiatePeerOffer(peerObj, false);
  };

  const handleStateChange = () => {
    const cs = pc.connectionState;
    const ics = pc.iceConnectionState;

    if (cs === "connected" || ics === "connected" || ics === "completed") {
      peerObj.connectionState = "connected";
      peerObj.iceRestartAttempts = 0;
      peerObj.hasShownIceWarning = false;
      clearTimeout(peerObj.disconnectTimerId);
      clearTimeout(peerObj.iceWatchdogTimerId);
      peerObj.disconnectTimerId = null;
      peerObj.iceWatchdogTimerId = null;
      if ($("#kaiwa-ice-warning")) $("#kaiwa-ice-warning").hidden = true;
      applyAdaptiveEncoding(peerObj);
    } else if (cs === "failed" || ics === "failed") {
      peerObj.connectionState = "reconnecting";
      updateIceWarningBanner(peerObj);
      scheduleIceRestart(peerObj, 400);
    } else if (cs === "disconnected" || ics === "disconnected") {
      peerObj.connectionState = "reconnecting";
      // Give brief Wi-Fi blips 3.5s to self-heal before triggering ICE restart
      scheduleIceRestart(peerObj, 3500);
    } else if (cs === "closed") {
      peerObj.connectionState = "closed";
      clearTimeout(peerObj.disconnectTimerId);
      clearTimeout(peerObj.iceWatchdogTimerId);
    } else {
      peerObj.connectionState = "connecting";
      armIceWatchdog(peerObj);
    }
    syncVideoGridDom();
    updateTopNetworkPill();
  };

  pc.onconnectionstatechange = handleStateChange;
  pc.oniceconnectionstatechange = handleStateChange;
  armIceWatchdog(peerObj);

  return peerObj;
}

function armIceWatchdog(peer) {
  if (!peer || peer.iceWatchdogTimerId) return;
  peer.iceWatchdogTimerId = setTimeout(async () => {
    peer.iceWatchdogTimerId = null;
    if (!kaiwaState.activeRoom || !kaiwaState.peers.has(String(peer.userId))) return;
    const cs = peer.pc.connectionState;
    const ics = peer.pc.iceConnectionState;
    if (cs === "connected" || ics === "connected" || ics === "completed") return;

    if (peer.iceRestartAttempts === 0) {
      peer.iceRestartAttempts = 1;
      if (!peer.polite) {
        await negotiatePeerOffer(peer, true);
      }
      armIceWatchdog(peer);
      return;
    }
    updateIceWarningBanner(peer);
  }, 9000);
}

function updateIceWarningBanner(peer) {
  const banner = $("#kaiwa-ice-warning");
  const textEl = $("#kaiwa-ice-warning-text");
  if (!banner || !textEl || !peer) return;
  const turnOn = Boolean((kaiwaState.rtcConfig || FALLBACK_RTC_CONFIG).turnConfigured);
  textEl.textContent = turnOn
    ? "⚠️ Kết nối media giữa 2 thiết bị đang chậm/gián đoạn. Bấm “Thử kết nối lại” để tạo lại đường truyền TURN."
    : "⚠️ Không thể nối trực tiếp camera/mic giữa 2 thiết bị (thường do điện thoại dùng 4G hoặc khác mạng Wi-Fi mà server chưa bật TURN). Hãy thử cùng 1 Wi-Fi hoặc cấu hình RTC_TURN_URL trên Render.";
  banner.hidden = false;
  if (!peer.hasShownIceWarning) {
    peer.hasShownIceWarning = true;
    toast(turnOn ? "Đường truyền WebRTC đang chậm — đang thử kết nối lại…" : "Khác mạng 4G/Wi-Fi cần cấu hình TURN server (RTC_TURN_URL) để truyền cam & tiếng!", "info", 6000);
  }
}

async function negotiatePeerOffer(peer, iceRestart) {
  if (!peer || !kaiwaState.activeRoom) return;
  const pc = peer.pc;
  if (pc.signalingState === "closed") return;
  if (peer.makingOffer) return;

  try {
    peer.makingOffer = true;
    const offer = await pc.createOffer(iceRestart ? { iceRestart: true } : undefined);
    if (pc.signalingState !== "stable") return;
    await pc.setLocalDescription(offer);
    window.kotobaRealtime?.send({
      type: "webrtc-offer",
      roomId: kaiwaState.activeRoom.id,
      targetUserId: peer.userId,
      sdp: pc.localDescription.toJSON ? pc.localDescription.toJSON() : pc.localDescription
    });
  } catch (err) {
    console.error("WebRTC negotiatePeerOffer failed:", err);
  } finally {
    peer.makingOffer = false;
  }
}

async function handleIncomingSessionDescription(fromUserId, fromName, sdp) {
  if (!sdp || !sdp.type) return;
  const peer = await ensurePeerConnection(fromUserId, fromName);
  const pc = peer.pc;
  if (pc.signalingState === "closed") return;

  try {
    const readyForOffer = !peer.makingOffer && (pc.signalingState === "stable" || peer.isSettingRemoteAnswerPending);
    const offerCollision = sdp.type === "offer" && !readyForOffer;

    peer.ignoreOffer = !peer.polite && offerCollision;
    if (peer.ignoreOffer) {
      return;
    }

    peer.isSettingRemoteAnswerPending = sdp.type === "answer";
    if (offerCollision && pc.signalingState !== "stable") {
      // Sequential rollback + remote description for iOS Safari / WebKit reliability
      await pc.setLocalDescription({ type: "rollback" });
      await pc.setRemoteDescription(new RTCSessionDescription(sdp));
    } else {
      await pc.setRemoteDescription(new RTCSessionDescription(sdp));
    }
    peer.isSettingRemoteAnswerPending = false;

    await flushPendingIceCandidates(peer);

    if (sdp.type === "offer") {
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      window.kotobaRealtime?.send({
        type: "webrtc-answer",
        roomId: kaiwaState.activeRoom.id,
        targetUserId: peer.userId,
        sdp: pc.localDescription.toJSON ? pc.localDescription.toJSON() : pc.localDescription
      });
    }
  } catch (err) {
    peer.isSettingRemoteAnswerPending = false;
    console.error("Failed handling WebRTC SDP:", err);
  }
}

async function handleIncomingIceCandidate(fromUserId, fromName, candidate) {
  if (!candidate) return;
  const peer = await ensurePeerConnection(fromUserId, fromName);
  const pc = peer.pc;
  if (pc.signalingState === "closed") return;

  if (!pc.remoteDescription || !pc.remoteDescription.type) {
    peer.pendingCandidates.push(candidate);
    return;
  }
  try {
    await pc.addIceCandidate(new RTCIceCandidate(candidate));
  } catch (err) {
    if (!peer.ignoreOffer) {
      console.debug("Ignored ICE candidate:", err?.message || err);
    }
  }
}

async function flushPendingIceCandidates(peer) {
  if (!peer.pendingCandidates.length) return;
  const queued = peer.pendingCandidates.splice(0);
  for (const cand of queued) {
    try {
      await peer.pc.addIceCandidate(new RTCIceCandidate(cand));
    } catch {
      // ignore stale candidate
    }
  }
}

function scheduleIceRestart(peer, delayMs) {
  clearTimeout(peer.disconnectTimerId);
  peer.disconnectTimerId = setTimeout(async () => {
    if (!kaiwaState.activeRoom || !kaiwaState.peers.has(String(peer.userId))) return;
    const cs = peer.pc.connectionState;
    const ics = peer.pc.iceConnectionState;
    if (cs === "connected" || ics === "connected" || ics === "completed") return;

    if (peer.iceRestartAttempts >= 3) {
      peer.connectionState = "failed";
      syncVideoGridDom();
      return;
    }
    peer.iceRestartAttempts += 1;
    await restartPeerIce(peer.userId, false);
  }, delayMs);
}

async function restartPeerIce(peerUserId, manual) {
  const peer = kaiwaState.peers.get(String(peerUserId));
  if (!peer) return;
  if (manual) {
    peer.iceRestartAttempts = 0;
    toast(`🔄 Đang thiết lập lại kết nối WebRTC với ${peer.name}…`, "info", 2600);
  }
  peer.connectionState = "reconnecting";
  syncVideoGridDom();
  await negotiatePeerOffer(peer, true);
}

async function reconnectAllPeers() {
  if (!kaiwaState.activeRoom) return;
  window.kotobaRealtime?.reconnectNow?.();
  announcePeerReady();
  for (const peer of kaiwaState.peers.values()) {
    await restartPeerIce(peer.userId, false);
  }
  toast("🔄 Đã gửi yêu cầu kết nối lại âm thanh & video (ICE Restart).", "info", 3000);
}

/* ----- Anti-Lag Adaptive Bitrate, Network Monitor & Voice Activity Detection ----- */

async function applyAdaptiveEncoding(peer) {
  if (!peer?.videoTransceiver?.sender) return;
  const sender = peer.videoTransceiver.sender;
  if (typeof sender.getParameters !== "function" || typeof sender.setParameters !== "function") return;

  try {
    const profile = getActiveAdaptiveProfile();
    const params = sender.getParameters();
    if (!params.encodings || !params.encodings.length) {
      params.encodings = [{}];
    }
    const enc = params.encodings[0];
    if (kaiwaState.screenSharing) {
      // Keep crisp resolution for shared code/slides, lower fps to save bandwidth
      enc.maxBitrate = 1500 * 1000;
      enc.maxFramerate = 15;
      enc.scaleResolutionDownBy = 1;
      params.degradationPreference = "maintain-resolution";
    } else if (profile.maxVideoKbps > 0) {
      enc.maxBitrate = profile.maxVideoKbps * 1000;
      enc.maxFramerate = profile.fps || 24;
      enc.scaleResolutionDownBy = profile.width <= 480 ? 1.5 : 1;
      params.degradationPreference = "maintain-framerate";
    }
    await sender.setParameters(params);
  } catch {
    // Some browsers disallow setParameters before track is attached — safely ignored
  }
}

function rebalanceAllPeerEncodings() {
  kaiwaState.peers.forEach((peer) => applyAdaptiveEncoding(peer));
}

function startStatsAndVadLoops() {
  stopStatsAndVadLoops();
  kaiwaState.statsTimerId = setInterval(pollWebRtcStats, 2500);
  kaiwaState.vadTimerId = setInterval(sampleVoiceActivity, 200);
}

function stopStatsAndVadLoops() {
  clearInterval(kaiwaState.statsTimerId);
  clearInterval(kaiwaState.vadTimerId);
  kaiwaState.statsTimerId = null;
  kaiwaState.vadTimerId = null;
}

async function pollWebRtcStats() {
  if (!kaiwaState.activeRoom || kaiwaState.peers.size === 0) return;

  let worstLoss = 0;
  let worstRtt = 0;
  let anyConnected = false;

  for (const peer of kaiwaState.peers.values()) {
    if (peer.pc.connectionState !== "connected" && peer.pc.iceConnectionState !== "connected") continue;
    anyConnected = true;
    try {
      const report = await peer.pc.getStats();
      let rttMs = null;
      let bytesReceived = 0;
      let packetsLost = 0;
      let packetsReceived = 0;
      let localCandId = null;
      const localCandidates = new Map();

      report.forEach((stat) => {
        if (stat.type === "local-candidate") {
          localCandidates.set(stat.id, stat.candidateType || "");
        } else if (stat.type === "candidate-pair" && (stat.state === "succeeded" || stat.nominated)) {
          if (typeof stat.currentRoundTripTime === "number") {
            rttMs = Math.round(stat.currentRoundTripTime * 1000);
          }
          if (stat.localCandidateId) localCandId = stat.localCandidateId;
        } else if (stat.type === "inbound-rtp" && !stat.isRemote) {
          bytesReceived += stat.bytesReceived || 0;
          packetsLost += stat.packetsLost || 0;
          packetsReceived += stat.packetsReceived || 0;
        }
      });

      const now = Date.now();
      let kbps = 0;
      let lossPct = 0;
      if (peer.prevStats && now > peer.prevStats.ts) {
        const dtSec = (now - peer.prevStats.ts) / 1000;
        const dBytes = Math.max(0, bytesReceived - peer.prevStats.bytesReceived);
        const dLost = Math.max(0, packetsLost - peer.prevStats.packetsLost);
        const dRecv = Math.max(0, packetsReceived - peer.prevStats.packetsReceived);
        kbps = Math.round((dBytes * 8) / (dtSec * 1000));
        lossPct = dRecv + dLost > 0 ? Math.round((dLost / (dRecv + dLost)) * 1000) / 10 : 0;
      }
      peer.prevStats = { ts: now, bytesReceived, packetsLost, packetsReceived };

      const candType = localCandId ? (localCandidates.get(localCandId) || "") : "";
      const relayType = candType === "relay" ? "TURN Relay" : candType === "srflx" ? "P2P STUN" : candType === "host" ? "P2P LAN" : "WebRTC";
      const quality = (lossPct >= 8 || (rttMs != null && rttMs >= 420))
        ? "poor"
        : (lossPct >= 3 || (rttMs != null && rttMs >= 200))
          ? "fair"
          : "good";

      peer.stats = { rttMs, lossPct, kbps, quality, relayType };
      worstLoss = Math.max(worstLoss, lossPct);
      if (rttMs != null) worstRtt = Math.max(worstRtt, rttMs);
    } catch {
      // ignore transient stats error
    }
  }

  // Adaptive congestion controller (Audio-First auto-degrade like Zoom / FaceTime / Meet)
  if (anyConnected && kaiwaState.qualityMode === "auto") {
    if (worstLoss >= 8 || worstRtt >= 450) {
      kaiwaState.badStatsStreak += 1;
      kaiwaState.goodStatsStreak = 0;
      if (!kaiwaState.autoDegraded && kaiwaState.badStatsStreak >= 2) {
        kaiwaState.autoDegraded = true;
        rebalanceAllPeerEncodings();
        toast("📉 Mạng đang yếu — đã tự động giảm bitrate video để giữ âm thanh mượt!", "info", 4200);
      }
    } else if (worstLoss < 2 && worstRtt < 180) {
      kaiwaState.goodStatsStreak += 1;
      kaiwaState.badStatsStreak = 0;
      if (kaiwaState.autoDegraded && kaiwaState.goodStatsStreak >= 3) {
        kaiwaState.autoDegraded = false;
        rebalanceAllPeerEncodings();
        toast("📈 Mạng đã ổn định — khôi phục chất lượng video tự động.", "success", 2800);
      }
    }
  }

  updateTopNetworkPill();
  updatePeerTileBadges();
  if (!$("#kaiwa-settings-modal")?.hidden) renderDiagnosticsTable();
}

function getAudioContext() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!kaiwaState.audioCtx || kaiwaState.audioCtx.state === "closed") {
    kaiwaState.audioCtx = new Ctx();
  }
  return kaiwaState.audioCtx;
}

function createStreamAnalyser(stream) {
  try {
    if (!stream || !stream.getAudioTracks().length) return null;
    const ctx = getAudioContext();
    if (!ctx) return null;
    const src = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.5;
    src.connect(analyser);
    return { analyser, data: new Uint8Array(analyser.frequencyBinCount) };
  } catch {
    return null;
  }
}

function attachLocalVad() {
  kaiwaState.localAnalyser = createStreamAnalyser(kaiwaState.localStream);
}

function attachRemoteVad(peer) {
  if (!peer || peer.audioAnalyser) return;
  if (!kaiwaState.audioCtx || kaiwaState.audioCtx.state !== "running") return;
  try {
    const audioTrack = (peer.audioStream || peer.stream)?.getAudioTracks?.()[0];
    if (!audioTrack || typeof audioTrack.clone !== "function") return;
    // Clone the remote track so Web Audio never interferes with <audio> playback on iOS Safari
    const clonedStream = new MediaStream([audioTrack.clone()]);
    peer.audioAnalyser = createStreamAnalyser(clonedStream);
  } catch {
    peer.audioAnalyser = null;
  }
}

function readAnalyserRms(holder) {
  if (!holder) return 0;
  holder.analyser.getByteTimeDomainData(holder.data);
  let sum = 0;
  for (let i = 0; i < holder.data.length; i++) {
    const v = (holder.data[i] - 128) / 128;
    sum += v * v;
  }
  return Math.sqrt(sum / holder.data.length);
}

function sampleVoiceActivity() {
  if (!kaiwaState.activeRoom) return;
  const localSpeaking = kaiwaState.micOn && readAnalyserRms(kaiwaState.localAnalyser) > 0.032;
  if (localSpeaking !== kaiwaState.localSpeaking) {
    kaiwaState.localSpeaking = localSpeaking;
    const selfTile = document.querySelector(`.kaiwa-video-tile[data-tile-key="self"]`);
    if (selfTile) selfTile.classList.toggle("is-speaking", localSpeaking);
  }

  kaiwaState.peers.forEach((peer) => {
    const speaking = peer.micOn && readAnalyserRms(peer.audioAnalyser) > 0.032;
    if (speaking !== peer.speaking) {
      peer.speaking = speaking;
      const tile = document.querySelector(`.kaiwa-video-tile[data-tile-key="peer-${peer.userId}"]`);
      if (tile) tile.classList.toggle("is-speaking", speaking);
    }
  });
}

function updateTopNetworkPill() {
  const pill = $("#kaiwa-net-pill");
  if (!pill) return;
  const peers = Array.from(kaiwaState.peers.values());
  if (!peers.length) {
    pill.className = "kaiwa-net-pill";
    pill.textContent = "📡 Sẵn sàng";
    return;
  }
  const connected = peers.filter((p) => p.connectionState === "connected");
  if (!connected.length) {
    pill.className = "kaiwa-net-pill is-fair";
    pill.textContent = "⏳ Đang nối P2P…";
    return;
  }
  const maxRtt = Math.max(...connected.map((p) => p.stats.rttMs ?? 0));
  const worst = connected.some((p) => p.stats.quality === "poor")
    ? "poor"
    : connected.some((p) => p.stats.quality === "fair")
      ? "fair"
      : "good";
  const label = worst === "poor" ? "🔴 Mạng yếu" : worst === "fair" ? "🟡 Mạng TB" : "🟢 Mạng mượt";
  pill.className = `kaiwa-net-pill is-${worst}`;
  pill.textContent = maxRtt > 0 ? `${label} · ${maxRtt}ms` : label;
}

function updatePeerTileBadges() {
  kaiwaState.peers.forEach((peer) => {
    const badge = document.querySelector(`.kaiwa-video-tile[data-tile-key="peer-${peer.userId}"] .kaiwa-tile-net`);
    if (!badge) return;
    if (peer.connectionState === "connected") {
      const icon = peer.stats.quality === "poor" ? "🔴" : peer.stats.quality === "fair" ? "🟡" : "🟢";
      const rttTxt = peer.stats.rttMs != null ? ` ${peer.stats.rttMs}ms` : "";
      const modeTxt = peer.stats.relayType ? ` · ${peer.stats.relayType}` : "";
      badge.textContent = `${icon}${rttTxt}${modeTxt}`;
      badge.hidden = false;
    } else {
      badge.hidden = true;
    }
  });
}

function removePeerConnection(peerUserId) {
  const key = String(peerUserId);
  const peer = kaiwaState.peers.get(key);
  if (!peer) return;
  clearTimeout(peer.disconnectTimerId);
  clearTimeout(peer.iceWatchdogTimerId);
  try {
    peer.pc.onnegotiationneeded = null;
    peer.pc.onicecandidate = null;
    peer.pc.ontrack = null;
    peer.pc.onconnectionstatechange = null;
    peer.pc.oniceconnectionstatechange = null;
    peer.pc.close();
  } catch {
    // ignore
  }
  kaiwaState.peers.delete(key);
}

function cleanupPeersOnly() {
  Array.from(kaiwaState.peers.keys()).forEach((k) => removePeerConnection(k));
  kaiwaState.peers.clear();
}

/* =========================================================================
   DOM-PRESERVING VIDEO GRID (ZERO FLICKER + GUARANTEED AUDIO/VIDEO PLAYBACK)
   ========================================================================= */

function remoteHasDisplayableVideo(peer, videoEl) {
  const vStream = peer?.videoStream || peer?.stream;
  if (!vStream) return false;
  const vTracks = vStream.getVideoTracks().filter((t) => t.readyState === "live");
  if (!vTracks.length) return false;
  if (peer.hasReceivedMediaState && !peer.camOn && !peer.screenSharing) return false;
  const hasDecodedFrame = Boolean(videoEl && videoEl.readyState >= 2 && videoEl.videoWidth > 0);
  return Boolean(hasDecodedFrame || peer.camOn || peer.screenSharing || vTracks.some((t) => !t.muted));
}

function remoteFallbackMessage(peer) {
  if (!peer) return "Đang chờ kết nối…";
  if (peer.connectionState === "failed") return "Mất kết nối media — bấm thử lại";
  if (peer.connectionState === "reconnecting") return "Đang tự động kết nối lại…";
  if (peer.connectionState === "connected") {
    return peer.micOn ? "🎙 Đã kết nối · Camera đang tắt" : "🔇 Đã kết nối · Mic & Cam tắt";
  }
  return "⏳ Đang bắt tay WebRTC…";
}

function safePlayMediaElement(el) {
  if (!el || !el.srcObject) return;
  const p = el.play();
  if (p && typeof p.catch === "function") {
    p.catch((err) => {
      if (err?.name === "NotAllowedError") {
        kaiwaState.autoplayBlocked = true;
        const banner = $("#kaiwa-autoplay-banner");
        if (banner) banner.hidden = false;
      }
    });
  }
}

function unlockAllRemoteAudio() {
  kaiwaState.autoplayBlocked = false;
  const banner = $("#kaiwa-autoplay-banner");
  if (banner) banner.hidden = true;
  const ctx = getAudioContext();
  if (ctx && ctx.state === "suspended") {
    ctx.resume().then(() => {
      kaiwaState.peers.forEach((peer) => attachRemoteVad(peer));
    }).catch(() => {});
  }
  document.querySelectorAll("#kaiwa-video-grid video, #kaiwa-video-grid audio").forEach((el) => {
    if (el.srcObject) el.play?.().catch(() => {});
  });
}

function syncVideoGridDom() {
  const grid = $("#kaiwa-video-grid");
  const room = kaiwaState.activeRoom;
  if (!grid || !room) return;

  const myName = state.name || "Bạn";
  const desiredKeys = [];

  // 1. Celebrity VIP tile
  if (room.roomType === "CELEBRITY" && room.celebrity) {
    desiredKeys.push("celebrity");
    ensureCelebrityTile(grid, room.celebrity);
  }

  // 2. Remote peer tiles
  const remotePeers = (room.peers || []).filter((p) => Number(p.userId) !== Number(room.myUserId));
  remotePeers.forEach((rp) => {
    const key = `peer-${rp.userId}`;
    desiredKeys.push(key);
    upsertRemotePeerTile(grid, room, rp);
  });

  // 3. Group waiting hint tile (only when host is alone)
  if (room.roomType === "GROUP" && remotePeers.length === 0) {
    desiredKeys.push("waiting-group");
    ensureWaitingGroupTile(grid, room);
  }

  // 4. Local self tile
  desiredKeys.push("self");
  upsertSelfTile(grid, room, myName);

  // Remove obsolete tiles
  const desiredSet = new Set(desiredKeys);
  Array.from(grid.children).forEach((child) => {
    if (!desiredSet.has(child.dataset.tileKey)) child.remove();
  });

  // Validate pinned tile still exists
  if (kaiwaState.pinnedTileKey && !desiredSet.has(kaiwaState.pinnedTileKey)) {
    kaiwaState.pinnedTileKey = null;
  }

  // Apply Spotlight / Grid layout classes cleanly without recreating nodes
  const hasPin = Boolean(kaiwaState.pinnedTileKey);
  grid.classList.toggle("is-spotlight", hasPin);
  grid.classList.toggle("is-single", !hasPin && desiredKeys.length === 1);
  grid.classList.toggle("is-duo", !hasPin && desiredKeys.length === 2);

  Array.from(grid.children).forEach((child) => {
    const isPinned = hasPin && child.dataset.tileKey === kaiwaState.pinnedTileKey;
    child.classList.toggle("is-pinned", isPinned);
    const pinBtn = child.querySelector("[data-kaiwa-pin]");
    if (pinBtn) {
      pinBtn.classList.toggle("is-active", isPinned);
      pinBtn.title = isPinned ? "Bỏ ghim toàn khung" : "Ghim lớn màn hình này";
      pinBtn.textContent = isPinned ? "📌 Bỏ ghim" : "📌";
    }
  });

  // Move pinned tile first in DOM order for CSS Grid spotlight row
  if (hasPin) {
    const pinnedEl = grid.querySelector(`[data-tile-key="${kaiwaState.pinnedTileKey}"]`);
    if (pinnedEl && grid.firstElementChild !== pinnedEl) {
      grid.prepend(pinnedEl);
    }
  }
}

function ensureCelebrityTile(grid, c) {
  let tile = grid.querySelector('[data-tile-key="celebrity"]');
  if (tile) return;
  tile = document.createElement("article");
  tile.className = "kaiwa-video-tile is-celebrity";
  tile.dataset.tileKey = "celebrity";
  tile.innerHTML = `
    <div class="kaiwa-celeb-stage">
      <div class="kaiwa-celeb-orb">${escapeHtml(c.avatarEmoji)}</div>
      <strong>${escapeHtml(c.name)}</strong>
      <small>${escapeHtml(c.nameJa)} · Mentor đang kết nối</small>
      <p class="kaiwa-celeb-sub" lang="ja">${escapeHtml(c.greetingJa)}</p>
      <div class="kaiwa-celeb-stage-btns">
        <button type="button" class="mini-action-btn" data-kaiwa-speak="${escapeHtml(c.greetingJa)}">🔊 Nghe chào</button>
      </div>
    </div>
    <div class="kaiwa-tile-label"><span>⭐ ${escapeHtml(c.nameJa)}</span><span>🔊</span></div>`;
  grid.appendChild(tile);
}

function ensureWaitingGroupTile(grid, room) {
  let tile = grid.querySelector('[data-tile-key="waiting-group"]');
  if (tile) return;
  tile = document.createElement("article");
  tile.className = "kaiwa-video-tile is-waiting-peer";
  tile.dataset.tileKey = "waiting-group";
  tile.innerHTML = `
    <div class="kaiwa-avatar-fallback">
      <span>👥</span>
      <strong>Đang chờ thành viên khác</strong>
      <small>Chia sẻ mã phòng <code>${escapeHtml(room.roomCode)}</code> để mời bạn bè cùng vào gọi!</small>
    </div>`;
  grid.appendChild(tile);
}

function upsertRemotePeerTile(grid, room, rp) {
  const key = `peer-${rp.userId}`;
  const conn = kaiwaState.peers.get(String(rp.userId));
  let tile = grid.querySelector(`[data-tile-key="${key}"]`);

  if (!tile) {
    tile = document.createElement("article");
    tile.className = "kaiwa-video-tile";
    tile.dataset.tileKey = key;
    tile.dataset.peerTile = String(rp.userId);
    tile.innerHTML = `
      <video class="kaiwa-video-el" autoplay playsinline muted data-remote-video="${rp.userId}"></video>
      <audio autoplay playsinline data-remote-audio="${rp.userId}"></audio>
      <div class="kaiwa-avatar-fallback">
        <span class="kaiwa-avatar-initial"></span>
        <small class="kaiwa-fallback-status"></small>
        <button type="button" class="mini-action-btn kaiwa-retry-peer-btn" data-kaiwa-retry-peer="${rp.userId}" hidden>🔄 Kết nối lại</button>
      </div>
      <div class="kaiwa-tile-topbadges">
        <span class="kaiwa-tile-net" hidden></span>
        <span class="kaiwa-tile-screen-pill" hidden>🖥 Đang chia sẻ màn hình</span>
        <span class="kaiwa-tile-hand" hidden>✋ Giơ tay</span>
        <button type="button" class="kaiwa-tile-pin" data-kaiwa-pin="${key}" title="Ghim lớn màn hình này">📌</button>
        ${room.isHost ? `<button type="button" class="kaiwa-tile-kick" data-kaiwa-kick="${rp.userId}" title="Xóa người này khỏi phòng">✕ Mời ra</button>` : ""}
      </div>
      <div class="kaiwa-tile-label">
        <span class="kaiwa-tile-name"></span>
        <span class="kaiwa-tile-mic"></span>
      </div>`;
    grid.appendChild(tile);

    // Flip fallback off the moment remote video frames start decoding
    const videoEl = tile.querySelector("video");
    videoEl.addEventListener("loadeddata", () => syncVideoGridDom());
    videoEl.addEventListener("playing", () => syncVideoGridDom());
  }

  const videoEl = tile.querySelector("video");
  const audioEl = tile.querySelector("audio");
  const fallbackEl = tile.querySelector(".kaiwa-avatar-fallback");
  const initialEl = tile.querySelector(".kaiwa-avatar-initial");
  const statusEl = tile.querySelector(".kaiwa-fallback-status");
  const retryBtn = tile.querySelector(".kaiwa-retry-peer-btn");
  const screenPill = tile.querySelector(".kaiwa-tile-screen-pill");
  const handPill = tile.querySelector(".kaiwa-tile-hand");
  const nameEl = tile.querySelector(".kaiwa-tile-name");
  const micEl = tile.querySelector(".kaiwa-tile-mic");

  // Bind separate video-only & audio-only streams for mobile Safari/Chrome reliability
  if (conn) {
    const vStream = conn.videoStream || conn.stream;
    const aStream = conn.audioStream || conn.stream;
    if (vStream && videoEl.srcObject !== vStream) {
      videoEl.srcObject = vStream;
    }
    if (aStream && audioEl.srcObject !== aStream) {
      audioEl.srcObject = aStream;
      if (kaiwaState.selectedSpeakerId && typeof audioEl.setSinkId === "function") {
        audioEl.setSinkId(kaiwaState.selectedSpeakerId).catch(() => {});
      }
    }
    if (vStream && vStream.getVideoTracks().length > 0 && videoEl.paused) safePlayMediaElement(videoEl);
    if (aStream && aStream.getAudioTracks().length > 0 && audioEl.paused) safePlayMediaElement(audioEl);
  }

  const showVideo = remoteHasDisplayableVideo(conn, videoEl);
  videoEl.hidden = !showVideo;
  videoEl.classList.toggle("is-screen", Boolean(conn?.screenSharing));
  fallbackEl.hidden = showVideo;

  initialEl.textContent = (rp.name || "U").charAt(0).toUpperCase();
  statusEl.textContent = remoteFallbackMessage(conn);
  if (retryBtn) retryBtn.hidden = !(conn && (conn.connectionState === "failed" || conn.connectionState === "reconnecting"));
  if (screenPill) screenPill.hidden = !Boolean(conn?.screenSharing);
  if (handPill) handPill.hidden = !Boolean(conn?.handRaised);
  nameEl.textContent = `${rp.isHost ? "👑 " : ""}${rp.name}`;
  micEl.textContent = (conn ? conn.micOn : true) ? "🎙" : "🔇";
  tile.classList.toggle("is-speaking", Boolean(conn?.speaking));
}

function upsertSelfTile(grid, room, myName) {
  let tile = grid.querySelector('[data-tile-key="self"]');
  if (!tile) {
    tile = document.createElement("article");
    tile.className = "kaiwa-video-tile is-self";
    tile.dataset.tileKey = "self";
    tile.innerHTML = `
      <video class="kaiwa-video-el is-mirror" id="kaiwa-local-video" autoplay playsinline muted></video>
      <div class="kaiwa-avatar-fallback">
        <span class="kaiwa-avatar-initial"></span>
        <small class="kaiwa-fallback-status"></small>
      </div>
      <div class="kaiwa-tile-topbadges">
        <span class="kaiwa-tile-screen-pill" hidden>🖥 Bạn đang chia sẻ</span>
        <span class="kaiwa-tile-hand" hidden>✋ Giơ tay</span>
        <button type="button" class="kaiwa-tile-pin" data-kaiwa-pin="self" title="Ghim lớn màn hình này">📌</button>
      </div>
      <div class="kaiwa-tile-label">
        <span class="kaiwa-tile-name"></span>
        <span class="kaiwa-tile-mic"></span>
      </div>`;
    grid.appendChild(tile);
  }

  const videoEl = tile.querySelector("video");
  const fallbackEl = tile.querySelector(".kaiwa-avatar-fallback");
  const initialEl = tile.querySelector(".kaiwa-avatar-initial");
  const statusEl = tile.querySelector(".kaiwa-fallback-status");
  const screenPill = tile.querySelector(".kaiwa-tile-screen-pill");
  const handPill = tile.querySelector(".kaiwa-tile-hand");
  const nameEl = tile.querySelector(".kaiwa-tile-name");
  const micEl = tile.querySelector(".kaiwa-tile-mic");

  const activeStream = kaiwaState.screenSharing && kaiwaState.screenStream
    ? kaiwaState.screenStream
    : kaiwaState.localStream;
  const showLocalVideo = Boolean(
    (kaiwaState.screenSharing && kaiwaState.screenStream?.getVideoTracks()?.some((t) => t.readyState === "live"))
    || (kaiwaState.camOn && kaiwaState.localStream?.getVideoTracks()?.some((t) => t.readyState === "live"))
  );

  videoEl.hidden = !showLocalVideo;
  // Never mirror shared screen text! Only mirror front camera preview
  videoEl.classList.toggle("is-mirror", !kaiwaState.screenSharing);
  videoEl.classList.toggle("is-screen", kaiwaState.screenSharing);
  fallbackEl.hidden = showLocalVideo;

  if (showLocalVideo && activeStream) {
    if (videoEl.srcObject !== activeStream) {
      videoEl.srcObject = activeStream;
    }
    videoEl.play?.().catch(() => {});
  } else if (videoEl.srcObject) {
    videoEl.srcObject = null;
  }

  initialEl.textContent = myName.charAt(0).toUpperCase();
  statusEl.textContent = kaiwaState.qualityMode === "audio"
    ? "🎧 Chế độ chỉ âm thanh (Tiết kiệm mạng)"
    : kaiwaState.micOn
      ? "🎙 Mic bật · Camera đang tắt"
      : "🔇 Mic & Camera đang tắt";
  if (screenPill) screenPill.hidden = !kaiwaState.screenSharing;
  if (handPill) handPill.hidden = !kaiwaState.handRaised;
  nameEl.textContent = `${room.isHost ? "👑 " : ""}${myName} (Bạn)`;
  micEl.textContent = kaiwaState.micOn ? "🎙" : "🔇";
  tile.classList.toggle("is-speaking", kaiwaState.localSpeaking);
}

/* =========================================================================
   MEDIA CONTROLS: MIC, CAM, SCREEN SHARE, DEVICES, QUALITY, SUBTITLES
   ========================================================================= */

function updateMediaDockButtons(broadcast = true) {
  const micBtn = $("#kaiwa-mic-btn");
  const camBtn = $("#kaiwa-cam-btn");
  const scrBtn = $("#kaiwa-screen-btn");
  const handBtn = $("#kaiwa-hand-btn");
  const subBtn = $("#kaiwa-subtitle-btn");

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
    scrBtn.querySelector("span").textContent = kaiwaState.screenSharing ? "Dừng chia sẻ" : "Chia sẻ";
  }
  if (handBtn) {
    handBtn.classList.toggle("is-active", kaiwaState.handRaised);
    handBtn.querySelector("span").textContent = kaiwaState.handRaised ? "Hạ tay" : "Giơ tay";
  }
  if (subBtn) {
    subBtn.classList.toggle("is-active", kaiwaState.subtitleOn);
    subBtn.querySelector("span").textContent = kaiwaState.subtitleOn ? "CC Nhật: Bật" : "Phụ đề Nhật";
  }
  if (broadcast && kaiwaState.activeRoom) {
    broadcastCurrentMediaState();
  }
}

async function replaceOutgoingTrackOnPeers(kind, newTrack) {
  for (const peer of kaiwaState.peers.values()) {
    const transceiver = kind === "video" ? peer.videoTransceiver : peer.audioTransceiver;
    if (transceiver?.sender) {
      try {
        await transceiver.sender.replaceTrack(newTrack);
        if (kind === "video") await applyAdaptiveEncoding(peer);
      } catch (err) {
        console.error(`Failed replaceTrack(${kind}) for peer ${peer.userId}:`, err);
      }
    } else if (newTrack) {
      const stream = kind === "video" && kaiwaState.screenSharing && kaiwaState.screenStream
        ? kaiwaState.screenStream
        : kaiwaState.localStream;
      const tr = peer.pc.addTransceiver(newTrack, {
        direction: "sendrecv",
        streams: stream ? [stream] : []
      });
      if (kind === "video") peer.videoTransceiver = tr;
      else peer.audioTransceiver = tr;
    }
  }
}

async function toggleKaiwaMic() {
  const existing = getCurrentOutgoingAudioTrack();
  if (!existing) {
    // Lazy acquisition: user joined without mic or denied earlier -> try requesting mic now!
    if (!navigator.mediaDevices?.getUserMedia) {
      toast("Trình duyệt không hỗ trợ Micro.", "error");
      return;
    }
    try {
      const audioStream = await navigator.mediaDevices.getUserMedia({
        audio: buildAudioConstraints(kaiwaState.selectedMicId),
        video: false
      });
      const track = audioStream.getAudioTracks()[0];
      if (!kaiwaState.localStream) kaiwaState.localStream = new MediaStream();
      kaiwaState.localStream.addTrack(track);
      kaiwaState.micOn = true;
      attachLocalVad();
      await replaceOutgoingTrackOnPeers("audio", track);
      toast("🎙 Đã bật Micro thành công!", "success", 2200);
    } catch (err) {
      toast(describeMediaError(err, "Micro"), "error", 4500);
      return;
    }
  } else {
    kaiwaState.micOn = !kaiwaState.micOn;
    kaiwaState.localStream.getAudioTracks().forEach((t) => { t.enabled = kaiwaState.micOn; });
  }
  updateMediaDockButtons(true);
  syncVideoGridDom();
}

async function toggleKaiwaCam() {
  if (kaiwaState.qualityMode === "audio") {
    kaiwaState.qualityMode = "auto";
    if ($("#kaiwa-quality-select")) $("#kaiwa-quality-select").value = "auto";
  }

  const existing = kaiwaState.localStream?.getVideoTracks()?.find((t) => t.readyState === "live");
  if (!existing) {
    // Lazy acquisition: user joined voice-only or camera was busy earlier -> acquire camera now!
    if (!navigator.mediaDevices?.getUserMedia) {
      toast("Trình duyệt không hỗ trợ Camera.", "error");
      return;
    }
    try {
      const camStream = await navigator.mediaDevices.getUserMedia({
        video: buildVideoConstraints(kaiwaState.selectedCamId),
        audio: false
      });
      const camTrack = camStream.getVideoTracks()[0];
      if (!kaiwaState.localStream) kaiwaState.localStream = new MediaStream();
      kaiwaState.localStream.addTrack(camTrack);
      kaiwaState.camOn = true;
      if (!kaiwaState.screenSharing) {
        await replaceOutgoingTrackOnPeers("video", camTrack);
      }
      toast("📹 Đã mở Camera thành công!", "success", 2200);
    } catch (err) {
      toast(describeMediaError(err, "Camera"), "info", 5000);
      return;
    }
  } else {
    kaiwaState.camOn = !kaiwaState.camOn;
    existing.enabled = kaiwaState.camOn;
    if (!kaiwaState.screenSharing) {
      await replaceOutgoingTrackOnPeers("video", kaiwaState.camOn ? existing : null);
    }
  }
  updateMediaDockButtons(true);
  syncVideoGridDom();
}

async function toggleKaiwaScreenShare() {
  if (kaiwaState.screenSharing) {
    await stopScreenShareInternal();
    return;
  }
  if (!navigator.mediaDevices?.getDisplayMedia) {
    toast("Trình duyệt không hỗ trợ chia sẻ màn hình (cần Chrome/Edge/Firefox desktop).", "error");
    return;
  }
  try {
    const scr = await navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: { ideal: 15, max: 30 } },
      audio: false
    });
    const screenTrack = scr.getVideoTracks()[0];
    if (!screenTrack) return;

    kaiwaState.screenStream = scr;
    kaiwaState.screenSharing = true;
    await replaceOutgoingTrackOnPeers("video", screenTrack);

    screenTrack.onended = () => {
      stopScreenShareInternal();
    };
    kaiwaState.pinnedTileKey = "self";
    updateMediaDockButtons(true);
    syncVideoGridDom();
    toast("🖥 Đang chia sẻ màn hình tới cả phòng!", "success", 2800);
  } catch (err) {
    if (err?.name !== "AbortError" && err?.name !== "NotAllowedError") {
      toast("Không thể chia sẻ màn hình.", "error");
    }
  }
}

async function stopScreenShareInternal() {
  if (!kaiwaState.screenSharing && !kaiwaState.screenStream) return;
  if (kaiwaState.screenStream) {
    kaiwaState.screenStream.getTracks().forEach((t) => t.stop());
    kaiwaState.screenStream = null;
  }
  kaiwaState.screenSharing = false;
  if (kaiwaState.pinnedTileKey === "self") kaiwaState.pinnedTileKey = null;

  const camTrack = kaiwaState.camOn
    ? (kaiwaState.localStream?.getVideoTracks()?.find((t) => t.readyState === "live") || null)
    : null;
  await replaceOutgoingTrackOnPeers("video", camTrack);
  updateMediaDockButtons(true);
  syncVideoGridDom();
}

function toggleKaiwaHandRaise() {
  if (!kaiwaState.activeRoom) return;
  kaiwaState.handRaised = !kaiwaState.handRaised;
  updateMediaDockButtons(true);
  window.kotobaRealtime?.send({
    type: "kaiwa-hand-raise",
    roomId: kaiwaState.activeRoom.id,
    raised: kaiwaState.handRaised
  });
  syncVideoGridDom();
}

function toggleKaiwaLiveSubtitle() {
  if (kaiwaState.subtitleOn) {
    stopLiveSubtitleInternal();
    updateMediaDockButtons(false);
    return;
  }
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRec) {
    toast("Trình duyệt chưa hỗ trợ phụ đề giọng nói trực tiếp (hãy dùng Chrome/Edge).", "info", 4000);
    return;
  }
  try {
    const rec = new SpeechRec();
    rec.lang = "ja-JP";
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (event) => {
      const res = event.results[event.results.length - 1];
      if (!res || !res[0]) return;
      const transcript = (res[0].transcript || "").trim();
      if (!transcript) return;
      const isFinal = Boolean(res.isFinal);
      if (kaiwaState.activeRoom && kaiwaState.activeRoom.roomType !== "CELEBRITY" && window.kotobaRealtime?.isConnected()) {
        window.kotobaRealtime.send({
          type: "kaiwa-subtitle",
          roomId: kaiwaState.activeRoom.id,
          text: transcript,
          isFinal
        });
      } else {
        showLiveSubtitleBanner(state.name || "Bạn", transcript, isFinal);
      }
    };
    rec.onerror = () => {
      // ignore no-speech errors
    };
    rec.onend = () => {
      if (kaiwaState.subtitleOn && kaiwaState.activeRoom) {
        try { rec.start(); } catch { /* ignore */ }
      }
    };
    rec.start();
    kaiwaState.speechRec = rec;
    kaiwaState.subtitleOn = true;
    updateMediaDockButtons(false);
    toast("🇯🇵 Đã bật phụ đề tiếng Nhật trực tiếp (CC)!", "success", 2800);
  } catch {
    toast("Không thể khởi động nhận diện giọng nói tiếng Nhật.", "error");
  }
}

function stopLiveSubtitleInternal() {
  kaiwaState.subtitleOn = false;
  if (kaiwaState.speechRec) {
    try {
      kaiwaState.speechRec.onend = null;
      kaiwaState.speechRec.stop();
    } catch {
      // ignore
    }
    kaiwaState.speechRec = null;
  }
}

function showLiveSubtitleBanner(senderName, text, isFinal) {
  const bar = $("#kaiwa-subtitle-bar");
  if (!bar) return;
  bar.hidden = false;
  bar.classList.toggle("is-final", isFinal);
  bar.innerHTML = `<span class="kaiwa-cc-tag">CC 🇯🇵 ${escapeHtml(senderName || "")}</span><span lang="ja">${escapeHtml(text)}</span>`;
  clearTimeout(kaiwaState.subtitleHideTimer);
  kaiwaState.subtitleHideTimer = setTimeout(() => {
    bar.hidden = true;
  }, 5500);
}

/* ===== Settings Modal: Devices, Quality Presets & WebRTC Diagnostics ===== */

async function openKaiwaSettingsModal() {
  const modal = $("#kaiwa-settings-modal");
  if (!modal) return;
  modal.hidden = false;
  if ($("#kaiwa-quality-select")) $("#kaiwa-quality-select").value = kaiwaState.qualityMode;

  await populateDeviceSelectors();
  renderDiagnosticsTable();
}

async function populateDeviceSelectors() {
  if (!navigator.mediaDevices?.enumerateDevices) return;
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const cams = devices.filter((d) => d.kind === "videoinput");
    const mics = devices.filter((d) => d.kind === "audioinput");
    const spks = devices.filter((d) => d.kind === "audiooutput");

    const camSel = $("#kaiwa-cam-select");
    const micSel = $("#kaiwa-mic-select");
    const spkSel = $("#kaiwa-speaker-select");

    if (camSel) {
      camSel.innerHTML = cams.length
        ? cams.map((d, i) => `<option value="${escapeHtml(d.deviceId)}">${escapeHtml(d.label || `Camera ${i + 1}`)}</option>`).join("")
        : `<option value="">Không tìm thấy camera</option>`;
      if (kaiwaState.selectedCamId) camSel.value = kaiwaState.selectedCamId;
    }
    if (micSel) {
      micSel.innerHTML = mics.length
        ? mics.map((d, i) => `<option value="${escapeHtml(d.deviceId)}">${escapeHtml(d.label || `Micro ${i + 1}`)}</option>`).join("")
        : `<option value="">Không tìm thấy micro</option>`;
      if (kaiwaState.selectedMicId) micSel.value = kaiwaState.selectedMicId;
    }
    if (spkSel) {
      spkSel.innerHTML = spks.length
        ? spks.map((d, i) => `<option value="${escapeHtml(d.deviceId)}">${escapeHtml(d.label || `Loa ${i + 1}`)}</option>`).join("")
        : `<option value="">Loa mặc định của hệ thống</option>`;
      if (kaiwaState.selectedSpeakerId) spkSel.value = kaiwaState.selectedSpeakerId;
    }
  } catch {
    // ignore enumerate failure
  }
}

async function switchCameraDevice(deviceId) {
  kaiwaState.selectedCamId = deviceId;
  if (!kaiwaState.activeRoom || !kaiwaState.camOn) return;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: buildVideoConstraints(deviceId), audio: false });
    const newTrack = stream.getVideoTracks()[0];
    if (!kaiwaState.localStream) kaiwaState.localStream = new MediaStream();
    kaiwaState.localStream.getVideoTracks().forEach((t) => {
      kaiwaState.localStream.removeTrack(t);
      t.stop();
    });
    kaiwaState.localStream.addTrack(newTrack);
    if (!kaiwaState.screenSharing) {
      await replaceOutgoingTrackOnPeers("video", newTrack);
    }
    syncVideoGridDom();
    toast("📹 Đã đổi Camera.", "success", 2000);
  } catch (err) {
    toast(describeMediaError(err, "Camera"), "error");
  }
}

async function switchMicDevice(deviceId) {
  kaiwaState.selectedMicId = deviceId;
  if (!kaiwaState.activeRoom) return;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: buildAudioConstraints(deviceId), video: false });
    const newTrack = stream.getAudioTracks()[0];
    newTrack.enabled = kaiwaState.micOn;
    if (!kaiwaState.localStream) kaiwaState.localStream = new MediaStream();
    kaiwaState.localStream.getAudioTracks().forEach((t) => {
      kaiwaState.localStream.removeTrack(t);
      t.stop();
    });
    kaiwaState.localStream.addTrack(newTrack);
    attachLocalVad();
    await replaceOutgoingTrackOnPeers("audio", newTrack);
    toast("🎙 Đã đổi Micro.", "success", 2000);
  } catch (err) {
    toast(describeMediaError(err, "Micro"), "error");
  }
}

async function switchSpeakerDevice(deviceId) {
  kaiwaState.selectedSpeakerId = deviceId;
  const audios = document.querySelectorAll("#kaiwa-video-grid audio");
  for (const el of audios) {
    if (typeof el.setSinkId === "function") {
      try {
        await el.setSinkId(deviceId);
      } catch {
        // browser unsupported
      }
    }
  }
  toast("🔊 Đã cập nhật thiết bị loa.", "success", 2000);
}

async function applyQualityMode(mode) {
  kaiwaState.qualityMode = mode || "auto";
  kaiwaState.autoDegraded = false;
  if (mode === "audio") {
    if (kaiwaState.camOn) {
      kaiwaState.camOn = false;
      kaiwaState.localStream?.getVideoTracks().forEach((t) => { t.enabled = false; });
      if (!kaiwaState.screenSharing) await replaceOutgoingTrackOnPeers("video", null);
      updateMediaDockButtons(true);
      syncVideoGridDom();
    }
    toast("🎧 Đã bật chế độ Chỉ âm thanh — tối ưu băng thông tối đa.", "info", 2800);
  } else {
    const profile = getActiveAdaptiveProfile();
    const camTrack = kaiwaState.localStream?.getVideoTracks()?.[0];
    if (camTrack && typeof camTrack.applyConstraints === "function") {
      camTrack.applyConstraints({
        width: { ideal: profile.width },
        height: { ideal: profile.height },
        frameRate: { ideal: profile.fps }
      }).catch(() => {});
    }
    rebalanceAllPeerEncodings();
    toast(`⚡ Chất lượng video: ${mode === "hd" ? "HD 720p" : mode === "saver" ? "Tiết kiệm 360p" : "Tự động thích ứng"}`, "success", 2400);
  }
  renderDiagnosticsTable();
}

function renderDiagnosticsTable() {
  const el = $("#kaiwa-diag-list");
  if (!el) return;
  const cfg = kaiwaState.rtcConfig || FALLBACK_RTC_CONFIG;
  const profile = getActiveAdaptiveProfile();
  const topology = cfg.sfuConfigured && (kaiwaState.activeRoom?.peers?.length || 1) > cfg.maxP2pPeers
    ? `SFU (${cfg.sfuUrl})`
    : `P2P Mesh + Perfect Negotiation (≤${cfg.maxP2pPeers} người, tự động thích ứng ${profile.maxVideoKbps} kbps)`;

  const rows = [
    `<div class="kaiwa-diag-meta">
      <span><b>Kiến trúc:</b> ${escapeHtml(topology)}</span>
      <span><b>TURN Relay:</b> ${cfg.turnConfigured ? "🟢 Đã cấu hình (vượt mọi NAT/Firewall)" : "🟡 Đang dùng STUN (LAN/Wi-Fi tiêu chuẩn)"}</span>
    </div>`
  ];

  if (!kaiwaState.peers.size) {
    rows.push(`<p class="lead" style="margin:6px 0 0;font-size:12px">Chưa có peer nào kết nối trong phòng.</p>`);
  } else {
    kaiwaState.peers.forEach((p) => {
      rows.push(`
        <div class="kaiwa-diag-row">
          <div>
            <strong>${escapeHtml(p.name)}</strong>
            <small>Trạng thái: <b>${escapeHtml(p.connectionState)}</b> · ICE: ${escapeHtml(p.pc.iceConnectionState)} · ${escapeHtml(p.stats.relayType || "—")}</small>
          </div>
          <div class="kaiwa-diag-nums">
            <span>RTT: <b>${p.stats.rttMs != null ? `${p.stats.rttMs}ms` : "—"}</b></span>
            <span>Loss: <b>${p.stats.lossPct}%</b></span>
            <span>Bitrate: <b>${p.stats.kbps} kbps</b></span>
          </div>
        </div>`);
    });
  }
  el.innerHTML = rows.join("");
}

function toggleCallFullscreen() {
  const stage = $("#kaiwa-call-stage");
  if (!stage) return;
  if (!document.fullscreenElement) {
    stage.requestFullscreen?.().catch(() => {});
  } else {
    document.exitFullscreen?.().catch(() => {});
  }
}

/* ===== Members, Chat, Reactions, Topics, Quick Vocab ===== */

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
  const submitBtn = form.querySelector("button[type='submit']");
  await withButtonLoading(submitBtn, "Đang lưu…", async () => {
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
      if (typeof loadVocabulary === "function") loadVocabulary(true);
    } catch (error) {
      toast(error.message, "error");
    }
  });
}

async function switchToNextRandomPartner() {
  const currentRoomId = kaiwaState.activeRoom?.id || null;
  const btn = $("#kaiwa-next-partner-btn");
  await withButtonLoading(btn, "Đang tìm…", async () => {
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
  });
}

async function leaveKaiwaCall() {
  const rid = kaiwaState.activeRoom?.id;
  await withButtonLoading($("#kaiwa-leave-call-btn"), "Đang rời…", async () => {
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
    loadKaiwaHub({ background: true });
  });
}

function cleanupActiveCallLocalOnly() {
  clearInterval(kaiwaState.callTimerId);
  stopStatsAndVadLoops();
  stopLiveSubtitleInternal();
  cleanupPeersOnly();
  stopLocalMedia();
  kaiwaState.activeRoom = null;
  kaiwaState.mediaReady = false;
  kaiwaState.queuedSignals = [];
  kaiwaState.pinnedTileKey = null;
  kaiwaState.handRaised = false;
  kaiwaState.autoplayBlocked = false;
  if (document.fullscreenElement) {
    document.exitFullscreen?.().catch(() => {});
  }
  if ($("#kaiwa-ice-warning")) $("#kaiwa-ice-warning").hidden = true;
  if ($("#kaiwa-settings-modal")) $("#kaiwa-settings-modal").hidden = true;
  if ($("#kaiwa-call-stage")) $("#kaiwa-call-stage").hidden = true;
  if ($("#kaiwa-hub")) $("#kaiwa-hub").hidden = false;
  if ($("#kaiwa-video-grid")) $("#kaiwa-video-grid").innerHTML = "";
}
