async function lookupDictionary(event) {
  event?.preventDefault();
  const word = $("#dictionary-word").value.trim();
  if (!word) return toast("Nhập từ tiếng Nhật bạn muốn tra.");
  const output = $("#dictionary-result");
  const submitBtn = $("#dictionary-form button");
  output.innerHTML = inlineLoadingMarkup("Đang tra từ…");
  await withButtonLoading(submitBtn, "", async () => {
    try {
      const result = await api(`/api/dictionary?word=${encodeURIComponent(word)}`, {
        etagCacheKey: `dict:full:${word.toLowerCase()}`,
        ttlMs: 5 * 60 * 1000
      });
      if (!result.found) {
        output.textContent = result.message;
        return;
      }
      const isVietnameseDict = String(result.source || "").toLowerCase().includes("mazii") || String(result.source || "").toLowerCase().includes("việt");
      const defsList = Array.isArray(result.definitions) ? result.definitions.filter(Boolean) : [];
      const showExtraDefs = defsList.length > 0 && (!isVietnameseDict || defsList.length > 1 || defsList[0] !== result.meaningVi);
      const definitions = showExtraDefs ? defsList.map((definition) => `<li>${escapeHtml(definition)}</li>`).join("") : "";
      const metadata = [
        result.partsOfSpeech?.length ? `Loại từ: ${result.partsOfSpeech.map(escapeHtml).join(", ")}` : "",
        result.jlpt?.length ? `JLPT: ${result.jlpt.map(escapeHtml).join(", ")}` : "",
        result.isCommon ? "Từ thông dụng" : ""
      ].filter(Boolean).join(" · ");
      output.innerHTML = `<div class="dictionary-entry">
        <strong class="dictionary-word-result">${escapeHtml(result.word)}${result.reading ? `（${escapeHtml(result.reading)}）` : ""}</strong>
        ${result.hanViet ? `<div><b>Hán Việt:</b> ${escapeHtml(result.hanViet)}</div>` : ""}
        <div><b>Nghĩa tiếng Việt:</b> ${escapeHtml(result.meaningVi || "Chưa có bản dịch tiếng Việt.")}</div>
        ${definitions ? `<div><b>${isVietnameseDict ? "Chi tiết các nghĩa:" : "Nghĩa gốc (EN):"}</b><ul>${definitions}</ul></div>` : ""}
        ${metadata ? `<small>${metadata}</small>` : ""}
        ${result.exampleJa ? `<div class="dictionary-example"><b>Ví dụ:</b> ${escapeHtml(result.exampleJa)}<br>${escapeHtml(result.exampleVi || "")}</div>` : ""}
        ${result.translationNote ? `<small>${escapeHtml(result.translationNote)}</small>` : ""}
        <a href="${escapeHtml(result.sourceUrl)}" target="_blank" rel="noopener noreferrer">Nguồn: ${escapeHtml(result.source)}</a>
        <small>${escapeHtml(result.attribution || "")}</small>
      </div>`;
    } catch (error) {
      output.textContent = error.message;
    }
  });
}

function selectedJapaneseText() {
  const activeElement = document.activeElement;
  if (activeElement?.matches("input, textarea, [contenteditable='true']")) return null;
  const selection = window.getSelection();
  const text = selection?.toString().trim();
  if (!text || text.length > 40 || /\s/u.test(text) || !/[\u3040-\u30ff\u3400-\u9fff々〆ヵヶ]/u.test(text)) {
    return null;
  }
  const range = selection.getRangeAt(0);
  const rect = range.getBoundingClientRect();
  if (!rect.width && !rect.height) return null;
  return { text, rect };
}

function positionDictionarySelectionToast(rect) {
  const popup = $("#dictionary-selection-toast");
  const margin = 12;
  const popupRect = popup.getBoundingClientRect();
  const left = Math.max(margin, Math.min(
    rect.left + rect.width / 2 - popupRect.width / 2,
    window.innerWidth - popupRect.width - margin
  ));
  const top = rect.bottom + popupRect.height + margin <= window.innerHeight
    ? rect.bottom + 8
    : Math.max(margin, rect.top - popupRect.height - 8);
  popup.style.left = `${left}px`;
  popup.style.top = `${top}px`;
}

function hideDictionarySelectionToast() {
  state.dictionarySelectionRequest++;
  state.dictionarySelectionWord = "";
  clearTimeout(state.dictionarySelectionHideTimer);
  $("#dictionary-selection-toast").hidden = true;
}

function dictionarySaveControls() {
  const options = state.vocabularyBooks.map((book) =>
    `<option value="${escapeHtml(book.name)}">${escapeHtml(book.name)}</option>`
  ).join("");
  return `${state.authenticated ? `<label class="dictionary-book-choice">Sổ từ<select data-dictionary-book-select>${options || `<option value="Từ vựng của tôi">Từ vựng của tôi</option>`}</select></label>` : ""}
    <button type="button" class="button button-primary dictionary-save-word" data-save-selected-word>${state.authenticated ? "＋ Thêm vào sổ từ" : "＋ Đăng nhập để thêm vào sổ"}</button>`;
}

