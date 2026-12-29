const communityUi = {
  activeTab: "forum",
  scope: "feed",
  editingPostId: null,
  media: null,
  commentsOpen: new Set(),
  cacheByScope: {},
  renderedScope: null
};

function invalidateCommunityFeedCache() {
  communityUi.cacheByScope = {};
  communityUi.renderedScope = null;
}

function resetCommunityCache() {
  communityUi.activeTab = "forum";
  communityUi.scope = "feed";
  communityUi.editingPostId = null;
  communityUi.media = null;
  communityUi.commentsOpen.clear();
  communityUi.cacheByScope = {};
  communityUi.renderedScope = null;
}
window.resetCommunityCache = resetCommunityCache;

function bindCommunityEvents() {
  $("#community-post-form").addEventListener("submit", submitCommunityPost);
  $("#community-post-form [name='linkUrl']").addEventListener("input", renderCommunityLinkPreview);
  $("#community-media-file").addEventListener("change", (event) => {
    const file = event.target.files[0];
    if (!file) return;
    $("#community-media-name").textContent = file.name;
    $("#community-media-selection").hidden = false;
  });
  $("#community-media-remove").addEventListener("click", () => {
    communityUi.media = null;
    $("#community-media-file").value = "";
    $("#community-media-selection").hidden = true;
  });
  $("#community-cancel-edit").addEventListener("click", resetCommunityPostForm);
  $("#community-feed-refresh").addEventListener("click", () => loadCommunityFeed(true));
  document.querySelector(".community-tabs").addEventListener("click", (event) => {
    const tab = event.target.closest("[data-community-tab]");
    if (tab) selectCommunityTab(tab.dataset.communityTab);
  });
  $("#community-post-list").addEventListener("click", handleCommunityPostAction);
  $("#community-post-list").addEventListener("submit", handleCommunityCommentSubmit);
}

function selectCommunityTab(tab) {
  const safeTab = (tab === "saved" || tab === "books") ? tab : "forum";
  communityUi.activeTab = safeTab;
  communityUi.scope = safeTab === "saved" ? "saved" : "feed";
  document.querySelectorAll("[data-community-tab]").forEach((button) => {
    const active = button.dataset.communityTab === safeTab;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-selected", String(active));
  });
  $("#community-forum").hidden = safeTab === "books";
  $("#community-books-section").hidden = safeTab !== "books";
  $("#community-post-form").hidden = safeTab !== "forum";
  $("#community-feed-title").textContent = safeTab === "saved" ? "Bài viết đã lưu" : "Bảng tin cộng đồng";
  if (safeTab === "books") loadCommunityBooks($("#community-search")?.value || "", false);
  else loadCommunityFeed(false);
}

async function loadCommunityFeed(force = false) {
  if (!state.authenticated) return;
  const scope = communityUi.scope;
  const listEl = $("#community-post-list");
  if (!force && Array.isArray(communityUi.cacheByScope[scope])) {
    if (communityUi.renderedScope !== scope || (listEl && !listEl.children.length && communityUi.cacheByScope[scope].length)) {
      renderCommunityPosts(communityUi.cacheByScope[scope]);
      communityUi.renderedScope = scope;
    }
    return;
  }
  if (listEl) {
    if (!listEl.children.length) {
      listEl.innerHTML = typeof inlineLoadingMarkup === "function"
        ? inlineLoadingMarkup("Đang tải bài viết cộng đồng…")
        : `<p class="community-loading">Đang tải bài viết…</p>`;
    } else {
      setBoxLoading(listEl, true);
    }
  }
  $("#community-post-empty").hidden = true;
  try {
    const posts = await api(`/api/community/posts?scope=${scope}`);
    const safePosts = Array.isArray(posts) ? posts : [];
    communityUi.cacheByScope[scope] = safePosts;
    communityUi.renderedScope = scope;
    renderCommunityPosts(safePosts);
  } catch (error) {
    if (listEl && !communityUi.cacheByScope[scope]) listEl.replaceChildren();
    toast(error.message, "error");
  } finally {
    setBoxLoading(listEl, false);
  }
}

