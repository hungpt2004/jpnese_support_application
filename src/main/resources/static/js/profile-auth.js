/* =====================================================================
   GOOGLE (GMAIL) SIGN-IN & CLOUDINARY PROFILE AVATAR UPLOAD
   ===================================================================== */
(function () {
  "use strict";

  const MAX_AVATAR_BYTES = 5 * 1024 * 1024;
  let gisInitializedForClientId = "";
  let gisRetryTimer = null;
  let gisRetryCount = 0;

  function initGoogleSignInUi() {
    const renderHost = $("#google-signin-button");
    const fallbackBtn = $("#google-signin-fallback");
    if (!renderHost || !fallbackBtn) return;

    const clientId = (state.googleClientId || "").trim();
    if (!clientId) {
      renderHost.hidden = true;
      fallbackBtn.hidden = false;
      return;
    }

    if (!window.google?.accounts?.id) {
      if (gisRetryCount < 18) {
        gisRetryCount++;
        clearTimeout(gisRetryTimer);
        gisRetryTimer = setTimeout(initGoogleSignInUi, 350);
      }
      return;
    }

    try {
      if (gisInitializedForClientId !== clientId) {
        window.google.accounts.id.initialize({
          client_id: clientId,
          callback: handleGoogleCredentialResponse,
          auto_select: false,
          cancel_on_tap_outside: true
        });
        gisInitializedForClientId = clientId;
      }

      renderHost.innerHTML = "";
      renderHost.hidden = false;
      const modalWidth = Math.max(240, Math.min(350, Math.floor((renderHost.parentElement?.clientWidth || 340))));
      window.google.accounts.id.renderButton(renderHost, {
        type: "standard",
        theme: "outline",
        size: "large",
        text: "continue_with",
        shape: "rectangular",
        logo_alignment: "left",
        width: modalWidth
      });

      const hasRenderedFrame = renderHost.querySelector("iframe, div[role='button']");
      fallbackBtn.hidden = Boolean(hasRenderedFrame);
    } catch {
      renderHost.hidden = true;
      fallbackBtn.hidden = false;
    }
  }

  async function handleGoogleCredentialResponse(response) {
    const credential = response?.credential;
    if (!credential) {
      toast("Không nhận được token xác thực từ Google.", "error");
      return;
    }
    const authBox = $("#google-auth-box");
    setBoxLoading(authBox, true);
    try {
      const session = await api("/api/auth/google", {
        method: "POST",
        body: JSON.stringify({ idToken: credential })
      });
      if (typeof applySuccessfulAuthSession === "function") {
        applySuccessfulAuthSession(session, `Xin chào ${session.name || ""}! Đã đăng nhập bằng Gmail.`);
      } else {
        setAuthenticated(session);
        hideAuth();
      }
    } catch (error) {
      toast(error.message || "Đăng nhập Google thất bại.", "error", 4800);
    } finally {
      setBoxLoading(authBox, false);
    }
  }

  function handleFallbackGoogleClick() {
    const clientId = (state.googleClientId || "").trim();
    if (!clientId) {
      toast("Chưa cấu hình GOOGLE_CLIENT_ID trên máy chủ để bật cửa sổ đăng nhập Gmail.", "info", 5200);
      return;
    }
    if (!window.google?.accounts?.id) {
      toast("Thư viện Google Sign-In chưa sẵn sàng, hãy thử tải lại trang.", "error");
      return;
    }
    initGoogleSignInUi();
    window.google.accounts.id.prompt();
  }

  function openProfileModal() {
    if (!state.authenticated) {
      showAuth();
      return;
    }
    const modal = $("#profile-modal");
    if (!modal) return;

    const nameInput = $("#profile-display-name");
    if (nameInput) nameInput.value = state.name || "";

    const emailMeta = $("#profile-email-meta");
    if (emailMeta) {
      if (state.email) {
        const providerBadge = state.authProvider === "GOOGLE" ? "Gmail" : "Email";
        emailMeta.innerHTML = `<span class="profile-provider-badge">${providerBadge}</span> <span>${escapeHtml(state.email)}</span>`;
        emailMeta.hidden = false;
      } else {
        emailMeta.hidden = true;
      }
    }

    syncProfileAvatarPreview(state.name, state.avatarUrl);
    hideAvatarUploadProgress();
    modal.hidden = false;
    window.kotobaScrollLock?.lock("profile-modal");
    nameInput?.focus();
  }

  function hideProfileModal() {
    const modal = $("#profile-modal");
    if (modal) modal.hidden = true;
    window.kotobaScrollLock?.unlock("profile-modal");
  }

  function syncProfileAvatarPreview(displayName, avatarUrl) {
    const preview = $("#profile-modal-avatar-preview");
    if (preview && typeof renderUserAvatar === "function") {
      renderUserAvatar(preview, displayName || state.name, avatarUrl || "");
    }
    const clearBtn = $("#profile-avatar-clear-btn");
    if (clearBtn) {
      clearBtn.hidden = !(typeof avatarUrl === "string" && avatarUrl.startsWith("https://"));
    }
  }

  function showAvatarUploadProgress(pct) {
    const box = $("#profile-upload-progress");
    const bar = $("#profile-upload-progress-bar");
    const label = $("#profile-upload-progress-label");
    if (!box) return;
    box.hidden = false;
    const clamped = Math.max(0, Math.min(100, Number(pct) || 0));
    if (bar) bar.style.width = `${clamped}%`;
    if (label) label.textContent = clamped >= 100 ? "Đang lưu ảnh đại diện…" : `Đang tải ${clamped}%`;
  }

  function hideAvatarUploadProgress() {
    const box = $("#profile-upload-progress");
    if (box) box.hidden = true;
  }

  function uploadAvatarFileToCloudinary(signed, formData) {
    return new Promise((resolve, reject) => {
      const request = new XMLHttpRequest();
      request.open("POST", `https://api.cloudinary.com/v1_1/${encodeURIComponent(signed.cloudName)}/${signed.resourceType}/upload`);
      request.upload.addEventListener("progress", (event) => {
        if (event.lengthComputable) {
          showAvatarUploadProgress(Math.round((event.loaded / event.total) * 100));
        }
      });
      request.addEventListener("load", () => {
        let parsed = {};
        try {
          parsed = JSON.parse(request.responseText);
        } catch {
          reject(new Error("Không đọc được phản hồi từ Cloudinary."));
          return;
        }
        if (request.status < 200 || request.status >= 300) {
          reject(new Error(parsed.error?.message || "Không thể tải ảnh lên Cloudinary."));
          return;
        }
        resolve(parsed);
      });
      request.addEventListener("error", () => reject(new Error("Mất kết nối khi tải ảnh lên Cloudinary.")));
      request.addEventListener("abort", () => reject(new Error("Đã hủy tải ảnh đại diện.")));
      request.send(formData);
    });
  }

  async function handleAvatarFileSelected(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    if (!file.type || !file.type.startsWith("image/")) {
      toast("Vui lòng chọn tệp hình ảnh (PNG, JPG, WebP).", "error");
      return;
    }
    if (file.size > MAX_AVATAR_BYTES) {
      toast("Ảnh đại diện không được vượt quá 5 MB.", "error");
      return;
    }

    const chooseBtn = $("#profile-avatar-choose-btn");
    await withButtonLoading(chooseBtn, "Đang tải ảnh…", async () => {
      try {
        showAvatarUploadProgress(0);
        const signed = await api("/api/profile/avatar/signature");
        const form = new FormData();
        form.append("file", file);
        form.append("api_key", signed.apiKey);
        form.append("timestamp", signed.timestamp);
        form.append("folder", signed.folder);
        form.append("signature", signed.signature);

        const uploaded = await uploadAvatarFileToCloudinary(signed, form);
        const secureUrl = uploaded.secure_url || "";
        if (!secureUrl.startsWith("https://res.cloudinary.com/")) {
          throw new Error("Cloudinary không trả về liên kết HTTPS hợp lệ.");
        }
        showAvatarUploadProgress(100);

        const updated = await api("/api/profile", {
          method: "POST",
          body: JSON.stringify({ avatarUrl: secureUrl })
        });
        applyUpdatedProfile(updated);
        toast("Đã cập nhật ảnh đại diện trên Cloudinary!", "success");
      } catch (error) {
        toast(error.message || "Không thể tải ảnh đại diện.", "error", 5200);
      } finally {
        hideAvatarUploadProgress();
      }
    });
  }

  async function handleClearAvatar() {
    const clearBtn = $("#profile-avatar-clear-btn");
    await withButtonLoading(clearBtn, "Đang xóa…", async () => {
      try {
        const updated = await api("/api/profile", {
          method: "POST",
          body: JSON.stringify({ clearAvatar: true })
        });
        applyUpdatedProfile(updated);
        toast("Đã xóa ảnh đại diện.", "success");
      } catch (error) {
        toast(error.message, "error");
      }
    });
  }

  async function handleProfileFormSubmit(event) {
    event.preventDefault();
    const saveBtn = $("#profile-save-btn");
    const nameInput = $("#profile-display-name");
    const displayName = (nameInput?.value || "").trim();
    if (!displayName) {
      toast("Vui lòng nhập tên hiển thị.", "error");
      return;
    }

    await withButtonLoading(saveBtn, "Đang lưu…", async () => {
      try {
        const updated = await api("/api/profile", {
          method: "POST",
          body: JSON.stringify({ displayName })
        });
        applyUpdatedProfile(updated);
        hideProfileModal();
        toast("Đã lưu thông tin hồ sơ.", "success");
      } catch (error) {
        toast(error.message, "error");
      }
    });
  }

  function applyUpdatedProfile(updated) {
    if (!updated) return;
    if (updated.name !== undefined) state.name = updated.name;
    if (updated.email !== undefined) state.email = updated.email || "";
    if (updated.avatarUrl !== undefined) state.avatarUrl = updated.avatarUrl || "";
    if (updated.authProvider) state.authProvider = updated.authProvider;

    if ($("#profile-name")) $("#profile-name").textContent = state.name || "Người học";
    if ($("#welcome-name")) $("#welcome-name").textContent = state.name || "người học";
    if (typeof renderUserAvatar === "function") renderUserAvatar($("#avatar"), state.name, state.avatarUrl);
    syncProfileAvatarPreview(state.name, state.avatarUrl);

    if (typeof refreshDashboardStats === "function") {
      refreshDashboardStats({ triggerCelebration: false });
    }
  }

  function bindProfileAndGoogleAuthEvents() {
    $("#google-signin-fallback")?.addEventListener("click", handleFallbackGoogleClick);
    $("#profile-modal-close")?.addEventListener("click", hideProfileModal);
    $("#profile-modal")?.addEventListener("click", (event) => {
      if (event.target === $("#profile-modal")) hideProfileModal();
    });
    $("#profile-avatar-choose-btn")?.addEventListener("click", () => {
      $("#profile-avatar-file")?.click();
    });
    $("#profile-avatar-file")?.addEventListener("change", handleAvatarFileSelected);
    $("#profile-avatar-clear-btn")?.addEventListener("click", handleClearAvatar);
    $("#profile-form")?.addEventListener("submit", handleProfileFormSubmit);
    $("#profile-logout-btn")?.addEventListener("click", () => {
      hideProfileModal();
      requestLogoutConfirmation();
    });

    document.addEventListener("click", (event) => {
      if (event.target.closest("[data-open-profile-modal]")) {
        openProfileModal();
      }
    });

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !$("#profile-modal")?.hidden) {
        hideProfileModal();
      }
      if ((event.key === "Enter" || event.key === " ") && event.target.closest?.("[data-open-profile-modal]")) {
        event.preventDefault();
        openProfileModal();
      }
    });

    initGoogleSignInUi();
  }

  window.initGoogleSignInUi = initGoogleSignInUi;
  window.openProfileModal = openProfileModal;
  window.hideProfileModal = hideProfileModal;
  window.bindProfileAndGoogleAuthEvents = bindProfileAndGoogleAuthEvents;
})();
