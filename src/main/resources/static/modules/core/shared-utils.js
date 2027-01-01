/* =====================================================================
   KOTOBA SHARED FRONTEND UTILITIES
   - Reusable helpers shared across >2 feature modules:
     * Points badge DOM sync (topbar / home / rewards / games)
     * Safe JSON localStorage accessors & current user identity key
     * Mastery status helper & safe Japanese TTS wrapper
     * Scroll-preserving DOM mutation wrapper (stops Flashcard upward jumps)
     * Shared 60fps pointer swipe + tap-to-flip flashcard gesture engine
   ===================================================================== */
(function () {
  "use strict";

  function kotobaCurrentUserIdentity() {
    const email = typeof state !== "undefined" ? state.email : "";
    const name = typeof state !== "undefined" ? state.name : "";
    return String(email || name || "guest").trim().toLowerCase() || "guest";
  }

  function kotobaReadJsonStorage(key, fallback = null) {
    if (!key) return fallback;
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return parsed !== null && parsed !== undefined ? parsed : fallback;
    } catch {
      return fallback;
    }
  }

  function kotobaWriteJsonStorage(key, value) {
    if (!key) return false;
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  }

  function kotobaSyncPointsBalance(pointsBalance) {
    const n = Number(pointsBalance);
    if (!Number.isFinite(n)) return;
    const text = String(n);
    const topEl = document.getElementById("topbar-points-value");
    const homeEl = document.getElementById("home-points-balance");
    const tabEl = document.getElementById("rewards-tab-points");
    const gameEl = document.getElementById("game-reward-points");
    if (topEl) topEl.textContent = text;
    if (homeEl) homeEl.textContent = text;
    if (tabEl) tabEl.textContent = text;
    if (gameEl) gameEl.textContent = `🪙 ${n}`;
  }

  function kotobaIsMastered(entry) {
    return String(entry?.masteryStatus || "UNLEARNED").toUpperCase() === "MASTERED";
  }

  function kotobaFoldVietnamese(raw, { lower = true } = {}) {
    const folded = String(raw || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d")
      .replace(/Đ/g, "D")
      .trim();
    return lower ? folded.toLowerCase() : folded;
  }

  function kotobaKataToHira(raw, { stripDots = false } = {}) {
    let out = String(raw || "")
      .replace(/[\u30a1-\u30f6]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60));
    if (stripDots) out = out.replace(/[.\-]/g, "");
    return out.trim();
  }

  function kotobaSpeakSafe(text) {
    const clean = String(text || "").trim();
    if (!clean) return;
    if (typeof window.speakJapaneseText === "function") {
      window.speakJapaneseText(clean);
    }
  }

  /**
   * Executes a synchronous DOM mutation while preserving the user's current
   * scroll viewport without triggering browser focus jumps or scroll anchoring.
   * When an element above `anchorEl` collapses/expands (e.g., resume banner),
   * adjusts scrollY by the delta so `anchorEl` stays pinned on screen.
   */
  function kotobaPreserveScrollAround(anchorEl, mutateFn, options = {}) {
    if (typeof mutateFn !== "function") return;
    const { containerEl = null, fallbackFocusEl = null } = options;
    const locked = typeof window.kotobaScrollLock?.isLocked === "function" && window.kotobaScrollLock.isLocked();
    if (locked || (containerEl && containerEl.hidden)) {
      return mutateFn();
    }

    const beforeY = window.scrollY || window.pageYOffset || 0;
    const activeBefore = document.activeElement;
    const focusInside = Boolean(containerEl && activeBefore && containerEl.contains(activeBefore));
    const anchorVisibleBefore = Boolean(anchorEl && !anchorEl.hidden && anchorEl.offsetParent !== null);
    const anchorTopBefore = anchorVisibleBefore ? anchorEl.getBoundingClientRect().top : null;

    const result = mutateFn();

    // Prevent browser focus fallback scroll when a focused button inside the panel gets hidden or disabled
    if (focusInside && activeBefore && (activeBefore.disabled || activeBefore.hidden || activeBefore.offsetParent === null)) {
      const targetFocus = fallbackFocusEl || containerEl;
      if (targetFocus && typeof targetFocus.focus === "function") {
        try {
          targetFocus.focus({ preventScroll: true });
        } catch { /* ignore */ }
      }
    }

    const anchorVisibleAfter = Boolean(anchorEl && !anchorEl.hidden && anchorEl.offsetParent !== null);
    let targetY = beforeY;
    if (anchorTopBefore !== null && anchorVisibleAfter) {
      const deltaTop = anchorEl.getBoundingClientRect().top - anchorTopBefore;
      if (Math.abs(deltaTop) > 1 && Math.abs(deltaTop) < 320) {
        targetY = Math.max(0, beforeY + deltaTop);
      }
    }

    const applyStableScroll = (y) => {
      const currentY = window.scrollY || window.pageYOffset || 0;
      if (Math.abs(currentY - y) > 1) {
        if (typeof window.scrollInstantTo === "function") {
          window.scrollInstantTo(y);
        } else {
          window.scrollTo(0, Math.max(0, y));
        }
      }
    };

    applyStableScroll(targetY);
    requestAnimationFrame(() => applyStableScroll(targetY));
    return result;
  }

  /**
   * Shared swipe-right/swipe-left/tap-to-flip flashcard pointer gesture handler
   * used by both Vocabulary Flashcards and Kanji Flashcards.
   */
  function kotobaBindSwipeCard(cfg) {
    const {
      card,
      swipeState,
      getStampEl,
      getNextCardEl,
      getGuideLeftEl,
      getGuideRightEl,
      getGuideDownEl,
      canStart,
      onTapFlip,
      onCommitSwipe
    } = cfg || {};
    if (!card || !swipeState || swipeState.boundEl === card) return;
    swipeState.boundEl = card;

    const clearFeedback = () => {
      const st = getStampEl?.();
      if (st) {
        st.style.opacity = "0";
        st.textContent = "";
        st.classList.remove("is-mastered", "is-unlearned", "is-partial");
      }
      const nx = getNextCardEl?.();
      if (nx) {
        nx.style.transform = "";
        nx.style.opacity = "";
      }
      getGuideLeftEl?.()?.classList.remove("is-lit");
      getGuideRightEl?.()?.classList.remove("is-lit");
      getGuideDownEl?.()?.classList.remove("is-lit");
    };

    const detectIntent = (dx, dy) => {
      const absX = Math.abs(dx);
      const absY = Math.abs(dy);
      if (absX < 20 || absX <= absY * 0.7) return null;
      return dx > 0 ? "MASTERED" : "UNLEARNED";
    };

    const paintDragFrame = () => {
      swipeState.rafId = null;
      if (!swipeState.dragging) return;
      const dx = swipeState.dx;
      const dy = swipeState.dy * 0.25;
      const rot = Math.max(-16, Math.min(16, dx * 0.05));
      card.style.transform = `translate3d(${dx}px, ${dy}px, 0) rotate(${rot.toFixed(2)}deg)`;

      const progress = Math.max(0, Math.min(1, Math.abs(dx) / 95));
      const intent = detectIntent(dx, swipeState.dy);

      const st = getStampEl?.();
      if (st) {
        st.classList.remove("is-mastered", "is-unlearned", "is-partial");
        if (intent === "MASTERED") {
          st.classList.add("is-mastered");
          st.textContent = "✓ THUỘC";
          st.style.opacity = String(progress);
        } else if (intent === "UNLEARNED") {
          st.classList.add("is-unlearned");
          st.textContent = "✕ CHƯA THUỘC";
          st.style.opacity = String(progress);
        } else {
          st.style.opacity = "0";
        }
      }

      const nx = getNextCardEl?.();
      if (nx && !nx.hidden) {
        const s = 0.94 + progress * 0.06;
        const y = 10 - progress * 10;
        const op = 0.65 + progress * 0.35;
        nx.style.transform = `translate3d(0, ${y.toFixed(1)}px, 0) scale(${s.toFixed(3)})`;
        nx.style.opacity = op.toFixed(2);
      }

      getGuideLeftEl?.()?.classList.toggle("is-lit", intent === "UNLEARNED" && progress > 0.35);
      getGuideRightEl?.()?.classList.toggle("is-lit", intent === "MASTERED" && progress > 0.35);
      getGuideDownEl?.()?.classList.remove("is-lit");
    };

    card.addEventListener("pointerdown", (e) => {
      if (swipeState.animating || swipeState.roundCompleted) return;
      if (e.target.closest("button, a, [data-fc-speak], [data-fc-star], [data-fc-edit-hanviet], [data-fc-edit-card]")) return;
      if (e.pointerType === "mouse" && e.button !== 0) return;
      if (canStart && !canStart()) return;

      swipeState.dragging = true;
      swipeState.pointerId = e.pointerId;
      swipeState.pointerType = e.pointerType || "mouse";
      swipeState.gestureLock = swipeState.pointerType === "mouse" ? "horizontal" : null;
      swipeState.captured = false;
      swipeState.startX = e.clientX;
      swipeState.startY = e.clientY;
      swipeState.startTs = performance.now();
      swipeState.dx = 0;
      swipeState.dy = 0;

      if (swipeState.pointerType === "mouse") {
        card.classList.add("is-dragging");
        try {
          card.setPointerCapture(e.pointerId);
          swipeState.captured = true;
        } catch { /* ignore */ }
      }
    });

    card.addEventListener("pointermove", (e) => {
      if (!swipeState.dragging || e.pointerId !== swipeState.pointerId) return;
      swipeState.dx = e.clientX - swipeState.startX;
      swipeState.dy = e.clientY - swipeState.startY;

      if (swipeState.gestureLock === null) {
        const absX = Math.abs(swipeState.dx);
        const absY = Math.abs(swipeState.dy);
        if (absY > 10 && absY > absX * 1.15) {
          swipeState.gestureLock = "vertical";
          swipeState.dragging = false;
          card.classList.remove("is-dragging");
          card.style.transform = "";
          clearFeedback();
          return;
        }
        if (absX > 10 && absX > absY * 1.15) {
          swipeState.gestureLock = "horizontal";
          card.classList.add("is-dragging");
          try {
            card.setPointerCapture(e.pointerId);
            swipeState.captured = true;
          } catch { /* ignore */ }
        } else {
          return;
        }
      }

      if (!swipeState.rafId) {
        swipeState.rafId = requestAnimationFrame(paintDragFrame);
      }
    });

    const cancelDrag = (e) => {
      if (!swipeState.dragging || e.pointerId !== swipeState.pointerId) return;
      swipeState.dragging = false;
      swipeState.gestureLock = null;
      if (swipeState.rafId) {
        cancelAnimationFrame(swipeState.rafId);
        swipeState.rafId = null;
      }
      card.classList.remove("is-dragging");
      if (swipeState.captured) {
        try { card.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
        swipeState.captured = false;
      }
      card.style.transform = "";
      clearFeedback();
    };

    const endDrag = (e) => {
      if (!swipeState.dragging || e.pointerId !== swipeState.pointerId) return;
      const locked = swipeState.gestureLock;
      swipeState.dragging = false;
      swipeState.gestureLock = null;
      if (swipeState.rafId) {
        cancelAnimationFrame(swipeState.rafId);
        swipeState.rafId = null;
      }
      card.classList.remove("is-dragging");
      if (swipeState.captured) {
        try { card.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
        swipeState.captured = false;
      }

      const dx = swipeState.dx;
      const dy = swipeState.dy;
      const elapsed = Math.max(1, performance.now() - swipeState.startTs);
      const totalMove = Math.hypot(dx, dy);

      if (totalMove < 8 && elapsed < 350) {
        card.style.transform = "";
        clearFeedback();
        onTapFlip?.();
        return;
      }

      if (locked !== "horizontal") {
        card.style.transform = "";
        clearFeedback();
        return;
      }

      const intent = detectIntent(dx, dy);
      const velocity = totalMove / elapsed;
      const commitDist = Math.abs(dx);
      if (intent && (commitDist >= 85 || (commitDist >= 42 && velocity >= 0.55))) {
        onCommitSwipe?.(intent);
      } else {
        card.style.transform = "";
        clearFeedback();
      }
    };

    card.addEventListener("pointerup", endDrag);
    card.addEventListener("pointercancel", cancelDrag);
  }

  /**
   * Mounts a full-screen overlay/modal inside `document.fullscreenElement` when active
   * (so overlays paint above native :fullscreen Top Layer elements like Flashcard fullscreen),
   * or restores it to `document.body`.
   */
  function kotobaMountInOverlayHost(overlayEl, { restoreToBody = false } = {}) {
    if (!overlayEl) return null;
    const fsHost = restoreToBody ? null : (document.fullscreenElement || document.webkitFullscreenElement || null);
    const targetHost = (fsHost && fsHost !== overlayEl) ? fsHost : document.body;
    if (targetHost && overlayEl.parentElement !== targetHost) {
      targetHost.appendChild(overlayEl);
    }
    return overlayEl;
  }

  window.kotobaCurrentUserIdentity = kotobaCurrentUserIdentity;
  window.kotobaReadJsonStorage = kotobaReadJsonStorage;
  window.kotobaWriteJsonStorage = kotobaWriteJsonStorage;
  window.kotobaSyncPointsBalance = kotobaSyncPointsBalance;
  window.kotobaIsMastered = kotobaIsMastered;
  window.kotobaFoldVietnamese = kotobaFoldVietnamese;
  window.kotobaKataToHira = kotobaKataToHira;
  window.kotobaSpeakSafe = kotobaSpeakSafe;
  window.kotobaPreserveScrollAround = kotobaPreserveScrollAround;
  window.kotobaBindSwipeCard = kotobaBindSwipeCard;
  window.kotobaMountInOverlayHost = kotobaMountInOverlayHost;
})();