function renderCommunityPosts(posts) {
  const list = $("#community-post-list");
  list.innerHTML = posts.map(renderCommunityPost).join("");
  $("#community-post-empty").hidden = posts.length > 0;
}

function renderCommunityPost(post) {
  const date = new Intl.DateTimeFormat("vi-VN", { dateStyle: "medium", timeStyle: "short" })
    .format(new Date(post.createdAt));
  const body = escapeHtml(post.body || "").replace(/\n/g, "<br>");
  const media = renderCommunityMedia(post);
  const link = post.linkUrl ? `
    <a class="community-link-card" href="${escapeHtml(post.linkUrl)}" target="_blank" rel="noopener noreferrer">
      <span class="community-link-icon">↗</span><span><strong>${escapeHtml(post.linkHost || "Liên kết")}</strong><small>${escapeHtml(post.linkUrl)}</small></span>
    </a>` : "";
  const comments = communityUi.commentsOpen.has(post.id);
  return `<article class="community-post-card" data-post-id="${post.id}">
    <header class="community-post-author">
      <span class="community-author-avatar">${escapeHtml((post.authorName || "?").trim().charAt(0).toUpperCase())}</span>
      <span class="community-author-copy"><strong>${escapeHtml(post.authorName)}</strong><small>${date}${post.updatedAt !== post.createdAt ? " · đã chỉnh sửa" : ""}</small></span>
      ${post.mine ? `<span class="community-own-label">Bài viết của bạn</span>` : `<button type="button" class="community-follow-button${post.followingAuthor ? " is-following" : ""}" data-community-follow="${post.authorId}">${post.followingAuthor ? "Đang theo dõi" : "＋ Theo dõi"}</button>`}
    </header>
    <div class="community-post-content"><h3>${escapeHtml(post.title)}</h3>${body ? `<p>${body}</p>` : ""}${media}${link}</div>
    <footer class="community-post-actions">
      <button type="button" class="community-action${post.myReaction === "LIKE" ? " is-selected" : ""}" data-community-reaction="LIKE" aria-label="Thích bài viết">♡ <span>${post.likeCount}</span></button>
      <button type="button" class="community-action${post.myReaction === "DISLIKE" ? " is-selected" : ""}" data-community-reaction="DISLIKE" aria-label="Không thích bài viết">☹ <span>${post.dislikeCount}</span></button>
      <button type="button" class="community-action" data-community-comments="${post.id}">◷ <span>${post.commentCount} bình luận</span></button>
      <button type="button" class="community-action community-save-action${post.savedByMe ? " is-selected" : ""}" data-community-save="${post.id}">${post.savedByMe ? "★ Đã lưu" : "☆ Lưu bài"}</button>
      ${post.mine ? `<span class="community-post-owner-actions"><button type="button" data-community-edit="${post.id}">Sửa</button><button type="button" data-community-delete="${post.id}">Xóa</button></span>` : ""}
    </footer>
    <section class="community-comments" data-comments-for="${post.id}" ${comments ? "" : "hidden"}>
      <div class="community-comment-list" data-comment-list="${post.id}">${comments ? (typeof inlineLoadingMarkup === "function" ? inlineLoadingMarkup("Đang tải bình luận…") : `<p class="community-loading">Đang tải bình luận…</p>`) : ""}</div>
      <form class="community-comment-form" data-comment-form="${post.id}"><input name="content" maxlength="4000" required placeholder="Viết bình luận…"><button type="submit" class="button button-primary button-small">Gửi</button></form>
    </section>
  </article>`;
}

function renderCommunityMedia(post) {
  if (!post.mediaUrl) return "";
  if (post.mediaType === "image") {
    return `<img class="community-post-image" src="${escapeHtml(post.mediaUrl)}" alt="${escapeHtml(post.mediaName || "Ảnh đính kèm")}" loading="lazy">`;
  }
  if (post.mediaType === "video") {
    return `<video class="community-post-video" src="${escapeHtml(post.mediaUrl)}" controls preload="metadata">${escapeHtml(post.mediaName || "Video đính kèm")}</video>`;
  }
  return `<a class="community-file-card" href="${escapeHtml(post.mediaUrl)}" target="_blank" rel="noopener noreferrer" download><span>⇩</span><strong>${escapeHtml(post.mediaName || "Tải tài liệu")}</strong><small>Mở hoặc tải tài liệu</small></a>`;
}

