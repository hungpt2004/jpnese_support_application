(() => {
  const listeners = new Map();
  let socket = null;
  let reconnectTimer = null;
  let pingTimer = null;
  let manualClose = false;
  let reconnectAttempt = 0;

  function emit(type, payload) {
    const handlers = listeners.get(type);
    if (!handlers) return;
    handlers.forEach((fn) => {
      try {
        fn(payload);
      } catch (err) {
        console.error("Realtime listener error:", err);
      }
    });
  }

  function updateStatusIndicators(connected) {
    const note = document.querySelector("#room-live-note");
    if (note) {
      note.innerHTML = connected
        ? `<i></i> 🟢 Đồng bộ Realtime WebSocket trực tiếp · tự xóa phòng khi trống`
        : `<i></i> Đồng bộ trực tiếp mỗi 8 giây · tự xóa phòng khi trống`;
    }
    const kaiwaWs = document.querySelector("#kaiwa-ws-pill");
    if (kaiwaWs) {
      kaiwaWs.classList.toggle("is-online", connected);
      kaiwaWs.textContent = connected ? "🟢 Realtime WebSocket đã kết nối" : "🟡 Đang kết nối Realtime…";
    }
  }

  function connect() {
    if (typeof state !== "undefined" && !state.authenticated) return;
    if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) return;
    manualClose = false;
    clearTimeout(reconnectTimer);

    const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
    const url = `${proto}//${window.location.host}/ws/realtime`;
    try {
      socket = new WebSocket(url);
    } catch {
      scheduleReconnect();
      return;
    }

    socket.addEventListener("open", () => {
      reconnectAttempt = 0;
      updateStatusIndicators(true);
      clearInterval(pingTimer);
      pingTimer = setInterval(() => send({ type: "ping" }), 25000);
      emit("ws-open", {});
    });

    socket.addEventListener("message", (event) => {
      let data;
      try {
        data = JSON.parse(event.data);
      } catch {
        return;
      }
      if (!data || !data.type) return;
      emit(data.type, data);
    });

    socket.addEventListener("close", () => {
      clearInterval(pingTimer);
      pingTimer = null;
      socket = null;
      updateStatusIndicators(false);
      emit("ws-close", {});
      if (!manualClose && (typeof state === "undefined" || state.authenticated)) {
        scheduleReconnect();
      }
    });

    socket.addEventListener("error", () => {
      updateStatusIndicators(false);
    });
  }

  function scheduleReconnect() {
    clearTimeout(reconnectTimer);
    reconnectAttempt = Math.min(reconnectAttempt + 1, 5);
    const delay = Math.min(6000, 1200 * reconnectAttempt);
    reconnectTimer = setTimeout(() => connect(), delay);
  }

  function disconnect() {
    manualClose = true;
    clearTimeout(reconnectTimer);
    clearInterval(pingTimer);
    pingTimer = null;
    if (socket) {
      try {
        socket.close();
      } catch {
        // ignore close error
      }
      socket = null;
    }
    updateStatusIndicators(false);
  }

  function send(payload) {
    if (!socket || socket.readyState !== WebSocket.OPEN) return false;
    try {
      socket.send(JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  }

  function on(type, handler) {
    if (!listeners.has(type)) listeners.set(type, new Set());
    listeners.get(type).add(handler);
    return () => listeners.get(type)?.delete(handler);
  }

  function isConnected() {
    return Boolean(socket && socket.readyState === WebSocket.OPEN);
  }

  window.kotobaRealtime = {
    connect,
    disconnect,
    send,
    on,
    isConnected
  };
})();
