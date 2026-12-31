/* =====================================================================
   KOTOBA NO PUZZLE: MOJIPITTAN (ことばのパズル もじぴったん)
   - Core Mojipittan gameplay: choose a Hiragana tile from the left rack,
     place it onto an open board cell to form >= 2-char Japanese words
     horizontally (L->R) and/or vertically (T->B), triggering 連鎖 chains!
   - Educational Kotoba extras: shows Kanji + Hiragana + Han Viet + Vietnamese
     meaning for every formed word, one-click save into user's vocabulary deck,
     JLPT level filter, board missions (クリア条件), undo (一手戻す) & hints.
   ===================================================================== */
(function () {
  "use strict";

  const CORE_FALLBACK_WORDS = [
    ["たまご", "卵", "quả trứng", 5, "NOÃN"],
    ["さくら", "桜", "hoa anh đào", 5, "ANH"],
    ["にほん", "日本", "Nhật Bản", 5, "NHẬT BẢN"],
    ["ことば", "言葉", "từ ngữ / ngôn từ", 5, "NGÔN DIỆP"],
    ["あした", "明日", "ngày mai", 5, "MINH NHẬT"],
    ["きょう", "今日", "hôm nay", 5, "KIM NHẬT"],
    ["きのう", "昨日", "hôm qua", 5, "TẠC NHẬT"],
    ["わたし", "私", "tôi", 5, "TƯ"],
    ["ともだち", "友達", "bạn bè", 5, "HỮU ĐẠT"],
    ["かぞく", "家族", "gia đình", 5, "GIA TỘC"],
    ["せんせい", "先生", "giáo viên", 5, "TIÊN SINH"],
    ["がくせい", "学生", "học sinh", 5, "HỌC SINH"],
    ["しごと", "仕事", "công việc", 5, "SĨ SỰ"],
    ["かいしゃ", "会社", "công ty", 5, "HỘI XÃ"],
    ["じかん", "時間", "thời gian", 5, "THỜI GIAN"],
    ["でんしゃ", "電車", "tàu điện", 5, "ĐIỆN XA"],
    ["くるま", "車", "ô tô", 5, "XA"],
    ["みず", "水", "nước", 5, "THỦY"],
    ["やま", "山", "núi", 5, "SƠN"],
    ["うみ", "海", "biển", 5, "HẢI"],
    ["そら", "空", "bầu trời", 5, "KHÔNG"],
    ["ほし", "星", "ngôi sao", 5, "TINH"],
    ["はな", "花", "hoa", 5, "HOA"],
    ["ねこ", "猫", "con mèo", 5, "MIÊU"],
    ["いぬ", "犬", "con chó", 5, "KHUYỂN"],
    ["さかな", "魚", "con cá", 5, "NGƯ"],
    ["ほん", "本", "sách", 5, "BẢN"],
    ["おちゃ", "お茶", "trà", 5, "TRÀ"],
    ["ごはん", "ご飯", "cơm", 5, "PHẠN"],
    ["かんじ", "漢字", "chữ Hán", 5, "HÁN TỰ"],
    ["あい", "愛", "tình yêu", 4, "ÁI"],
    ["あめ", "雨", "mưa / kẹo", 5, "VŨ"],
    ["かぜ", "風", "gió", 5, "PHONG"],
    ["ゆめ", "夢", "giấc mơ", 4, "MỘNG"],
    ["まち", "町", "phố / thị trấn", 5, "ĐINH"],
    ["みち", "道", "con đường", 5, "ĐẠO"]
  ];

  const EXTRA_POOL_KANA = "あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをんがぎぐげござじずぜぞだでどばびぶべぼー".split("");

  const MOJI_STAGES = [
    {
      id: "stage-3char-8",
      title: "Màn 1 · Làm quen",
      conditionText: "3文字以上の言葉を8コ作れ",
      conditionSub: "Tạo 8 từ có ít nhất 3 ký tự",
      type: "min_length",
      minLen: 3,
      target: 8,
      layout: [
        "##....##",
        "#......#",
        "........",
        "..たまご..",
        "..さ....",
        "........",
        "#......#",
        "##....##"
      ]
    },
    {
      id: "stage-fill-all",
      title: "Màn 2 · Lấp đầy bàn cờ",
      conditionText: "すべてのマスをうめろ",
      conditionSub: "Điền kín tất cả các ô trống",
      type: "fill_all",
      target: 0,
      layout: [
        "###..###",
        "##....##",
        ".ことば...",
        ".ほ.....",
        ".ん....#",
        "#......#",
        "##....##",
        "###..###"
      ]
    },
    {
      id: "stage-rensa-3",
      title: "Màn 3 · Chuỗi Rensa",
      conditionText: "2連鎖以上を3回決めろ",
      conditionSub: "Tạo chuỗi 2+ từ giao nhau, 3 lần",
      type: "rensa",
      minChain: 2,
      target: 3,
      layout: [
        "#......#",
        "..あした..",
        "..い....",
        "..に....",
        "...ほん..",
        "........",
        "........",
        "#......#"
      ]
    },
    {
      id: "stage-4char-5",
      title: "Màn 4 · Cao thủ từ dài",
      conditionText: "4文字以上の言葉を5コ作れ",
      conditionSub: "Tạo 5 từ dài từ 4 ký tự trở lên",
      type: "min_length",
      minLen: 4,
      target: 5,
      layout: [
        "........",
        "..せんせい.",
        "........",
        ".とも....",
        "........",
        "...かい..",
        "........",
        "#......#"
      ]
    },
    {
      id: "stage-words-12",
      title: "Màn 5 · Thợ săn từ vựng",
      conditionText: "言葉を12コ作れ",
      conditionSub: "Ghép thành công 12 từ tiếng Nhật",
      type: "word_count",
      target: 12,
      layout: [
        "##....##",
        "........",
        "..にほん..",
        "...ほ...",
        "...ん...",
        "........",
        "........",
        "##....##"
      ]
    },
    {
      id: "stage-free-15",
      title: "Màn 6 · Tự do sáng tạo (∞)",
      conditionText: "言葉を15コ作れ",
      conditionSub: "Bàn cờ mở 8×8 — ghép 15 từ tùy chọn",
      type: "word_count",
      target: 15,
      layout: [
        "........",
        "........",
        "...さく...",
        "........",
        "....やま.",
        "........",
        "........",
        "........"
      ]
    }
  ];

  const MOJI_GUIDE_STORAGE_KEY = "kotoba_moji_guide_hidden_v1";

  const mojiState = {
    dictLoaded: false,
    dictLoading: null,
    dictMap: new Map(), // readingHira -> { reading, word, meaningVi, level, hanViet, bookSetNames }
    savedReadings: new Set(), // backward compat + "book::reading" keys
    savedBookKeys: new Set(),
    saveBookName: "",
    guideHidden: (() => {
      try { return localStorage.getItem(MOJI_GUIDE_STORAGE_KEY) === "1"; } catch { return false; }
    })(),
    bound: false,
    stageIndex: 0,
    sourceFilter: "ALL", // ALL | 5 | 4 | 3 | 2 | 1 | DECK | BOOK:<name>
    board: [], // [r][c] = { wall, char, fixed, tint, matchedPulse }
    rows: 8,
    cols: 8,
    rackPool: [], // 27 tiles (3 pages x 9)
    rackPage: 0,
    selectedRackIdx: 0,
    score: 0,
    highScore: (() => {
      try { return Number(localStorage.getItem("kotoba_moji_highscore_v1")) || 0; } catch { return 0; }
    })(),
    wordsFound: [], // [{ key, reading, word, meaningVi, level, hanViet, chain, cells }]
    foundKeySet: new Set(),
    rensaHits: 0,
    history: [], // undo stack
    elapsedSec: 0,
    timerId: null,
    checkingRemote: false,
    ended: false,
    feedbackMsg: "Chọn một chữ ở khay bên trái rồi chạm vào ô trống cạnh chữ có sẵn để ghép từ!",
    feedbackTone: "normal", // normal | warn | rensa
    hintCell: null // { r, c }
  };

  function toPureHiragana(raw) {
    return String(raw || "")
      .replace(/[\s\u3000・\-~〜～()（）\[\]{}「」。、.,!?]+/g, "")
      .replace(/[\u30a1-\u30f6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
  }

  function isPureHiragana(str) {
    return Boolean(str) && /^[\u3041-\u3096ー]+$/.test(str);
  }

  function ensureFallbackDictIndexed() {
    if (mojiState.dictMap.size > 0) return;
    for (const [reading, word, meaningVi, lv, hanViet] of CORE_FALLBACK_WORDS) {
      mojiState.dictMap.set(reading, { reading, word, meaningVi, level: lv, hanViet });
    }
  }

  function getPersonalBookSummaries() {
    const counts = new Map();
    if (Array.isArray(state.vocabularyBooks)) {
      for (const b of state.vocabularyBooks) {
        const name = String(b?.name || "").trim();
        if (!name) continue;
        counts.set(name, Number(b.entryCount) || 0);
      }
    }
    if (Array.isArray(state.vocabulary)) {
      const liveCounts = new Map();
      for (const e of state.vocabulary) {
        const name = String(e?.setName || "Từ vựng của tôi").trim() || "Từ vựng của tôi";
        liveCounts.set(name, (liveCounts.get(name) || 0) + 1);
      }
      for (const [name, cnt] of liveCounts.entries()) {
        if (!counts.has(name)) counts.set(name, cnt);
      }
    }
    return [...counts.entries()].map(([name, entryCount]) => ({ name, entryCount }));
  }

  function resolveMojiSaveBookName() {
    const sel = $("#moji-save-book-select");
    const books = getPersonalBookSummaries();
    const chosen = String(sel?.value || mojiState.saveBookName || "").trim();
    if (chosen && (books.some((b) => b.name === chosen) || !books.length)) return chosen;
    if (state.studyBook && books.some((b) => b.name === state.studyBook)) return state.studyBook;
    if (state.deckFilter && books.some((b) => b.name === state.deckFilter)) return state.deckFilter;
    return books[0]?.name || "Từ ghép Mojipittan";
  }

  function syncMojipittanBooks() {
    const books = getPersonalBookSummaries();

    const sourceSel = $("#moji-source-select");
    if (sourceSel) {
      const cur = mojiState.sourceFilter || sourceSel.value || "ALL";
      const staticHtml = `
        <option value="ALL">Tất cả Kotoba + Sổ từ</option>
        <option value="5">JLPT N5</option>
        <option value="4">JLPT N4</option>
        <option value="3">JLPT N3</option>
        <option value="2">JLPT N2</option>
        <option value="1">JLPT N1</option>
        <option value="DECK">📚 Tất cả sổ từ cá nhân (${books.length} sổ)</option>`;
      const booksGroup = books.length
        ? `<optgroup label="📚 Sổ từ cá nhân đang có">${books.map((b) =>
            `<option value="BOOK:${escapeHtml(b.name)}">${escapeHtml(b.name)} (${b.entryCount} từ)</option>`
          ).join("")}</optgroup>`
        : "";
      sourceSel.innerHTML = staticHtml + booksGroup;
      const hasCurrent = [...sourceSel.options].some((o) => o.value === cur);
      mojiState.sourceFilter = hasCurrent ? cur : "ALL";
      sourceSel.value = mojiState.sourceFilter;
    }

    const saveSel = $("#moji-save-book-select");
    if (saveSel) {
      if (books.length) {
        saveSel.innerHTML = books.map((b) =>
          `<option value="${escapeHtml(b.name)}">${escapeHtml(b.name)} (${b.entryCount} từ)</option>`
        ).join("");
      } else {
        saveSel.innerHTML = `<option value="Từ ghép Mojipittan">Từ ghép Mojipittan (Sổ mới)</option>`;
      }
      const preferred = mojiState.saveBookName || state.studyBook || state.deckFilter || books[0]?.name || "Từ ghép Mojipittan";
      const matchedOpt = [...saveSel.options].find((o) => o.value === preferred);
      const finalVal = matchedOpt ? matchedOpt.value : saveSel.options[0]?.value || "";
      mojiState.saveBookName = finalVal;
      saveSel.value = finalVal;
    }
  }

  function syncMojipittanGuide() {
    const panel = $("#moji-guide-panel");
    const toggleBtn = $("#moji-guide-toggle");
    if (panel) panel.hidden = Boolean(mojiState.guideHidden);
    if (toggleBtn) {
      const expanded = !mojiState.guideHidden;
      toggleBtn.setAttribute("aria-expanded", String(expanded));
      toggleBtn.classList.toggle("is-active", expanded);
      toggleBtn.textContent = expanded ? "📖 Ẩn luật chơi" : "📖 Luật chơi";
    }
  }

  function mergeUserVocabularyIntoDict() {
    ensureFallbackDictIndexed();
    if (!Array.isArray(state.vocabulary)) return;
    for (const entry of state.vocabulary) {
      const hira = toPureHiragana(entry.reading || entry.japanese || "");
      if (hira.length < 2 || hira.length > 7 || !isPureHiragana(hira)) continue;
      const setName = String(entry.setName || "Từ vựng của tôi").trim() || "Từ vựng của tôi";
      const existing = mojiState.dictMap.get(hira);
      const bookSetNames = existing?.bookSetNames ? new Set(existing.bookSetNames) : new Set();
      bookSetNames.add(setName);
      mojiState.dictMap.set(hira, {
        reading: hira,
        word: entry.japanese || hira,
        meaningVi: entry.vietnamese || "Từ trong sổ của bạn",
        level: existing?.level || 0,
        hanViet: entry.hanViet || existing?.hanViet || "",
        entryId: entry.id,
        fromUserDeck: true,
        bookSetNames
      });
    }
  }

  async function ensureMojipittanDictLoaded() {
    ensureFallbackDictIndexed();
    mergeUserVocabularyIntoDict();
    if (mojiState.dictLoaded) return mojiState.dictMap;
    if (mojiState.dictLoading) return mojiState.dictLoading;

    mojiState.dictLoading = (async () => {
      try {
        const res = await api("/api/games/mojipittan/dictionary", {
          background: true,
          etagCacheKey: "mojipittan-dict-v1",
          persistCache: true,
          ttlMs: 12 * 60 * 60 * 1000,
          timeoutMs: 20000
        });
        if (res && Array.isArray(res.words)) {
          for (const row of res.words) {
            if (!Array.isArray(row) || !row[0]) continue;
            const reading = String(row[0]);
            if (!mojiState.dictMap.has(reading) || !mojiState.dictMap.get(reading)?.fromUserDeck) {
              mojiState.dictMap.set(reading, {
                reading,
                word: row[1] || reading,
                meaningVi: row[2] || "",
                level: Number(row[3]) || 3,
                hanViet: row[4] || ""
              });
            }
          }
          mojiState.dictLoaded = true;
        }
      } catch {
        // Fallback dictionary remains active seamlessly
      } finally {
        mergeUserVocabularyIntoDict();
        mojiState.dictLoading = null;
      }
      return mojiState.dictMap;
    })();
    return mojiState.dictLoading;
  }

  function dictMatchesSourceFilter(meta) {
    if (!meta) return false;
    const f = String(mojiState.sourceFilter || "ALL");
    if (f === "ALL") return true;
    if (f === "DECK") return Boolean(meta.fromUserDeck);
    if (f.startsWith("BOOK:")) {
      const targetBook = f.slice(5);
      return Boolean(meta.bookSetNames && meta.bookSetNames.has(targetBook));
    }
    return Number(meta.level) === Number(f);
  }

  function parseStageBoard(stage) {
    const layout = stage.layout || [];
    const rows = layout.length || 8;
    const cols = layout[0]?.length || 8;
    const board = [];
    for (let r = 0; r < rows; r++) {
      const rowArr = [];
      const line = layout[r] || "";
      for (let c = 0; c < cols; c++) {
        const ch = line[c] || ".";
        if (ch === "#") {
          rowArr.push({ wall: true, char: "", fixed: false, tint: 0, matchedPulse: false });
        } else if (ch === ".") {
          const tint = ((r + c) % 3) + 1;
          rowArr.push({ wall: false, char: "", fixed: false, tint, matchedPulse: false });
        } else {
          rowArr.push({ wall: false, char: ch, fixed: true, tint: 0, matchedPulse: false });
        }
      }
      board.push(rowArr);
    }
    return { rows, cols, board };
  }

  function scanWordCandidatesForCell(board, rows, cols, r, c, ch) {
    const prev = board[r][c].char;
    board[r][c].char = ch;

    const getChar = (rr, cc) => {
      if (rr < 0 || rr >= rows || cc < 0 || cc >= cols) return "";
      if (board[rr][cc].wall) return "";
      return board[rr][cc].char || "";
    };

    const rawCandidates = [];

    // Horizontal run containing (r, c)
    let cMin = c;
    while (getChar(r, cMin - 1)) cMin--;
    let cMax = c;
    while (getChar(r, cMax + 1)) cMax++;
    for (let s = cMin; s <= c; s++) {
      for (let e = Math.max(c, s + 1); e <= cMax; e++) {
        const len = e - s + 1;
        if (len < 2 || len > 7) continue;
        let text = "";
        for (let k = s; k <= e; k++) text += board[r][k].char;
        rawCandidates.push({
          key: `H:${r}:${s}-${e}:${text}`,
          text,
          cells: Array.from({ length: len }, (_, i) => [r, s + i])
        });
      }
    }

    // Vertical run containing (r, c)
    let rMin = r;
    while (getChar(rMin - 1, c)) rMin--;
    let rMax = r;
    while (getChar(rMax + 1, c)) rMax++;
    for (let s = rMin; s <= r; s++) {
      for (let e = Math.max(r, s + 1); e <= rMax; e++) {
        const len = e - s + 1;
        if (len < 2 || len > 7) continue;
        let text = "";
        for (let k = s; k <= e; k++) text += board[k][c].char;
        rawCandidates.push({
          key: `V:${c}:${s}-${e}:${text}`,
          text,
          cells: Array.from({ length: len }, (_, i) => [s + i, c])
        });
      }
    }

    board[r][c].char = prev;
    return rawCandidates;
  }

  function findValidBoardHints(limit = 36) {
    const hints = [];
    const { board, rows, cols } = mojiState;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (board[r][c].wall || board[r][c].char) continue;
        const hasNeighbor = [
          [r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]
        ].some(([nr, nc]) => nr >= 0 && nr < rows && nc >= 0 && nc < cols && board[nr][nc].char);
        if (!hasNeighbor) continue;

        for (const [reading, meta] of mojiState.dictMap.entries()) {
          if (!dictMatchesSourceFilter(meta) && mojiState.sourceFilter !== "ALL") continue;
          // Quick check if reading characters exist on row/col
          for (let i = 0; i < reading.length; i++) {
            const candidateChar = reading[i];
            const spans = scanWordCandidatesForCell(board, rows, cols, r, c, candidateChar);
            const matchedSpan = spans.find((sp) => sp.text === reading && !mojiState.foundKeySet.has(sp.key));
            if (matchedSpan) {
              hints.push({ r, c, char: candidateChar, meta, span: matchedSpan });
              if (hints.length >= limit) return hints;
              break;
            }
          }
        }
      }
    }
    return hints;
  }

  function buildSmartRackPool() {
    const neededChars = [];
    const hints = findValidBoardHints(42);
    for (const h of hints) {
      if (!neededChars.includes(h.char)) neededChars.push(h.char);
    }
    // Also extract chars from selected JLPT/Deck pool
    for (const meta of mojiState.dictMap.values()) {
      if (neededChars.length >= 20) break;
      if (!dictMatchesSourceFilter(meta)) continue;
      for (const ch of meta.reading) {
        if (!neededChars.includes(ch) && isPureHiragana(ch)) neededChars.push(ch);
        if (neededChars.length >= 20) break;
      }
    }
    const pool = [...neededChars.slice(0, 18)];
    const fillers = shuffled(EXTRA_POOL_KANA);
    for (const f of fillers) {
      if (pool.length >= 27) break;
      if (!pool.includes(f)) pool.push(f);
    }
    while (pool.length < 27) pool.push(EXTRA_POOL_KANA[pool.length % EXTRA_POOL_KANA.length]);
    return pool.slice(0, 27);
  }

  function replaceUsedRackTile(idx) {
    const hints = findValidBoardHints(18);
    const currentSet = new Set(mojiState.rackPool);
    const smart = hints.find((h) => !currentSet.has(h.char));
    if (smart) {
      mojiState.rackPool[idx] = smart.char;
    } else if (hints.length && Math.random() < 0.72) {
      mojiState.rackPool[idx] = hints[Math.floor(Math.random() * hints.length)].char;
    } else {
      mojiState.rackPool[idx] = EXTRA_POOL_KANA[Math.floor(Math.random() * 46)];
    }
  }

  function openCellsRemaining() {
    let left = 0;
    for (let r = 0; r < mojiState.rows; r++) {
      for (let c = 0; c < mojiState.cols; c++) {
        if (!mojiState.board[r][c].wall && !mojiState.board[r][c].char) left++;
      }
    }
    return left;
  }

  function computeStageProgress() {
    const st = MOJI_STAGES[mojiState.stageIndex] || MOJI_STAGES[0];
    if (st.type === "fill_all") {
      let total = 0;
      let filled = 0;
      for (let r = 0; r < mojiState.rows; r++) {
        for (let c = 0; c < mojiState.cols; c++) {
          const cell = mojiState.board[r][c];
          if (!cell.wall && !cell.fixed) {
            total++;
            if (cell.char) filled++;
          }
        }
      }
      return { current: filled, target: Math.max(1, total), done: filled >= total };
    }
    if (st.type === "min_length") {
      const cnt = mojiState.wordsFound.filter((w) => w.reading.length >= st.minLen).length;
      return { current: cnt, target: st.target, done: cnt >= st.target };
    }
    if (st.type === "rensa") {
      return { current: mojiState.rensaHits, target: st.target, done: mojiState.rensaHits >= st.target };
    }
    const totalWords = mojiState.wordsFound.length;
    return { current: totalWords, target: st.target, done: totalWords >= st.target };
  }

  function stopMojipittanTimers() {
    if (mojiState.timerId) {
      clearInterval(mojiState.timerId);
      mojiState.timerId = null;
    }
  }

  function setupMojipittanGame() {
    stopMojipittanTimers();
    ensureFallbackDictIndexed();
    mergeUserVocabularyIntoDict();
    syncMojipittanBooks();
    syncMojipittanGuide();
    if (state.authenticated && (!state.vocabularyBooks?.length || !state.vocabulary?.length) && typeof window.loadVocabulary === "function") {
      window.loadVocabulary(false, { background: true }).then(() => {
        mergeUserVocabularyIntoDict();
        syncMojipittanBooks();
        renderMojipittanGame();
      }).catch(() => {});
    }
    ensureMojipittanDictLoaded().then(() => {
      if (state.vocabTab === "quiz" && gameState.mode === "mojipittan" && !mojiState.ended && mojiState.wordsFound.length === 0) {
        mojiState.rackPool = buildSmartRackPool();
        renderMojipittanGame();
      }
    });

    const stage = MOJI_STAGES[mojiState.stageIndex] || MOJI_STAGES[0];
    const parsed = parseStageBoard(stage);
    mojiState.rows = parsed.rows;
    mojiState.cols = parsed.cols;
    mojiState.board = parsed.board;
    mojiState.foundKeySet = new Set();
    mojiState.wordsFound = [];
    mojiState.rensaHits = 0;
    mojiState.score = 0;
    mojiState.history = [];
    mojiState.elapsedSec = 0;
    mojiState.ended = false;
    mojiState.hintCell = null;
    mojiState.feedbackMsg = "Chọn 1 chữ ở khay trái rồi đặt cạnh chữ có sẵn để tạo từ tiếng Nhật (ngang/dọc ≥ 2 chữ)!";
    mojiState.feedbackTone = "normal";
    mojiState.rackPage = 0;
    mojiState.selectedRackIdx = 0;
    mojiState.rackPool = buildSmartRackPool();

    if ($("#moji-stage-select")) $("#moji-stage-select").value = String(mojiState.stageIndex);
    if ($("#moji-source-select")) $("#moji-source-select").value = mojiState.sourceFilter;

    mojiState.timerId = setInterval(() => {
      if (state.vocabTab !== "quiz" || gameState.mode !== "mojipittan" || mojiState.ended) {
        stopMojipittanTimers();
        return;
      }
      mojiState.elapsedSec++;
      const el = $("#moji-timer-val");
      if (el) el.textContent = `${mojiState.elapsedSec}s`;
    }, 1000);
  }

  async function handleMojipittanCellClick(r, c) {
    if (mojiState.ended || mojiState.checkingRemote) return;
    const cell = mojiState.board[r]?.[c];
    if (!cell || cell.wall || cell.char) return;
    const ch = mojiState.rackPool[mojiState.selectedRackIdx];
    if (!ch) return;

    mojiState.hintCell = null;
    const candidates = scanWordCandidatesForCell(mojiState.board, mojiState.rows, mojiState.cols, r, c, ch);
    const matched = [];
    const seenSpanKey = new Set();
    const unknownCandidates = [];

    for (const cand of candidates) {
      if (mojiState.foundKeySet.has(cand.key) || seenSpanKey.has(cand.key)) continue;
      const meta = mojiState.dictMap.get(cand.text);
      if (meta) {
        seenSpanKey.add(cand.key);
        matched.push({ ...meta, key: cand.key, cells: cand.cells });
      } else {
        unknownCandidates.push(cand);
      }
    }

    // Fallback check against server Kuromoji IPADIC when local compact dictionary didn't match
    if (!matched.length && unknownCandidates.length && state.authenticated) {
      mojiState.checkingRemote = true;
      try {
        const res = await api("/api/games/mojipittan/validate", {
          method: "POST",
          background: true,
          timeoutMs: 8500,
          body: JSON.stringify({ words: unknownCandidates.map((x) => x.text).slice(0, 12) })
        });
        const validMap = res?.valid || {};
        for (const cand of unknownCandidates) {
          if (seenSpanKey.has(cand.key)) continue;
          const info = validMap[cand.text];
          if (info) {
            seenSpanKey.add(cand.key);
            const meta = {
              reading: info.reading || cand.text,
              word: info.word || cand.text,
              meaningVi: info.meaningVi || "Đang tra nghĩa từ điển…",
              level: Number(info.level) || 0,
              hanViet: info.hanViet || ""
            };
            mojiState.dictMap.set(cand.text, meta);
            matched.push({ ...meta, key: cand.key, cells: cand.cells });
            if (
              !info.meaningVi
              || info.meaningVi.startsWith("Từ tiếng Nhật")
              || info.meaningVi.startsWith("Đang tra")
            ) {
              enrichMojipittanWordFromDictionary(cand.text, meta.word);
            }
          }
        }
      } catch {
        // ignore validation network errors cleanly
      } finally {
        mojiState.checkingRemote = false;
      }
    }

    if (!matched.length) {
      mojiState.feedbackMsg = `Chữ 「${ch}」 tại hàng ${r + 1} cột ${c + 1} chưa tạo thành từ có nghĩa (≥ 2 ký tự). Thử ô khác hoặc dùng Gợi ý!`;
      mojiState.feedbackTone = "warn";
      window.kotobaSound?.playQuizOutcome?.(false, 0);
      renderMojipittanGame();
      return;
    }

    // Commit placement
    mojiState.board[r][c].char = ch;
    mojiState.board[r][c].fixed = false;
    const prevRackChar = mojiState.rackPool[mojiState.selectedRackIdx];

    const chainCount = matched.length;
    const addedKeys = [];
    let scoreDelta = 0;
    const pulseCells = new Set();

    matched.forEach((m) => {
      mojiState.foundKeySet.add(m.key);
      addedKeys.push(m.key);
      m.cells.forEach(([pr, pc]) => pulseCells.add(`${pr},${pc}`));
      const lenBonus = m.reading.length >= 4 ? 120 : m.reading.length === 3 ? 70 : 40;
      const chainMult = 1 + 0.5 * (chainCount - 1);
      scoreDelta += Math.round(lenBonus * chainMult);
      mojiState.wordsFound.unshift({
        key: m.key,
        reading: m.reading,
        word: m.word,
        meaningVi: m.meaningVi,
        level: m.level,
        hanViet: m.hanViet,
        chain: chainCount,
        fromUserDeck: Boolean(m.fromUserDeck)
      });
    });

    if (chainCount >= 2) mojiState.rensaHits++;

    for (let rr = 0; rr < mojiState.rows; rr++) {
      for (let cc = 0; cc < mojiState.cols; cc++) {
        mojiState.board[rr][cc].matchedPulse = pulseCells.has(`${rr},${cc}`);
      }
    }

    mojiState.score += scoreDelta;
    if (mojiState.score > mojiState.highScore) {
      mojiState.highScore = mojiState.score;
      try { localStorage.setItem("kotoba_moji_highscore_v1", String(mojiState.highScore)); } catch {}
    }

    const earnedXp = typeof addXp === "function" ? addXp(14 * chainCount, chainCount >= 2 ? "combo" : "correct") : 14 * chainCount;
    window.kotobaSound?.playQuizOutcome?.(true, gameState.combo || chainCount);

    // Reward coins for deck matches
    const deckMatch = matched.find((m) => m.entryId);
    if (deckMatch && typeof recordVocabReward === "function") {
      recordVocabReward({
        entryId: deckMatch.entryId,
        gameMode: "mojipittan",
        combo: chainCount,
        remainingSeconds: 0,
        usedHint: false,
        isRetry: false
      }).then((res) => {
        if (res?.awardedPoints > 0) gameState.sessionPoints += res.awardedPoints;
      });
    }

    mojiState.history.push({
      r,
      c,
      placedChar: ch,
      rackIdx: mojiState.selectedRackIdx,
      prevRackChar,
      addedKeys,
      wordsCountAdded: matched.length,
      rensaDelta: chainCount >= 2 ? 1 : 0,
      scoreDelta
    });

    replaceUsedRackTile(mojiState.selectedRackIdx);

    const previewNames = matched.slice(0, 3).map((m) => `${m.word} (${m.reading})`).join(" + ");
    if (chainCount >= 2) {
      mojiState.feedbackMsg = `🎉 ${chainCount}連鎖 (Rensa ×${chainCount})! Ghép được: ${previewNames} (+${scoreDelta} điểm, +${earnedXp} XP)`;
      mojiState.feedbackTone = "rensa";
    } else {
      mojiState.feedbackMsg = `Tuyệt! Tạo từ 「${previewNames}」 (+${scoreDelta} điểm, +${earnedXp} XP)`;
      mojiState.feedbackTone = "normal";
    }

    const progress = computeStageProgress();
    renderMojipittanGame();

    if (progress.done || openCellsRemaining() === 0) {
      mojiState.ended = true;
      stopMojipittanTimers();
      const stage = MOJI_STAGES[mojiState.stageIndex] || MOJI_STAGES[0];
      setTimeout(() => {
        if (typeof renderGameSummary === "function") {
          renderGameSummary({
            title: progress.done
              ? `Vượt màn "${stage.title}" trong ${mojiState.elapsedSec} giây!`
              : `Hết ô trống · Đã ghép ${mojiState.wordsFound.length} từ!`,
            correctCount: Math.max(progress.current, mojiState.wordsFound.length),
            totalCount: Math.max(progress.target, mojiState.wordsFound.length, 1),
            mistakes: [],
            note: `Tổng từ ghép được: ${mojiState.wordsFound.length} từ · Chuỗi 連鎖: ${mojiState.rensaHits} lần · Điểm bảng: ${mojiState.score}.`,
            replayHandler: () => {
              setupMojipittanGame();
              renderMojipittanGame();
            }
          });
        }
      }, 650);
    }
  }

  function undoMojipittanMove() {
    if (!mojiState.history.length || mojiState.ended) return;
    const step = mojiState.history.pop();
    mojiState.board[step.r][step.c].char = "";
    mojiState.board[step.r][step.c].matchedPulse = false;
    mojiState.rackPool[step.rackIdx] = step.prevRackChar;
    mojiState.selectedRackIdx = step.rackIdx;
    mojiState.rackPage = Math.floor(step.rackIdx / 9);
    step.addedKeys.forEach((k) => mojiState.foundKeySet.delete(k));
    mojiState.wordsFound.splice(0, step.wordsCountAdded);
    mojiState.rensaHits = Math.max(0, mojiState.rensaHits - step.rensaDelta);
    mojiState.score = Math.max(0, mojiState.score - step.scoreDelta);
    mojiState.hintCell = null;
    mojiState.feedbackMsg = `一手戻す: Đã lùi lại 1 nước tại hàng ${step.r + 1}, cột ${step.c + 1}.`;
    mojiState.feedbackTone = "normal";
    renderMojipittanGame();
  }

  function showMojipittanHint() {
    const hints = findValidBoardHints(24);
    if (!hints.length) {
      mojiState.feedbackMsg = "Chưa tìm thấy nước đi khớp ngay từ khay hiện tại — thử bấm Đổi khay (ページ送り) để lấy chữ mới!";
      mojiState.feedbackTone = "warn";
      renderMojipittanGame();
      return;
    }
    // Prefer a character already on user's current rack
    let chosen = hints.find((h) => mojiState.rackPool.includes(h.char));
    if (!chosen) {
      chosen = hints[0];
      mojiState.rackPool[mojiState.selectedRackIdx] = chosen.char;
    } else {
      const idx = mojiState.rackPool.indexOf(chosen.char);
      mojiState.selectedRackIdx = idx;
      mojiState.rackPage = Math.floor(idx / 9);
    }
    mojiState.hintCell = { r: chosen.r, c: chosen.c };
    mojiState.feedbackMsg = `Gợi ý: đặt 「${chosen.char}」 vào hàng ${chosen.r + 1}, cột ${chosen.c + 1} để tạo 「${chosen.meta.word} (${chosen.meta.reading})」 — ${chosen.meta.meaningVi}`;
    mojiState.feedbackTone = "normal";
    renderMojipittanGame();
  }

  async function enrichMojipittanWordFromDictionary(readingKey, queryWord) {
    const q = String(queryWord || readingKey || "").trim();
    if (!q) return;
    try {
      const res = await api(`/api/dictionary?word=${encodeURIComponent(q)}&quick=false`, {
        background: true,
        timeoutMs: 9000
      });
      if (!res || !res.found) return;
      const meaning = String(res.meaningVi || res.meaning || "").trim();
      if (!meaning) return;
      const hv = res.hanViet && res.hanViet !== "—" ? String(res.hanViet) : "";
      const dictWord = String(res.word || q);
      let lv = 0;
      if (Array.isArray(res.jlpt)) {
        for (const tag of res.jlpt) {
          const m = String(tag || "").match(/n([1-5])/i);
          if (m) { lv = Number(m[1]); break; }
        }
      }
      const existing = mojiState.dictMap.get(readingKey);
      if (existing) {
        existing.meaningVi = meaning;
        existing.word = dictWord;
        if (hv) existing.hanViet = hv;
        if (lv && !existing.level) existing.level = lv;
      }
      let updated = false;
      mojiState.wordsFound.forEach((w) => {
        if (w.reading === readingKey) {
          w.meaningVi = meaning;
          w.word = dictWord;
          if (hv) w.hanViet = hv;
          if (lv && !w.level) w.level = lv;
          updated = true;
        }
      });
      if (updated) renderMojipittanGame();
    } catch {
      // ignore dictionary fallback errors cleanly
    }
  }

  async function saveMojipittanWordToBook(reading, button) {
    const meta = mojiState.dictMap.get(reading);
    if (!meta || !state.authenticated) return;
    const setName = resolveMojiSaveBookName();
    await withButtonLoading(button, "Đang lưu…", async () => {
      try {
        await api("/api/vocabulary", {
          method: "POST",
          body: JSON.stringify({
            setName,
            japanese: meta.word || meta.reading,
            reading: meta.reading,
            hanViet: meta.hanViet || "",
            vietnamese: meta.meaningVi || "",
            example: ""
          })
        });
        mojiState.savedReadings.add(meta.reading);
        mojiState.savedBookKeys.add(`${setName}::${meta.reading}`);
        await loadVocabulary?.(true, { background: true });
        syncMojipittanBooks();
        renderMojipittanGame();
        toast(`Đã lưu “${meta.word}” vào sổ “${setName}”.`, "success", 2400);
      } catch (err) {
        if (String(err.message || "").includes("đã có trong sổ")) {
          mojiState.savedReadings.add(meta.reading);
          mojiState.savedBookKeys.add(`${setName}::${meta.reading}`);
          renderMojipittanGame();
          toast("Từ này đã có sẵn trong sổ từ của bạn.", "info", 2200);
        } else {
          toast(err.message || "Không lưu được từ này.", "error");
        }
      }
    });
  }

  function renderMojipittanGame() {
    syncMojipittanBooks();
    syncMojipittanGuide();
    const stage = MOJI_STAGES[mojiState.stageIndex] || MOJI_STAGES[0];
    const progress = computeStageProgress();

    const timerText = `${mojiState.elapsedSec}s`;
    if (typeof updateGameHud === "function") {
      updateGameHud(`${progress.current} / ${progress.target}`, timerText, progress.target ? Math.min(1, progress.current / progress.target) : 0);
    }

    if ($("#moji-score-val")) $("#moji-score-val").textContent = String(mojiState.score).padStart(6, "0");
    if ($("#moji-high-val")) $("#moji-high-val").textContent = String(mojiState.highScore).padStart(6, "0");
    if ($("#moji-timer-val")) $("#moji-timer-val").textContent = timerText;
    if ($("#moji-chain-val")) $("#moji-chain-val").textContent = String(mojiState.rensaHits);
    if ($("#moji-mission-text")) $("#moji-mission-text").textContent = `${stage.conditionText} · ${stage.conditionSub}`;
    if ($("#moji-mission-progress")) $("#moji-mission-progress").textContent = `${progress.current} / ${progress.target}`;
    if ($("#moji-undo-btn")) $("#moji-undo-btn").disabled = mojiState.history.length === 0 || mojiState.ended;

    const fb = $("#moji-feedback");
    if (fb) {
      fb.textContent = mojiState.feedbackMsg;
      fb.className = `moji-feedback-banner ${mojiState.feedbackTone === "warn" ? "is-warn" : mojiState.feedbackTone === "rensa" ? "is-rensa" : ""}`;
    }

    // Left rack (9 visible tiles per page)
    const rackEl = $("#moji-rack-tiles");
    if (rackEl) {
      const start = mojiState.rackPage * 9;
      const slice = mojiState.rackPool.slice(start, start + 9);
      rackEl.innerHTML = slice.map((ch, idx) => {
        const absIdx = start + idx;
        const selected = absIdx === mojiState.selectedRackIdx;
        return `<button type="button" class="moji-rack-tile ${selected ? "is-selected" : ""}" data-moji-rack-idx="${absIdx}" aria-pressed="${selected}">${escapeHtml(ch)}</button>`;
      }).join("");
    }
    if ($("#moji-rack-page-label")) {
      $("#moji-rack-page-label").textContent = `Trang ${mojiState.rackPage + 1} / 3`;
    }

    // Center grid board
    const gridEl = $("#moji-grid");
    if (gridEl) {
      gridEl.style.gridTemplateColumns = `repeat(${mojiState.cols}, minmax(0, 1fr))`;
      const cellsHtml = [];
      for (let r = 0; r < mojiState.rows; r++) {
        for (let c = 0; c < mojiState.cols; c++) {
          const cell = mojiState.board[r][c];
          if (cell.wall) {
            cellsHtml.push(`<div class="moji-cell is-wall" aria-hidden="true"></div>`);
          } else if (cell.char) {
            const cls = `${cell.fixed ? "is-fixed" : "is-placed"} ${cell.matchedPulse ? "is-just-matched" : ""}`;
            cellsHtml.push(`<div class="moji-cell ${cls}" lang="ja">${escapeHtml(cell.char)}</div>`);
          } else {
            const isHint = mojiState.hintCell && mojiState.hintCell.r === r && mojiState.hintCell.c === c;
            const hintStyle = isHint ? ` style="border-color:#dc2626;box-shadow:0 0 0 3px rgba(220,38,38,.28)"` : "";
            cellsHtml.push(`<button type="button" class="moji-cell is-open is-tint-${cell.tint || 1}" data-moji-r="${r}" data-moji-c="${c}"${hintStyle} aria-label="Ô hàng ${r + 1} cột ${c + 1}"></button>`);
          }
        }
      }
      gridEl.innerHTML = cellsHtml.join("");
    }

    // Discovered words sidebar
    const wordsEl = $("#moji-discovered-list");
    const targetSaveBook = resolveMojiSaveBookName();
    if (wordsEl) {
      if (!mojiState.wordsFound.length) {
        wordsEl.innerHTML = `<p class="book-list-empty" style="font-size:12.5px">Chưa có từ nào được tạo trong ván này. Hãy nối chữ ngang hoặc dọc cạnh các ô màu xanh!</p>`;
      } else {
        wordsEl.innerHTML = mojiState.wordsFound.slice(0, 25).map((w) => {
          const meta = mojiState.dictMap.get(w.reading);
          const alreadyInDeck = mojiState.savedBookKeys.has(`${targetSaveBook}::${w.reading}`)
            || Boolean(meta?.bookSetNames?.has(targetSaveBook));
          return `
            <article class="moji-word-card">
              <div class="moji-word-top">
                <strong lang="ja">${escapeHtml(w.word)}${w.word !== w.reading ? ` <small style="font-weight:600;color:var(--muted, #4b5563)">(${escapeHtml(w.reading)})</small>` : ""}</strong>
                ${w.level ? `<span class="learn-opt-explain-hv">N${w.level}</span>` : ""}
              </div>
              <div class="moji-word-meta">
                ${w.hanViet ? `<span>${escapeHtml(w.hanViet)}</span>` : ""}
                ${w.chain >= 2 ? `<span style="color:var(--coin-text, #b45309);font-weight:800">${w.chain}連鎖</span>` : ""}
              </div>
              <div style="font-size:12.5px;color:var(--ink, #1f2937)">${escapeHtml(w.meaningVi || "Từ tiếng Nhật hợp lệ")}</div>
              <div class="moji-word-actions">
                <button type="button" data-moji-speak="${escapeHtml(w.word || w.reading)}">Nghe</button>
                <button type="button" class="${alreadyInDeck ? "is-saved" : ""}" data-moji-save-word="${escapeHtml(w.reading)}" ${alreadyInDeck ? "disabled" : ""}>${alreadyInDeck ? `✓ Đã có ở ${escapeHtml(targetSaveBook)}` : `＋ Lưu vào sổ`}</button>
              </div>
            </article>`;
        }).join("");
      }
    }
  }

  function bindMojipittanEvents() {
    if (mojiState.bound) return;
    mojiState.bound = true;

    const stageSelect = $("#moji-stage-select");
    if (stageSelect && !stageSelect.options.length) {
      stageSelect.innerHTML = MOJI_STAGES.map((st, idx) =>
        `<option value="${idx}">${escapeHtml(st.title)}</option>`
      ).join("");
    }
    syncMojipittanBooks();
    syncMojipittanGuide();

    const toggleGuide = (hide) => {
      mojiState.guideHidden = Boolean(hide);
      try { localStorage.setItem(MOJI_GUIDE_STORAGE_KEY, mojiState.guideHidden ? "1" : "0"); } catch {}
      syncMojipittanGuide();
    };
    $("#moji-guide-toggle")?.addEventListener("click", () => toggleGuide(!mojiState.guideHidden));
    $("#moji-guide-close")?.addEventListener("click", () => toggleGuide(true));

    $("#moji-save-book-select")?.addEventListener("change", (e) => {
      mojiState.saveBookName = String(e.target.value || "").trim();
      renderMojipittanGame();
    });

    $("#moji-stage-select")?.addEventListener("change", (e) => {
      mojiState.stageIndex = Math.max(0, Number(e.target.value) || 0);
      setupMojipittanGame();
      renderMojipittanGame();
    });

    $("#moji-source-select")?.addEventListener("change", (e) => {
      mojiState.sourceFilter = e.target.value || "ALL";
      mojiState.rackPool = buildSmartRackPool();
      mojiState.feedbackMsg = `Đã lọc kho chữ ưu tiên: ${e.target.selectedOptions?.[0]?.textContent || mojiState.sourceFilter}.`;
      mojiState.feedbackTone = "normal";
      renderMojipittanGame();
    });

    $("#moji-rack-tiles")?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-moji-rack-idx]");
      if (!btn) return;
      mojiState.selectedRackIdx = Number(btn.dataset.mojiRackIdx) || 0;
      renderMojipittanGame();
    });

    $("#moji-rack-prev")?.addEventListener("click", () => {
      mojiState.rackPage = (mojiState.rackPage + 2) % 3;
      mojiState.selectedRackIdx = mojiState.rackPage * 9;
      renderMojipittanGame();
    });

    $("#moji-rack-next")?.addEventListener("click", () => {
      mojiState.rackPage = (mojiState.rackPage + 1) % 3;
      mojiState.selectedRackIdx = mojiState.rackPage * 9;
      renderMojipittanGame();
    });

    $("#moji-grid")?.addEventListener("click", (e) => {
      const cell = e.target.closest("[data-moji-r]");
      if (!cell) return;
      handleMojipittanCellClick(Number(cell.dataset.mojiR), Number(cell.dataset.mojiC));
    });

    $("#moji-undo-btn")?.addEventListener("click", undoMojipittanMove);
    $("#moji-hint-btn")?.addEventListener("click", showMojipittanHint);
    $("#moji-restart-btn")?.addEventListener("click", () => {
      setupMojipittanGame();
      renderMojipittanGame();
    });
    $("#moji-fullscreen-btn")?.addEventListener("click", () => {
      if (typeof toggleGameFullscreen === "function") toggleGameFullscreen("#moji-shell");
    });

    $("#moji-discovered-list")?.addEventListener("click", (e) => {
      const speakBtn = e.target.closest("[data-moji-speak]");
      if (speakBtn) {
        if (typeof window.kotobaSpeakWithRate === "function") {
          window.kotobaSpeakWithRate(speakBtn.dataset.mojiSpeak, 0.95);
        } else if (typeof speakJapaneseText === "function") {
          speakJapaneseText(speakBtn.dataset.mojiSpeak);
        }
        return;
      }
      const saveBtn = e.target.closest("[data-moji-save-word]");
      if (saveBtn) {
        saveMojipittanWordToBook(saveBtn.dataset.mojiSaveWord, saveBtn);
      }
    });
  }

  window.preloadMojipittanDictionary = () => ensureMojipittanDictLoaded().catch(() => {});
  window.syncMojipittanBooks = syncMojipittanBooks;
  window.setupMojipittanGame = setupMojipittanGame;
  window.renderMojipittanGame = renderMojipittanGame;
  window.bindMojipittanEvents = bindMojipittanEvents;
  window.stopMojipittanTimers = stopMojipittanTimers;
})();