function renderCommunityLinkPreview() {
  const input = $("#community-post-form [name='linkUrl']");
  const preview = $("#community-link-preview");
  const value = input.value.trim();
  if (!value) {
    preview.hidden = true;
    preview.replaceChildren();
    return;
  }
  try {
    const url = new URL(value);
    if (!["http:", "https:"].includes(url.protocol)) throw new Error("unsupported protocol");
    preview.innerHTML = `<span>↗</span><div><strong>${escapeHtml(url.hostname)}</strong><small>${escapeHtml(url.href)}</small></div>`;
    preview.hidden = false;
  } catch {
    preview.hidden = true;
    preview.replaceChildren();
  }
}

async function submitCommunityPost(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const submit = $("#community-post-submit");
  const selectedFile = $("#community-media-file").files[0];
  let uploadedMedia = communityUi.media;
  let savedSuccess = false;
  await withButtonLoading(submit, selectedFile ? "Đang tải tệp & đăng…" : (communityUi.editingPostId ? "Đang cập nhật…" : "Đang đăng bài…"), async () => {
    try {
      if (selectedFile) uploadedMedia = await uploadCommunityMedia(selectedFile);
      const fields = new FormData(form);
      const body = Object.fromEntries(fields.entries());
      body.mediaUrl = uploadedMedia?.url || "";
      body.mediaType = uploadedMedia?.type || "";
      body.mediaName = uploadedMedia?.name || "";
      const path = communityUi.editingPostId
        ? `/api/community/posts/${communityUi.editingPostId}`
        : "/api/community/posts";
      await api(path, {
        method: communityUi.editingPostId ? "PUT" : "POST",
        body: JSON.stringify(body)
      });
      toast(communityUi.editingPostId ? "Đã cập nhật bài viết." : "Đã đăng bài viết.", "success");
      resetCommunityPostForm();
      savedSuccess = true;
      invalidateCommunityFeedCache();
      await loadCommunityFeed(true);
    } catch (error) {
      toast(error.message, "error", 5500);
    } finally {
      hideCommunityUploadProgress();
    }
  });
  if (savedSuccess && submit) submit.textContent = "Đăng bài";
}

async function uploadCommunityMedia(file) {
  const maximumBytes = 25 * 1024 * 1024;
  if (file.size > maximumBytes) throw new Error("Tệp tải lên không được lớn hơn 25 MB.");
  const type = file.type.startsWith("image/") ? "image"
    : file.type.startsWith("video/") ? "video" : "file";
  const resourceType = type === "file" ? "raw" : type;
  const signed = await api(`/api/community/uploads/signature?resourceType=${resourceType}`);
  showCommunityUploadProgress(file.name, 0);
  const form = new FormData();
  form.append("file", file);
  form.append("api_key", signed.apiKey);
  form.append("timestamp", signed.timestamp);
  form.append("folder", signed.folder);
  form.append("signature", signed.signature);
  const result = await uploadToCloudinary(signed, form, file.name);
  if (!result.secure_url || !result.secure_url.startsWith("https://res.cloudinary.com/")) {
    throw new Error("Cloudinary không trả về liên kết an toàn cho tệp.");
  }
  showCommunityUploadProgress(file.name, 100);
  return { url: result.secure_url, type, name: file.name };
}

function uploadToCloudinary(signed, form, fileName) {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("POST", `https://api.cloudinary.com/v1_1/${encodeURIComponent(signed.cloudName)}/${signed.resourceType}/upload`);
    request.upload.addEventListener("progress", (event) => {
      if (event.lengthComputable) {
        showCommunityUploadProgress(fileName, Math.round(event.loaded / event.total * 100));
      }
    });
    request.addEventListener("load", () => {
      let result = {};
      try {
        result = JSON.parse(request.responseText);
      } catch {
        reject(new Error("Không đọc được phản hồi tải tệp từ Cloudinary."));
        return;
      }
      if (request.status < 200 || request.status >= 300) {
        reject(new Error(result.error?.message || "Không thể tải tệp lên Cloudinary."));
        return;
      }
      resolve(result);
    });
    request.addEventListener("error", () => reject(new Error("Mất kết nối khi tải tệp lên Cloudinary.")));
    request.addEventListener("abort", () => reject(new Error("Đã hủy tải tệp lên Cloudinary.")));
    request.send(form);
  });
}