async function saveSelectedWord() {
  const word = state.dictionarySelectionWord;
  if (!word) return;
  if (!state.authenticated) {
    state.pendingDictionaryWord = word;
    state.pendingView = "vocabulary";
    setAuthMode("login");
    showAuth();
    return;
  }
  const result = state.dictionarySelectionCache.get(word);
  const popup = $("#dictionary-selection-toast");
  const setName = popup.querySelector("[data-dictionary-book-select]")?.value || "Từ vựng của tôi";
  const button = popup.querySelector("[data-save-selected-word]");
  let savedOk = false;
  await withButtonLoading(button, "Đang lưu…", async () => {
    try {
      await api("/api/vocabulary", {
        method: "POST",
        body: JSON.stringify({
          japanese: word,
          setName,
          reading: result?.reading || "",
          vietnamese: result?.meaningVi || "",
          example: result?.exampleJa || ""
        })
      });
      toast(`Đã thêm “${word}” vào sổ “${setName}”.`, "success");
      await loadVocabulary(true);
      savedOk = true;
    } catch (error) {
      toast(error.message, "error");
    }
  });
  if (savedOk && button) {
    button.textContent = "✓ Đã thêm vào sổ từ";
    button.disabled = true;
  }
}

async function lookupSelectedJapaneseWord() {
  const selected = selectedJapaneseText();
  if (!selected) {
    hideDictionarySelectionToast();
    return;
  }
  if (selected.text === state.dictionarySelectionWord) return;

  state.dictionarySelectionWord = selected.text;
  const requestId = ++state.dictionarySelectionRequest;
  const popup = $("#dictionary-selection-toast");
  popup.innerHTML = `<span class="dictionary-toast-kicker">TRA TỪ NHANH</span><button type="button" class="dictionary-toast-close" data-dictionary-toast-close aria-label="Đóng">×</button><strong lang="ja">${escapeHtml(selected.text)}</strong><span>Đang tra từ điển…</span>${dictionarySaveControls()}`;
  popup.hidden = false;
  positionDictionarySelectionToast(selected.rect);
  clearTimeout(state.dictionarySelectionHideTimer);

  try {
    let result = state.dictionarySelectionCache.get(selected.text);
    if (!result) {
      result = await api(`/api/dictionary?word=${encodeURIComponent(selected.text)}&quick=true`, {
        background: true,
        etagCacheKey: `dict:quick:${selected.text.toLowerCase()}`,
        ttlMs: 5 * 60 * 1000
      });
      state.dictionarySelectionCache.set(selected.text, result);
      if (state.dictionarySelectionCache.size > 60) {
        state.dictionarySelectionCache.delete(state.dictionarySelectionCache.keys().next().value);
      }
    }
    if (requestId !== state.dictionarySelectionRequest) return;
    const currentSelection = selectedJapaneseText();
    if (!currentSelection || currentSelection.text !== selected.text) {
      hideDictionarySelectionToast();
      return;
    }
    if (!result.found) {
      popup.innerHTML = `<span class="dictionary-toast-kicker">TRA TỪ NHANH</span><button type="button" class="dictionary-toast-close" data-dictionary-toast-close aria-label="Đóng">×</button><strong lang="ja">${escapeHtml(selected.text)}</strong><span>${escapeHtml(result.message || "Chưa tìm thấy từ này trong từ điển.")}</span>${dictionarySaveControls()}`;
    } else {
      const meaning = result.meaningVi || result.meaning || result.definitions?.join("; ") || "Chưa có nghĩa.";
      const meaningLabel = result.meaningVi ? "Nghĩa tiếng Việt" : "Nghĩa gốc (EN)";
      popup.innerHTML = `<span class="dictionary-toast-kicker">TRA TỪ NHANH</span><button type="button" class="dictionary-toast-close" data-dictionary-toast-close aria-label="Đóng">×</button><strong lang="ja">${escapeHtml(result.word || selected.text)}${result.reading ? ` <small>${escapeHtml(result.reading)}</small>` : ""}</strong><small>${meaningLabel}</small><span>${escapeHtml(meaning)}</span>${result.partsOfSpeech?.length ? `<small>${escapeHtml(result.partsOfSpeech.join(", "))}</small>` : ""}${dictionarySaveControls()}`;
    }
    positionDictionarySelectionToast(currentSelection.rect);
    state.dictionarySelectionHideTimer = setTimeout(hideDictionarySelectionToast, 8000);
  } catch (error) {
    if (requestId !== state.dictionarySelectionRequest) return;
    popup.innerHTML = `<span class="dictionary-toast-kicker">TRA TỪ NHANH</span><button type="button" class="dictionary-toast-close" data-dictionary-toast-close aria-label="Đóng">×</button><strong lang="ja">${escapeHtml(selected.text)}</strong><span>${escapeHtml(error.message)}</span>${dictionarySaveControls()}`;
    positionDictionarySelectionToast(selected.rect);
    state.dictionarySelectionHideTimer = setTimeout(hideDictionarySelectionToast, 8000);
  }
}