function showCommunityUploadProgress(fileName, percentage) {
  $("#community-upload-progress-name").textContent = fileName;
  $("#community-upload-progress-value").textContent = `${percentage}%`;
  $("#community-upload-progress-bar").style.width = `${percentage}%`;
  $("#community-upload-progress").hidden = false;
}

function hideCommunityUploadProgress() {
  $("#community-upload-progress").hidden = true;
}

function resetCommunityPostForm() {
  $("#community-post-form").reset();
  communityUi.editingPostId = null;
  communityUi.media = null;
  $("#community-post-form-title").textContent = "Tạo bài viết";
  $("#community-post-submit").textContent = "Đăng bài";
  $("#community-cancel-edit").hidden = true;
  $("#community-media-selection").hidden = true;
  $("#community-link-preview").hidden = true;
}

async function handleCommunityPostAction(event) {
  const button = event.target.closest("button");
  if (!button) return;
  const card = button.closest("[data-post-id]");
  const postId = card?.dataset.postId;
  if (button.matches("[data-community-reaction]")) {
    await withButtonLoading(button, "", () => communityAction(`/api/community/posts/${postId}/reaction`, "POST", { reaction: button.dataset.communityReaction }));
    return;
  }
  if (button.matches("[data-community-save]")) {
    await withButtonLoading(button, "", () => communityAction(`/api/community/posts/${postId}/save`, "POST", {}));
    return;
  }
  if (button.matches("[data-community-follow]")) {
    await withButtonLoading(button, "", () => communityAction(`/api/community/users/${button.dataset.communityFollow}/follow`, "POST", {}));
    return;
  }
  if (button.matches("[data-community-comments]")) {
    const commentsArea = card.querySelector(`[data-comments-for="${postId}"]`);
    commentsArea.hidden = !commentsArea.hidden;
    if (commentsArea.hidden) communityUi.commentsOpen.delete(Number(postId));
    else communityUi.commentsOpen.add(Number(postId));
    if (!commentsArea.hidden) await loadCommunityComments(postId);
    return;
  }
  if (button.matches("[data-community-edit]")) {
    const cachedPosts = communityUi.cacheByScope[communityUi.scope] || [];
    const cachedPost = cachedPosts.find((item) => String(item.id) === postId);
    if (cachedPost) {
      editCommunityPost(cachedPost);
      return;
    }
    await withButtonLoading(button, "", async () => {
      try {
        const post = (await api("/api/community/posts")).find((item) => String(item.id) === postId);
        if (post) editCommunityPost(post);
      } catch (error) {
        toast(error.message, "error");
      }
    });
    return;
  }
  if (button.matches("[data-community-delete]")) {
    const ok = await window.kotobaConfirm({
      eyebrow: "XÁC NHẬN XÓA BÀI VIẾT",
      title: "Xóa bài viết này?",
      message: "Bài viết cùng toàn bộ bình luận bên dưới sẽ bị xóa vĩnh viễn.",
      confirmText: "Xóa bài viết",
      cancelText: "Hủy",
      tone: "danger"
    });
    if (!ok) return;
    await withButtonLoading(button, "Đang xóa…", async () => {
      try {
        await api(`/api/community/posts/${postId}`, { method: "DELETE" });
        toast("Đã xóa bài viết.", "success");
        invalidateCommunityFeedCache();
        await loadCommunityFeed(true);
      } catch (error) {
        toast(error.message, "error");
      }
    });
  }
  if (button.matches("[data-community-comment-edit]")) {
    const commentId = button.dataset.communityCommentEdit;
    const currentText = button.closest(".community-comment").querySelector("p").textContent;
    const content = await window.kotobaPrompt({
      eyebrow: "CHỈNH SỬA BÌNH LUẬN",
      title: "Cập nhật nội dung bình luận",
      inputLabel: "Nội dung bình luận",
      defaultValue: currentText,
      placeholder: "Nhập nội dung bình luận…",
      confirmText: "Lưu chỉnh sửa",
      cancelText: "Hủy"
    });
    if (content === null) return;
    await withButtonLoading(button, "", async () => {
      try {
        await api(`/api/community/comments/${commentId}`, { method: "PUT", body: JSON.stringify({ content }) });
        await loadCommunityComments(postId);
      } catch (error) {
        toast(error.message, "error");
      }
    });
  }
  if (button.matches("[data-community-comment-delete]")) {
    const ok = await window.kotobaConfirm({
      eyebrow: "XÁC NHẬN XÓA BÌNH LUẬN",
      title: "Xóa bình luận này?",
      message: "Bình luận sẽ bị gỡ khỏi bài viết.",
      confirmText: "Xóa",
      cancelText: "Hủy",
      tone: "danger"
    });
    if (!ok) return;
    await withButtonLoading(button, "", async () => {
      try {
        await api(`/api/community/comments/${button.dataset.communityCommentDelete}`, { method: "DELETE" });
        await loadCommunityComments(postId);
        invalidateCommunityFeedCache();
        await loadCommunityFeed(true);
      } catch (error) {
        toast(error.message, "error");
      }
    });
  }
}

async function communityAction(path, method, body) {
  try {
    await api(path, { method, body: JSON.stringify(body) });
    invalidateCommunityFeedCache();
    await loadCommunityFeed(true);
  } catch (error) {
    toast(error.message, "error");
  }
}

async function loadCommunityComments(postId) {
  const target = $(`[data-comment-list="${postId}"]`);
  target.innerHTML = typeof inlineLoadingMarkup === "function"
    ? inlineLoadingMarkup("Đang tải bình luận…")
    : `<p class="community-loading">Đang tải bình luận…</p>`;
  try {
    const comments = await api(`/api/community/posts/${postId}/comments`);
    target.innerHTML = comments.length ? comments.map((comment) => `
      <article class="community-comment" data-comment-id="${comment.id}">
        <div><strong>${escapeHtml(comment.authorName)}</strong><small>${new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short" }).format(new Date(comment.createdAt))}</small></div>
        <p>${escapeHtml(comment.content).replace(/\n/g, "<br>")}</p>
        ${comment.mine ? `<span><button type="button" data-community-comment-edit="${comment.id}">Sửa</button><button type="button" data-community-comment-delete="${comment.id}">Xóa</button></span>` : ""}
      </article>`).join("") : `<p class="community-comments-empty">Chưa có bình luận. Hãy bắt đầu cuộc trò chuyện!</p>`;
  } catch (error) {
    target.textContent = error.message;
  }
}

async function handleCommunityCommentSubmit(event) {
  const form = event.target.closest(".community-comment-form");
  if (!form) return;
  event.preventDefault();
  const postId = form.dataset.commentForm;
  const input = form.elements.content;
  const submitBtn = form.querySelector("button[type='submit']");
  await withButtonLoading(submitBtn, "Đang gửi…", async () => {
    try {
      await api(`/api/community/posts/${postId}/comments`, {
        method: "POST",
        body: JSON.stringify({ content: input.value })
      });
      input.value = "";
      await loadCommunityComments(postId);
      invalidateCommunityFeedCache();
      await loadCommunityFeed(true);
    } catch (error) {
      toast(error.message, "error");
    }
  });
}

function editCommunityPost(post) {
  communityUi.editingPostId = post.id;
  communityUi.media = post.mediaUrl ? { url: post.mediaUrl, type: post.mediaType, name: post.mediaName } : null;
  const form = $("#community-post-form");
  form.elements.title.value = post.title;
  form.elements.body.value = post.body;
  form.elements.linkUrl.value = post.linkUrl || "";
  $("#community-post-form-title").textContent = "Chỉnh sửa bài viết";
  $("#community-post-submit").textContent = "Lưu thay đổi";
  $("#community-cancel-edit").hidden = false;
  $("#community-media-selection").hidden = !communityUi.media;
  $("#community-media-name").textContent = communityUi.media?.name || "";
  renderCommunityLinkPreview();
  form.scrollIntoView({ behavior: "smooth", block: "center" });
  form.elements.title.focus();
}
