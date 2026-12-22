const SRS_STORAGE_KEY = "kotoba_vocab_srs_v1";

const gameState = {
  mode: "meteor-defense",
  strategy: "smart",
  soundEnabled: true,
  audioCtx: null,
  xp: 0,
  sessionPoints: 0,
  combo: 0,
  bestCombo: 0,
  speedTimerId: null,
  speedRemainingMs: 12000,
  speedMaxMs: 12000,
  matchTimerId: null,
  matchElapsedSec: 0,
  matchRoundIndex: 0,
  matchRounds: [],
  matchCards: [],
  matchSelectedId: null,
  matchMatchedCount: 0,
  matchMoves: 0,
  matchErrors: 0,
  matchMistakes: [],
  matchLocked: false,
  typingEntries: [],
  typingIndex: 0,
  typingMode: "reading",
  typingHintCount: 0,
  typingCorrect: 0,
  typingMistakes: [],
  scrambleEntries: [],
  scrambleIndex: 0,
  scrambleTargetTokens: [],
  scrambleBank: [],
  scramblePicked: [],
  scrambleCorrect: 0,
  scrambleMistakes: [],
  scrambleCompleted: false,
  scrambleUsedHint: false,

  // Bắn Cá Tiếng Nhật (Ocean Arcade Cannon) state
  meteorRafId: null,
  meteorLastTs: 0,
  meteorPaused: false,
  meteorPlayStyle: "burst", // burst | radial
  meteorAnswerMode: "romaji", // romaji | kana
  meteorSpeedMode: "normal",
  meteorShowRomaji: false,
  meteorCannonLevel: 2, // 1..4 visual power tier
  meteorHp: 100,
  meteorMaxHp: 100,
  meteorUltCharge: 0,
  meteorWave: 1,
  meteorQueue: [],
  meteorWeakQueue: [],
  meteorActiveRocks: [],
  meteorSpawnCooldown: 0,
  meteorTotalTarget: 0,
  meteorDestroyed: 0,
  meteorCorrectCount: 0,
  meteorMistakes: [],
  meteorRockSeq: 1,
  meteorEnded: false,
  meteorLockedRockId: null,
  meteorTypedBuffer: "",
  meteorShotAlt: 0,
  meteorComposing: false,
  meteorSpeciesSeq: 0,

  // Samurai Boss RPG state
  bossList: [
    { name: "Oni Hán Tự", icon: "👹", title: "Thủ vệ cổng địa ngục" },
    { name: "Tengu Tốc Độ", icon: "👺", title: "Yêu quái gió núi" },
    { name: "Kitsune Ảo Ảnh", icon: "🦊", title: "Cáo chín đuôi" },
    { name: "Ryu Bóng Đêm", icon: "🐉", title: "Hắc Long Kanji" }
  ],
  bossIndex: 0,
  bossHeroHp: 100,
  bossHeroMaxHp: 100,
  bossEnemyHp: 120,
  bossEnemyMaxHp: 120,
  bossFury: 0,
  bossShieldActive: false,
  bossDoubleActive: false,
  bossQueue: [],
  bossCurrentEntry: null,
  bossOptions: [],
  bossAnswered: false,
  bossCorrectCount: 0,
  bossTotalAsked: 0,
  bossMistakes: [],

  // Audio Blitz state
  audioEntries: [],
  audioIndex: 0,
  audioRate: 1,
  audioOptions: [],
  audioAnswered: false,
  audioCorrectCount: 0,
  audioMistakes: [],

  // Memory Palace 3D state
  memoryRounds: [],
  memoryRoundIndex: 0,
  memoryCards: [],
  memoryPhase: "memorize",
  memoryPeekTimer: null,
  memoryFirstId: null,
  memoryLocked: false,
  memoryMatchedCount: 0,
  memoryFever: 0,
  memoryErrors: 0,
  memoryMistakes: []
};

/* ===== Leitner Spaced Repetition Memory Tracker ===== */
function loadSrsMap() {
  try {
    const raw = localStorage.getItem(SRS_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function saveSrsMap(map) {
  try {
    localStorage.setItem(SRS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

function getWordSrs(entryId) {
  const map = loadSrsMap();
  return map[String(entryId)] || { box: 1, seen: 0, misses: 0, lastAt: 0 };
}

function recordWordMemory(entryId, isCorrect) {
  if (!entryId) return;
  const map = loadSrsMap();
  const key = String(entryId);
  const curr = map[key] || { box: 1, seen: 0, misses: 0, lastAt: 0 };
  curr.seen = (curr.seen || 0) + 1;
  curr.lastAt = Date.now();
  if (isCorrect) {
    curr.box = Math.min(5, (curr.box || 1) + 1);
  } else {
    curr.box = 1;
    curr.misses = (curr.misses || 0) + 1;
  }
  map[key] = curr;
  saveSrsMap(map);
  updateSrsMasteryBar();
}

function prioritizeEntriesBySrs(entries) {
  if (gameState.strategy === "random") return shuffled(entries);
  const map = loadSrsMap();
  const scoreEntry = (entry) => {
    const s = map[String(entry.id)] || { box: 1, misses: 0, lastAt: 0 };
    const status = (entry.masteryStatus || "UNLEARNED").toUpperCase();
    const masteryWeight = status === "UNLEARNED" ? 120 : status === "PARTIAL" ? 60 : 10;
    return masteryWeight + (6 - (s.box || 1)) * 6 + Math.min(20, (s.misses || 0) * 4) + Math.random() * 8;
  };

  const unlearned = [];
  const partial = [];
  const mastered = [];
  entries.forEach((entry) => {
    const status = (entry.masteryStatus || "UNLEARNED").toUpperCase();
    if (status === "MASTERED") mastered.push(entry);
    else if (status === "PARTIAL") partial.push(entry);
    else unlearned.push(entry);
  });

  const nonMastered = [...unlearned, ...partial].sort((a, b) => scoreEntry(b) - scoreEntry(a));
  const sortedMastered = [...mastered].sort((a, b) => scoreEntry(b) - scoreEntry(a));

  // Reduce mastered word appearance frequency (~35% sample) when enough active words remain
  if (nonMastered.length >= 4 && sortedMastered.length > 0) {
    const sampleSize = Math.max(1, Math.ceil(sortedMastered.length * 0.35));
    return [...nonMastered, ...sortedMastered.slice(0, sampleSize)];
  }
  return [...nonMastered, ...sortedMastered];
}

function updateSrsMasteryBar() {
  const statsEl = $("#game-srs-stats");
  if (!statsEl) return;
  const entries = studyVocabulary();
  let unlearned = 0;
  let partial = 0;
  let mastered = 0;
  entries.forEach((entry) => {
    const status = (entry.masteryStatus || "UNLEARNED").toUpperCase();
    if (status === "MASTERED") mastered++;
    else if (status === "PARTIAL") partial++;
    else unlearned++;
  });
  const total = entries.length;
  const pct = total ? Math.round(((mastered * 100) + (partial * 50)) / total) : 0;
  statsEl.innerHTML = `
    <span class="srs-pill is-weak">🔴 Chưa thuộc: <b>${unlearned}</b></span>
    <span class="srs-pill is-learning">🟡 Sơ sơ: <b>${partial}</b></span>
    <span class="srs-pill is-mastered">🟢 Thuộc (+50% điểm): <b>${mastered}</b></span>
    <span class="srs-pill">📊 Thuộc sổ: <b>${pct}%</b></span>`;
}

function bindVocabGameEvents() {
  document.querySelectorAll("[data-game-mode]").forEach((button) => {
    button.addEventListener("click", () => switchGameMode(button.dataset.gameMode));
  });

  $("#game-study-strategy")?.addEventListener("change", (event) => {
    gameState.strategy = event.target.value;
    resetQuiz();
    renderQuiz();
  });

  const soundButton = $("#game-sound-toggle");
  if (soundButton) {
    soundButton.addEventListener("click", () => {
      gameState.soundEnabled = !gameState.soundEnabled;
      soundButton.setAttribute("aria-pressed", String(gameState.soundEnabled));
      soundButton.classList.toggle("is-muted", !gameState.soundEnabled);
      soundButton.textContent = gameState.soundEnabled ? "🔊 Âm thanh: Bật" : "🔇 Âm thanh: Tắt";
      if (gameState.soundEnabled) playGameTone("click");
    });
  }

  // Existing games
  $("#match-restart")?.addEventListener("click", () => startMatchRound(gameState.matchRoundIndex));
  $("#match-grid")?.addEventListener("click", handleMatchCardClick);

  $("#typing-answer-mode")?.addEventListener("change", (event) => {
    gameState.typingMode = event.target.value;
    setupTypingGame();
    renderTypingGame();
  });
  $("#typing-form")?.addEventListener("submit", submitTypingAnswer);
  $("#typing-hint-btn")?.addEventListener("click", revealTypingHint);
  $("#typing-skip")?.addEventListener("click", skipTypingWord);

  $("#scramble-bank")?.addEventListener("click", pickScrambleTile);
  $("#scramble-slots")?.addEventListener("click", unpickScrambleSlot);
  $("#scramble-clear")?.addEventListener("click", clearScrambleSelection);
  $("#scramble-hint")?.addEventListener("click", hintScrambleNext);
  $("#scramble-check")?.addEventListener("click", checkScrambleAnswer);

  // New Game 1: Bắn Cá Tiếng Nhật (NO Fire button — global live keystroke listener!)
  $("#meteor-play-style")?.addEventListener("change", (event) => {
    gameState.meteorPlayStyle = event.target.value;
    resetQuiz();
    renderQuiz();
  });
  $("#meteor-answer-mode")?.addEventListener("change", (event) => {
    gameState.meteorAnswerMode = event.target.value;
    resetQuiz();
    renderQuiz();
  });
  $("#meteor-speed-mode")?.addEventListener("change", (event) => {
    gameState.meteorSpeedMode = event.target.value;
  });
  $("#meteor-romaji-toggle")?.addEventListener("click", () => {
    gameState.meteorShowRomaji = !gameState.meteorShowRomaji;
    syncMeteorRomajiToggleBtn();
    $("#meteor-arena")?.classList.toggle("hide-romaji", !gameState.meteorShowRomaji);
  });
  $("#meteor-fullscreen-btn")?.addEventListener("click", () => toggleGameFullscreen("#game-stage-meteor", "#meteor-fullscreen-btn"));
  $("#boss-fullscreen-btn")?.addEventListener("click", () => toggleGameFullscreen("#boss-duel-shell", "#boss-fullscreen-btn"));
  $("#boss-restart-btn")?.addEventListener("click", () => {
    resetQuiz();
    renderQuiz();
  });
  document.addEventListener("fullscreenchange", syncFullscreenButtons);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      document.querySelectorAll(".is-game-fullscreen").forEach((el) => el.classList.remove("is-game-fullscreen"));
      syncFullscreenButtons();
    }
  });
  $("#meteor-pause-btn")?.addEventListener("click", toggleMeteorPause);
  $("#meteor-restart-btn")?.addEventListener("click", () => {
    resetQuiz();
    renderQuiz();
  });
  $("#meteor-ult-btn")?.addEventListener("click", triggerMeteorUltimate);
  $("#meteor-hint-btn")?.addEventListener("click", showMeteorHint);
  $("#banca-power-minus")?.addEventListener("click", () => adjustCannonLevel(-1));
  $("#banca-power-plus")?.addEventListener("click", () => adjustCannonLevel(1));

  // Click anywhere on ocean stage to focus hidden IME input (great for mobile & Japanese IME)
  $("#meteor-arena")?.addEventListener("click", (event) => {
    if (event.target.closest("button, select, input")) return;
    const rockEl = event.target.closest("[data-rock-id]");
    if (rockEl) {
      const rock = gameState.meteorActiveRocks.find((r) => String(r.id) === rockEl.dataset.rockId);
      if (rock) {
        lockOntoMeteorRock(rock, true);
        if (typeof speakJapaneseText === "function" && rock.entry?.japanese) {
          speakJapaneseText(rock.entry.japanese);
        }
      }
    }
    $("#meteor-input")?.focus({ preventScroll: true });
  });

  // Hidden IME sink input for mobile keyboards & native Japanese IME (しょうがない / 仕方ない)
  const meteorInput = $("#meteor-input");
  meteorInput?.addEventListener("compositionstart", () => {
    gameState.meteorComposing = true;
  });
  meteorInput?.addEventListener("compositionupdate", (event) => {
    const val = event.data || meteorInput.value;
    if (/[\u3040-\u30ff\u4e00-\u9faf]/.test(val)) {
      handleBanCaInputValue(val, true);
    }
  });
  meteorInput?.addEventListener("compositionend", () => {
    gameState.meteorComposing = false;
    const val = meteorInput.value;
    if (/[\u3040-\u30ff\u4e00-\u9faf]/.test(val)) {
      handleBanCaInputValue(val, false);
    }
  });
  meteorInput?.addEventListener("input", () => {
    const val = meteorInput.value;
    if (gameState.meteorComposing) return;
    if (/[\u3040-\u30ff\u4e00-\u9faf]/.test(val)) {
      handleBanCaInputValue(val, false);
    } else if (/^[a-zA-Z'\-]+$/.test(val) && gameState.meteorAnswerMode === "romaji") {
      // Feed latest mobile soft-keyboard ASCII char(s) directly into Romaji shooter
      const last = val.slice(-1).toLowerCase();
      meteorInput.value = "";
      handleBanCaRomajiChar(last);
    }
  });

  // Direct global keystroke listener: NO need to press any Fire button!
  document.addEventListener("keydown", handleBanCaGlobalKeydown);

  // New Game 2: Boss Battle
  $("#boss-options")?.addEventListener("click", handleBossAnswer);
  document.querySelectorAll("[data-boss-skill]").forEach((btn) => {
    btn.addEventListener("click", () => activateBossSkill(btn.dataset.bossSkill));
  });

  // New Game 3: Audio Blitz
  $("#audio-play-btn")?.addEventListener("click", playCurrentAudioWord);
  $("#audio-shadow-btn")?.addEventListener("click", playCurrentAudioWord);
  document.querySelectorAll("[data-audio-rate]").forEach((btn) => {
    btn.addEventListener("click", () => {
      gameState.audioRate = Number(btn.dataset.audioRate) || 1;
      document.querySelectorAll("[data-audio-rate]").forEach((b) => b.classList.toggle("is-active", b === btn));
      playCurrentAudioWord();
    });
  });
  $("#audio-options")?.addEventListener("click", handleAudioOptionClick);
  $("#audio-next-btn")?.addEventListener("click", () => {
    gameState.audioIndex++;
    renderAudioBlitz();
  });

  // New Game 4: Memory Palace 3D
  $("#memory-grid")?.addEventListener("click", handleMemoryCardClick);
  $("#memory-restart-btn")?.addEventListener("click", () => startMemoryRound(gameState.memoryRoundIndex));
  $("#memory-peek-btn")?.addEventListener("click", triggerMemoryPeek);

  document.querySelectorAll("[data-vocab-tab], [data-vocab-back]").forEach((button) => {
    button.addEventListener("click", () => {
      if (state.vocabTab !== "quiz") stopAllGameTimers();
    });
  });

  document.addEventListener("keydown", (event) => {
    if (state.vocabTab !== "quiz" || gameState.mode !== "speed-quiz") return;
    if ($("#view-vocabulary")?.hidden || !$("#view-vocabulary")?.classList.contains("active")) return;
    if (event.target.matches("input, textarea, select")) return;
    if (["1", "2", "3", "4"].includes(event.key)) {
      const optionButton = $("#quiz-options")?.querySelector(`[data-option="${Number(event.key) - 1}"]`);
      if (optionButton && !optionButton.disabled) optionButton.click();
    } else if (event.key === "Enter" && !$("#quiz-next")?.disabled) {
      $("#quiz-next").click();
    }
  });
}

function playGameTone(type) {
  if (!gameState.soundEnabled) return;
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return;
  try {
    if (!gameState.audioCtx) gameState.audioCtx = new AudioContextClass();
    if (gameState.audioCtx.state === "suspended") gameState.audioCtx.resume();
    const ctx = gameState.audioCtx;
    const now = ctx.currentTime;

    const scheduleNote = (freq, startOffset, duration, wave = "sine", gainLevel = 0.08, endFreq = null) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = wave;
      osc.frequency.setValueAtTime(freq, now + startOffset);
      if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, now + startOffset + duration);
      gain.gain.setValueAtTime(0.001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(gainLevel, now + startOffset + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + startOffset + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration + 0.02);
    };

    if (type === "correct") {
      scheduleNote(523.25, 0, 0.12, "triangle", 0.09);
      scheduleNote(659.25, 0.07, 0.16, "triangle", 0.09);
    } else if (type === "combo") {
      scheduleNote(587.33, 0, 0.11, "triangle", 0.09);
      scheduleNote(783.99, 0.07, 0.13, "triangle", 0.09);
      scheduleNote(987.77, 0.14, 0.18, "triangle", 0.08);
    } else if (type === "laser") {
      scheduleNote(980, 0, 0.1, "sawtooth", 0.055, 290);
      scheduleNote(1420, 0.02, 0.08, "triangle", 0.045, 720);
    } else if (type === "plasma") {
      scheduleNote(760 + Math.random() * 140, 0, 0.065, "triangle", 0.05, 1180);
      scheduleNote(320, 0.01, 0.05, "sine", 0.035, 180);
    } else if (type === "finisher") {
      scheduleNote(1220, 0, 0.14, "sawtooth", 0.055, 220);
      scheduleNote(190, 0.02, 0.22, "square", 0.065, 58);
      scheduleNote(880, 0.06, 0.14, "triangle", 0.075, 1320);
      scheduleNote(1174, 0.14, 0.18, "sine", 0.06);
    } else if (type === "lock") {
      scheduleNote(660, 0, 0.045, "sine", 0.035, 920);
    } else if (type === "explode") {
      scheduleNote(190, 0, 0.16, "square", 0.06, 65);
      scheduleNote(740, 0.03, 0.12, "triangle", 0.07);
    } else if (type === "hit") {
      scheduleNote(140, 0, 0.22, "sawtooth", 0.08, 55);
    } else if (type === "slash") {
      scheduleNote(680, 0, 0.09, "triangle", 0.07, 240);
      scheduleNote(1020, 0.05, 0.12, "sine", 0.07);
    } else if (type === "ultimate") {
      scheduleNote(523.25, 0, 0.16, "triangle", 0.09);
      scheduleNote(783.99, 0.08, 0.18, "triangle", 0.09);
      scheduleNote(1046.5, 0.16, 0.28, "triangle", 0.1);
    } else if (type === "flip") {
      scheduleNote(420, 0, 0.06, "sine", 0.04, 560);
    } else if (type === "wrong") {
      scheduleNote(210, 0, 0.16, "sawtooth", 0.05);
      scheduleNote(175, 0.09, 0.18, "sawtooth", 0.045);
    } else if (type === "victory") {
      scheduleNote(523.25, 0, 0.14, "triangle", 0.09);
      scheduleNote(659.25, 0.1, 0.14, "triangle", 0.09);
      scheduleNote(783.99, 0.2, 0.16, "triangle", 0.09);
      scheduleNote(1046.5, 0.32, 0.32, "triangle", 0.1);
    } else {
      scheduleNote(440, 0, 0.06, "sine", 0.04);
    }
  } catch {
    // Ignore audio context errors when browser blocks autoplay
  }
}

function launchGameConfetti() {
  const layer = $("#game-confetti");
  if (!layer || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  layer.innerHTML = "";
  const colors = ["#6159b6", "#e6a956", "#45a16e", "#e46c7a", "#7f77d9"];
  for (let i = 0; i < 28; i++) {
    const piece = document.createElement("span");
    piece.className = "confetti-piece";
    piece.style.left = `${Math.random() * 98}%`;
    piece.style.background = colors[i % colors.length];
    piece.style.animationDelay = `${(Math.random() * 0.45).toFixed(2)}s`;
    layer.appendChild(piece);
  }
  setTimeout(() => {
    if (layer) layer.innerHTML = "";
  }, 2100);
}

function stopAllGameTimers() {
  clearInterval(gameState.speedTimerId);
  clearInterval(gameState.matchTimerId);
  clearTimeout(gameState.memoryPeekTimer);
  if (gameState.meteorRafId) {
    cancelAnimationFrame(gameState.meteorRafId);
    gameState.meteorRafId = null;
  }
  gameState.speedTimerId = null;
  gameState.matchTimerId = null;
  gameState.memoryPeekTimer = null;
}

function updateGameHud(progressText, timerText, timerRatio = 1) {
  $("#game-score").textContent = `${gameState.xp} XP`;
  const comboEl = $("#game-combo");
  const multiplier = Math.min(5, Math.max(1, Math.floor(gameState.combo / 2) + 1));
  comboEl.textContent = `🔥 ×${multiplier}${gameState.combo >= 2 ? ` (${gameState.combo})` : ""}`;
  comboEl.classList.toggle("is-hot", gameState.combo >= 2);
  $("#quiz-progress").textContent = progressText;
  $("#game-timer-text").textContent = timerText;
  const bar = $("#game-timer-bar");
  const clamped = Math.max(0, Math.min(1, timerRatio));
  bar.style.width = `${Math.round(clamped * 100)}%`;
  bar.classList.toggle("is-warning", clamped > 0 && clamped <= 0.3);
}

function addXp(basePoints, soundType = null) {
  gameState.combo++;
  gameState.bestCombo = Math.max(gameState.bestCombo, gameState.combo);
  const multiplier = Math.min(5, Math.floor(gameState.combo / 2) + 1);
  const earned = basePoints * multiplier;
  gameState.xp += earned;
  playGameTone(soundType || (gameState.combo >= 3 ? "combo" : "correct"));
  return earned;
}

function breakCombo(soundType = "wrong") {
  gameState.combo = 0;
  playGameTone(soundType);
}

function switchGameMode(mode) {
  gameState.mode = mode;
  document.querySelectorAll("[data-game-mode]").forEach((btn) => {
    const active = btn.dataset.gameMode === mode;
    btn.classList.toggle("is-active", active);
    const cta = btn.querySelector(".game-play-cta");
    if (cta) cta.textContent = active ? "▶ ĐANG CHƠI" : "PLAY ▶";
  });
  resetQuiz();
  renderQuiz();
}

function showActiveGameStage() {
  const stages = {
    "meteor-defense": "#game-stage-meteor",
    "boss-battle": "#game-stage-boss",
    "audio-blitz": "#game-stage-audio",
    "memory-palace": "#game-stage-memory",
    "speed-quiz": "#game-stage-speed",
    "match-pairs": "#game-stage-match",
    "typing-sprint": "#game-stage-typing",
    "kana-scramble": "#game-stage-scramble"
  };
  Object.entries(stages).forEach(([key, selector]) => {
    const el = $(selector);
    if (el) el.hidden = key !== gameState.mode;
  });
  $("#quiz-summary").hidden = true;
}

function renderGameSummary({ title, correctCount, totalCount, mistakes, note, replayHandler }) {
  stopAllGameTimers();
  playGameTone("victory");
  launchGameConfetti();

  const accuracy = totalCount > 0 ? Math.min(100, Math.round((correctCount / totalCount) * 100)) : 100;
  const stars = accuracy >= 90 ? "★★★" : accuracy >= 65 ? "★★☆" : "★☆☆";
  const mistakeRows = mistakes.length
    ? `<ul class="quiz-review-list">${mistakes.map((entry) => `
        <li><strong lang="ja">${escapeHtml(entry.japanese)}</strong><span>${escapeHtml(entry.reading || "Chưa có cách đọc")} · ${escapeHtml(entry.vietnamese || "Chưa có nghĩa")}</span></li>
      `).join("")}</ul>`
    : `<p class="quiz-no-mistakes">Không có lỗi sai nào — trí nhớ siêu đỉnh!</p>`;

  [
    "#game-stage-meteor", "#game-stage-boss", "#game-stage-audio", "#game-stage-memory",
    "#game-stage-speed", "#game-stage-match", "#game-stage-typing", "#game-stage-scramble"
  ].forEach((sel) => {
    const el = $(sel);
    if (el) el.hidden = true;
  });

  const summary = $("#quiz-summary");
  summary.hidden = false;
  const streakDays = typeof window.kotobaCurrentStreakDays === "function" ? window.kotobaCurrentStreakDays() : 0;
  const inlineFlameHtml = (streakDays >= 2 && typeof window.kotobaFlameSvgMarkup === "function")
    ? `<div class="summary-streak-flame">${window.kotobaFlameSvgMarkup(streakDays, "md")}<div><strong>Chuỗi ${streakDays} ngày rực lửa!</strong><small>Giữ phong độ tuyệt vời cùng Kotoba</small></div></div>`
    : "";
  summary.innerHTML = `
    <div class="quiz-result-heading">
      <p class="eyebrow">TỔNG KẾT MINI-GAME</p>
      <div class="game-stars">${stars}</div>
      <h3>${escapeHtml(title)}</h3>
    </div>
    ${inlineFlameHtml}
    <div class="quiz-result-grid">
      <div class="quiz-result-stat is-correct"><span>Tổng điểm XP</span><strong>${gameState.xp}</strong><small>Combo cao nhất ×${Math.min(5, Math.floor(gameState.bestCombo / 2) + 1)}</small></div>
      <div class="quiz-result-stat is-correct"><span>Điểm đổi quà ván này</span><strong id="summary-reward-points">+${gameState.sessionPoints}</strong><small id="summary-reward-note">Đang tính thưởng hoàn thành…</small></div>
      <div class="quiz-result-stat ${accuracy >= 60 ? "is-correct" : "is-wrong"}"><span>Độ chính xác</span><strong>${accuracy}%</strong><small>${correctCount} / ${totalCount} mục</small></div>
    </div>
    <section class="quiz-attention"><h4>Từ nên ôn lại (đã đưa vào hàng đợi SRS)</h4>${mistakeRows}</section>
    <p class="quiz-retry-note">${escapeHtml(note)}</p>
    <div class="card-controls" style="margin-top:14px">
      <button type="button" class="button button-primary" id="game-replay-btn">↻ Chơi lại</button>
      <button type="button" class="button button-outline" id="game-switch-btn">🎮 Đổi chế độ khác</button>
      <button type="button" class="button button-outline" id="game-rewards-btn">🎁 Đổi quà ngay</button>
    </div>`;

  $("#game-replay-btn")?.addEventListener("click", replayHandler);
  $("#game-switch-btn")?.addEventListener("click", () => {
    const order = ["meteor-defense", "boss-battle", "audio-blitz", "memory-palace", "speed-quiz", "match-pairs", "typing-sprint", "kana-scramble"];
    const next = order[(order.indexOf(gameState.mode) + 1) % order.length];
    switchGameMode(next);
  });
  $("#game-rewards-btn")?.addEventListener("click", () => {
    if (typeof setVocabTab === "function") setVocabTab("rewards");
  });
  updateGameHud("Hoàn tất!", "0s", 1);

  const triggerCel = (bonusPts = 0) => {
    window.refreshDashboardStats?.({ triggerCelebration: true });
    if (typeof window.showQuizCompletionCelebration === "function") {
      window.showQuizCompletionCelebration({
        eyebrow: "HOÀN THÀNH TRÒ CHƠI",
        title,
        correctCount: Math.min(correctCount, totalCount),
        totalCount,
        xpEarned: gameState.xp,
        pointsEarned: gameState.sessionPoints + bonusPts,
        primaryLabel: "↻ Chơi lại",
        onPrimary: replayHandler,
        secondaryLabel: "Xem tổng kết"
      });
    }
  };

  if (typeof recordGameSessionBonus === "function") {
    recordGameSessionBonus({ gameMode: gameState.mode, correctCount: Math.min(correctCount, totalCount), totalCount }).then((res) => {
      const bonus = Number(res?.awardedPoints) || 0;
      if (res) {
        const totalSession = gameState.sessionPoints + bonus;
        const el = $("#summary-reward-points");
        const noteEl = $("#summary-reward-note");
        if (el) el.textContent = `+${totalSession}`;
        if (noteEl) {
          noteEl.textContent = bonus > 0
            ? `Gồm +${bonus} điểm thưởng độ chính xác · Ví: ${res.pointsBalance} điểm`
            : `Ví hiện tại: ${res.pointsBalance} điểm`;
        }
      }
      triggerCel(bonus);
    });
  } else {
    triggerCel(0);
  }
}

/* ===== Override / Extend vocabulary.js Quiz Hooks ===== */
const baseResetQuiz = typeof resetQuiz === "function" ? resetQuiz : null;

resetQuiz = function () {
  stopAllGameTimers();
  gameState.xp = 0;
  gameState.sessionPoints = 0;
  gameState.combo = 0;
  gameState.bestCombo = 0;
  gameState.scrambleUsedHint = false;
  if (baseResetQuiz) baseResetQuiz();

  const allEntries = studyVocabulary();
  const prioritized = prioritizeEntriesBySrs(allEntries);
  state.quizEntries = prioritized.filter((e) => e.vietnamese?.trim());
  updateSrsMasteryBar();

  if (gameState.mode === "meteor-defense") {
    setupMeteorGame(prioritized);
  } else if (gameState.mode === "boss-battle") {
    setupBossBattle(prioritized);
  } else if (gameState.mode === "audio-blitz") {
    setupAudioBlitz(prioritized);
  } else if (gameState.mode === "memory-palace") {
    setupMemoryPalace(prioritized);
  } else if (gameState.mode === "match-pairs") {
    setupMatchGame(prioritized);
  } else if (gameState.mode === "typing-sprint") {
    setupTypingGame();
  } else if (gameState.mode === "kana-scramble") {
    setupScrambleGame();
  }
};

const baseRenderQuiz = typeof renderQuiz === "function" ? renderQuiz : null;

renderQuiz = function () {
  stopAllGameTimers();
  updateSrsMasteryBar();
  if (state.vocabTab !== "quiz") return;

  showActiveGameStage();
  if (gameState.mode === "meteor-defense") {
    renderMeteorGame();
  } else if (gameState.mode === "boss-battle") {
    renderBossBattle();
  } else if (gameState.mode === "audio-blitz") {
    renderAudioBlitz();
  } else if (gameState.mode === "memory-palace") {
    renderMemoryPalace();
  } else if (gameState.mode === "speed-quiz") {
    renderSpeedQuiz();
  } else if (gameState.mode === "match-pairs") {
    renderMatchGame();
  } else if (gameState.mode === "typing-sprint") {
    renderTypingGame();
  } else if (gameState.mode === "kana-scramble") {
    renderScrambleGame();
  }
};

/* =====================================================================
   NEW GAME 1: BẮN CÁ TIẾNG NHẬT (Ocean Arcade Cannon + Per-Letter Shooting)
   - NO fire button needed: listens live to EVERY Japanese/Romaji keystroke!
   - Full Romaji (Hepburn + Kunrei + Wapuro) AND direct IME Kana/Kanji support
   - Every valid letter shoots a glowing bullet from the center golden cannon,
     drains target HP, flashes water-net ring & knocks target back!
   - Killing a target bursts golden coins into the flip-digit arcade counter
     and reveals the Vietnamese meaning right at that spot for exactly 3.0s!
   ===================================================================== */

const KANA_ROMAJI_DIGRAPHS = {
  "きゃ": ["kya", "kixya", "kilya"], "きゅ": ["kyu", "kixyu", "kilyu"], "きょ": ["kyo", "kixyo", "kilyo"],
  "しゃ": ["sha", "sya", "shixya", "sixya", "shilya", "silya"],
  "しゅ": ["shu", "syu", "shixyu", "sixyu", "shilyu", "silyu"],
  "しょ": ["sho", "syo", "shixyo", "sixyo", "shilyo", "silyo", "shiyo", "siyo"],
  "ちゃ": ["cha", "tya", "cya", "chixya", "tixya"],
  "ちゅ": ["chu", "tyu", "cyu", "chixyu", "tixyu"],
  "ちょ": ["cho", "tyo", "cyo", "chixyo", "tixyo"],
  "にゃ": ["nya"], "にゅ": ["nyu"], "にょ": ["nyo"],
  "ひゃ": ["hya"], "ひゅ": ["hyu"], "ひょ": ["hyo"],
  "みゃ": ["mya"], "みゅ": ["myu"], "みょ": ["myo"],
  "りゃ": ["rya"], "りゅ": ["ryu"], "りょ": ["ryo"],
  "ぎゃ": ["gya"], "ぎゅ": ["gyu"], "ぎょ": ["gyo"],
  "じゃ": ["ja", "zya", "jya", "jixya", "zixya"],
  "じゅ": ["ju", "zyu", "jyu", "jixyu", "zixyu"],
  "じょ": ["jo", "zyo", "jyo", "jixyo", "zixyo"],
  "ぢゃ": ["dya", "ja", "zya"], "ぢゅ": ["dyu", "ju", "zyu"], "ぢょ": ["dyo", "jo", "zyo"],
  "びゃ": ["bya"], "びゅ": ["byu"], "びょ": ["byo"],
  "ぴゃ": ["pya"], "ぴゅ": ["pyu"], "ぴょ": ["pyo"],
  "ふぁ": ["fa", "huxa", "fuxa"], "ふぃ": ["fi", "huxi", "fuxi"], "ふぇ": ["fe", "huxe", "fuxe"], "ふぉ": ["fo", "huxo", "fuxo"],
  "てぃ": ["ti", "thi"], "でぃ": ["di", "dhi"], "とぅ": ["twu", "tu"], "どぅ": ["dwu", "du"],
  "うぃ": ["wi", "uxi"], "うぇ": ["we", "uxe"], "うぉ": ["wo", "uxo"],
  "ヴぁ": ["va"], "ヴぃ": ["vi"], "ヴぇ": ["ve"], "ヴぉ": ["vo"],
  "しぇ": ["she", "sye"], "ちぇ": ["che", "tye"], "じぇ": ["je", "zye"]
};

const KANA_ROMAJI_SINGLE = {
  "あ": ["a"], "い": ["i", "yi"], "う": ["u", "wu", "whu"], "え": ["e"], "お": ["o"],
  "か": ["ka", "ca"], "き": ["ki"], "く": ["ku", "cu", "qu"], "け": ["ke"], "こ": ["ko", "co"],
  "さ": ["sa"], "し": ["shi", "si", "ci"], "す": ["su"], "せ": ["se", "ce"], "そ": ["so"],
  "た": ["ta"], "ち": ["chi", "ti"], "つ": ["tsu", "tu"], "て": ["te"], "と": ["to"],
  "な": ["na"], "に": ["ni"], "ぬ": ["nu"], "ね": ["ne"], "の": ["no"],
  "は": ["ha"], "ひ": ["hi"], "ふ": ["fu", "hu"], "へ": ["he"], "ほ": ["ho"],
  "ま": ["ma"], "み": ["mi"], "む": ["mu"], "め": ["me"], "も": ["mo"],
  "や": ["ya"], "ゆ": ["yu"], "よ": ["yo"],
  "ら": ["ra"], "り": ["ri"], "る": ["ru"], "れ": ["re"], "ろ": ["ro"],
  "わ": ["wa"], "ゐ": ["wi"], "ゑ": ["we"], "を": ["wo", "o"],
  "が": ["ga"], "ぎ": ["gi"], "ぐ": ["gu"], "げ": ["ge"], "ご": ["go"],
  "ざ": ["za"], "じ": ["ji", "zi"], "ず": ["zu"], "ぜ": ["ze"], "ぞ": ["zo"],
  "だ": ["da"], "ぢ": ["di", "zi", "ji"], "づ": ["du", "zu", "dzu"], "で": ["de"], "ど": ["do"],
  "ば": ["ba"], "び": ["bi"], "ぶ": ["bu"], "べ": ["be"], "ぼ": ["bo"],
  "ぱ": ["pa"], "ぴ": ["pi"], "ぷ": ["pu"], "ぺ": ["pe"], "ぽ": ["po"],
  "ぁ": ["xa", "la"], "ぃ": ["xi", "li"], "ぅ": ["xu", "lu"], "ぇ": ["xe", "le"], "ぉ": ["xo", "lo"],
  "ゃ": ["xya", "lya"], "ゅ": ["xyu", "lyu"], "ょ": ["xyo", "lyo"],
  "ゎ": ["xwa", "lwa"], "っ": ["xtu", "ltu", "xtsu", "ltsu"],
  "ー": ["-"], "ヴ": ["vu"]
};

const BANCA_SPECIES = ["is-aqua", "is-coral", "is-emerald", "is-goldfish", "is-royal"];

function normalizeKanaForBanCa(value) {
  return String(value || "")
    .trim()
    .replace(/[\u3000\s・･。、.,!?！？「」『』()（）〜~]/g, "")
    .replace(/[\u30a1-\u30f6]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60))
    .toLowerCase();
}

function getBanCaReading(entry) {
  const reading = (entry?.reading || "").trim();
  const japanese = (entry?.japanese || "").trim();
  return reading || japanese;
}

function segmentKanaMoras(rawKana) {
  const clean = normalizeKanaForBanCa(rawKana);
  const chars = [...clean];
  const moras = [];
  let i = 0;
  while (i < chars.length) {
    const pair = i + 1 < chars.length ? chars[i] + chars[i + 1] : "";
    if (pair && KANA_ROMAJI_DIGRAPHS[pair]) {
      moras.push({ display: pair, start: i, end: i + 2, options: [...KANA_ROMAJI_DIGRAPHS[pair]], type: "normal" });
      i += 2;
      continue;
    }
    const ch = chars[i];
    if (ch === "っ") {
      moras.push({ display: ch, start: i, end: i + 1, options: ["xtu", "ltu", "xtsu", "ltsu"], type: "sokuon" });
    } else if (ch === "ん") {
      moras.push({ display: ch, start: i, end: i + 1, options: ["nn", "n'", "xn"], type: "n" });
    } else if (KANA_ROMAJI_SINGLE[ch]) {
      moras.push({ display: ch, start: i, end: i + 1, options: [...KANA_ROMAJI_SINGLE[ch]], type: "normal" });
    } else {
      moras.push({ display: ch, start: i, end: i + 1, options: [ch], type: "raw" });
    }
    i++;
  }
  return moras;
}

function buildMoraOptions(moras, idx) {
  const mora = moras[idx];
  const opts = new Set(mora.options);
  const next = moras[idx + 1];

  if (mora.type === "sokuon" && next && next.options?.length) {
    for (const no of next.options) {
      const first = no[0];
      if (first && /[bcdfghjklmpqrstvwxyz]/.test(first) && first !== "n") {
        opts.add(first);
      }
    }
  } else if (mora.type === "n") {
    if (!next) {
      opts.add("n");
    } else {
      const blocked = next.options.some((no) => /^[aiueoy]/.test(no));
      if (!blocked) opts.add("n");
    }
  }
  return [...opts];
}

function buildCanonicalRomaji(moras) {
  return moras.map((m, idx) => {
    if (m.type === "sokuon") {
      const next = moras[idx + 1];
      const c = next?.options?.[0]?.[0];
      if (c && /[bcdfghjklmpqrstvwxyz]/.test(c) && c !== "n") return c;
    }
    if (m.type === "n") {
      const next = moras[idx + 1];
      if (!next) return "n";
      const blocked = next.options.some((no) => /^[aiueoy]/.test(no));
      if (!blocked) return "n";
      return "nn";
    }
    return m.options[0] || m.display;
  }).join("");
}

function matchRomajiPrefix(typedRaw, moras) {
  const typed = String(typedRaw || "").toLowerCase().replace(/\s+/g, "");
  const canonical = buildCanonicalRomaji(moras);
  const totalChars = Math.max(1, canonical.length);
  if (!typed) {
    return {
      matched: false, full: false, typedLen: 0, totalChars,
      matchedKanaCount: 0, totalKanaCount: moras.length, canonical, remaining: canonical
    };
  }

  // Recursive DFS with small memoization
  const memo = new Map();
  function solve(pos, idx) {
    const key = `${pos}:${idx}`;
    if (memo.has(key)) return memo.get(key);

    if (pos === typed.length) {
      const done = idx === moras.length;
      const rest = buildCanonicalRomaji(moras.slice(idx));
      const res = { matched: true, full: done, morasDone: idx, rest };
      memo.set(key, res);
      return res;
    }
    if (idx >= moras.length) {
      memo.set(key, null);
      return null;
    }

    const rem = typed.slice(pos);
    const options = buildMoraOptions(moras, idx);
    let bestLocal = null;

    for (const sp of options) {
      if (sp.startsWith(rem)) {
        const isCompleteMora = sp === rem;
        const done = isCompleteMora && idx === moras.length - 1;
        const restAfter = isCompleteMora
          ? buildCanonicalRomaji(moras.slice(idx + 1))
          : sp.slice(rem.length) + buildCanonicalRomaji(moras.slice(idx + 1));
        const cand = { matched: true, full: done, morasDone: isCompleteMora ? idx + 1 : idx, rest: restAfter };
        if (done) {
          memo.set(key, cand);
          return cand;
        }
        if (!bestLocal || cand.morasDone > bestLocal.morasDone) bestLocal = cand;
      } else if (rem.startsWith(sp)) {
        const sub = solve(pos + sp.length, idx + 1);
        if (sub) {
          if (sub.full) {
            memo.set(key, sub);
            return sub;
          }
          if (!bestLocal || sub.morasDone > bestLocal.morasDone) bestLocal = sub;
        }
      }
    }
    memo.set(key, bestLocal);
    return bestLocal;
  }

  const found = solve(0, 0);
  if (!found) {
    return {
      matched: false, full: false, typedLen: 0, totalChars,
      matchedKanaCount: 0, totalKanaCount: moras.length, canonical, remaining: canonical
    };
  }
  const typedLen = typed.length;
  const effectiveTotal = Math.max(totalChars, typedLen + (found.rest ? found.rest.length : 0));
  return {
    matched: true,
    full: found.full,
    typedLen,
    totalChars: effectiveTotal,
    matchedKanaCount: found.morasDone,
    totalKanaCount: moras.length,
    canonical,
    remaining: found.rest || ""
  };
}

function matchDirectJapanese(typedRaw, entry) {
  const input = normalizeKanaForBanCa(typedRaw);
  const reading = normalizeKanaForBanCa(entry?.reading || "");
  const japanese = normalizeKanaForBanCa(entry?.japanese || "");
  const targets = [...new Set([reading, japanese].filter(Boolean))];
  if (!targets.length) return { matched: false, full: false, typedLen: 0, totalChars: 1, matchedKanaCount: 0, totalKanaCount: 1 };
  const primaryLen = Math.max(1, [...(reading || japanese)].length);
  if (!input) return { matched: false, full: false, typedLen: 0, totalChars: primaryLen, matchedKanaCount: 0, totalKanaCount: primaryLen };

  for (const target of targets) {
    if (input === target) {
      const len = [...target].length;
      return { matched: true, full: true, typedLen: len, totalChars: len, matchedKanaCount: len, totalKanaCount: len };
    }
    if (target.startsWith(input)) {
      const tLen = [...input].length;
      const tot = [...target].length;
      return { matched: true, full: false, typedLen: tLen, totalChars: tot, matchedKanaCount: tLen, totalKanaCount: tot };
    }
  }
  return { matched: false, full: false, typedLen: 0, totalChars: primaryLen, matchedKanaCount: 0, totalKanaCount: primaryLen };
}

function getMeteorExpectedAnswer(entry) {
  if (!entry) return "";
  return (entry.reading || entry.japanese || "").trim();
}

function setupMeteorGame(entries) {
  const valid = entries.filter((entry) => getBanCaReading(entry));
  gameState.meteorQueue = valid.slice(0, 26);
  gameState.meteorWeakQueue = [];
  gameState.meteorActiveRocks = [];
  gameState.meteorHp = 100;
  gameState.meteorUltCharge = 0;
  gameState.meteorWave = 1;
  gameState.meteorPaused = false;
  gameState.meteorEnded = false;
  gameState.meteorTotalTarget = gameState.meteorQueue.length;
  gameState.meteorDestroyed = 0;
  gameState.meteorCorrectCount = 0;
  gameState.meteorMistakes = [];
  gameState.meteorSpawnCooldown = 260;
  gameState.meteorLastTs = 0;
  gameState.meteorLockedRockId = null;
  gameState.meteorTypedBuffer = "";
  gameState.meteorComposing = false;
}

function adjustCannonLevel(delta) {
  const next = Math.max(1, Math.min(4, (gameState.meteorCannonLevel || 2) + delta));
  gameState.meteorCannonLevel = next;
  const turret = $("#meteor-turret");
  if (turret) {
    turret.classList.remove("is-power-1", "is-power-2", "is-power-3", "is-power-4");
    turret.classList.add(`is-power-${next}`);
  }
  const badgeLabels = { 1: "JEDI", 2: "FORCE", 3: "AMBER", 4: "SITH" };
  if ($("#banca-power-badge")) $("#banca-power-badge").textContent = `${badgeLabels[next] || "FORCE"} · LV.${next}`;
  playGameTone("lock");
}

function updateFlipDigitsScore(xpValue) {
  const box = $("#banca-flip-digits");
  if (!box) return;
  const num = Math.max(0, Math.min(999999, Math.round(Number(xpValue) || 0)));
  const str = String(num).padStart(6, "0");
  const spans = box.querySelectorAll("span");
  if (spans.length === 6) {
    for (let i = 0; i < 6; i++) {
      if (spans[i].textContent !== str[i]) {
        spans[i].textContent = str[i];
        spans[i].classList.remove("is-flip");
        void spans[i].offsetWidth;
        spans[i].classList.add("is-flip");
      }
    }
  } else {
    box.innerHTML = [...str].map((d) => `<span>${d}</span>`).join("");
  }
}

function syncMeteorRomajiToggleBtn() {
  const btn = $("#meteor-romaji-toggle");
  if (!btn) return;
  const active = Boolean(gameState.meteorShowRomaji);
  btn.setAttribute("aria-pressed", String(active));
  btn.textContent = active ? "あ Gợi ý cách đọc: Bật" : "あ Gợi ý cách đọc: Tắt";
}

function updateTypingHudPill(text, isError = false, lockedRock = null, remaining = "") {
  const pill = $("#banca-typing-pill");
  const textEl = $("#banca-typing-text");
  if (!pill || !textEl) return;
  pill.classList.remove("is-error", "is-active");
  if (isError) {
    pill.classList.add("is-error");
    setTimeout(() => pill.classList.remove("is-error"), 280);
  }
  if (!text) {
    textEl.innerHTML = gameState.meteorAnswerMode === "kana"
      ? `<span class="typing-placeholder">Gõ tiếng Nhật trực tiếp (IME)…</span>`
      : `<span class="typing-placeholder">Gõ cách đọc của từ đang rơi…</span>`;
    return;
  }
  pill.classList.add("is-active");
  const restHtml = gameState.meteorShowRomaji && lockedRock && remaining
    ? `<span class="typing-ghost">${escapeHtml(remaining)}</span>`
    : "";
  textEl.innerHTML = `<span class="typing-typed">${escapeHtml(text)}</span>${restHtml}`;
}

function renderMeteorGame() {
  const rocksLayer = $("#meteor-rocks-layer");
  const fxLayer = $("#meteor-fx-layer");
  const meaningsLayer = $("#meteor-meanings-layer");
  const laserSvg = $("#meteor-laser-svg");
  if (rocksLayer) rocksLayer.innerHTML = "";
  if (fxLayer) fxLayer.innerHTML = "";
  if (meaningsLayer) meaningsLayer.innerHTML = "";
  if (laserSvg) laserSvg.innerHTML = "";
  if ($("#meteor-alert-banner")) $("#meteor-alert-banner").hidden = true;
  if ($("#meteor-input")) $("#meteor-input").value = "";

  const arena = $("#meteor-arena");
  if (arena) {
    arena.classList.remove("is-style-burst", "is-style-radial");
    arena.classList.add(`is-style-${gameState.meteorPlayStyle === "radial" ? "radial" : "burst"}`);
    arena.classList.toggle("hide-romaji", !gameState.meteorShowRomaji);
  }
  syncMeteorRomajiToggleBtn();

  adjustCannonLevel(0);
  updateTypingHudPill("");
  updateMeteorLockStatusUi(null);
  updateMeteorVitalsUi();

  const turret = $("#meteor-turret");
  if (turret) turret.style.transform = "translate(-50%, -100%) scaleX(1)";
  gameState.meteorTrooperFacing = 1;

  if (!gameState.meteorQueue.length) {
    if (rocksLayer) {
      rocksLayer.innerHTML = `<div class="meteor-empty-msg">Hãy chọn một sổ có ít nhất 1 từ vựng tiếng Nhật để chơi Bắn Cá Tiếng Nhật!</div>`;
    }
    updateGameHud("0 / 0", "--", 0);
    return;
  }

  if ($("#meteor-pause-btn")) $("#meteor-pause-btn").textContent = "⏸ Tạm dừng";
  spawnNextMeteorRock();
  setTimeout(() => $("#meteor-input")?.focus({ preventScroll: true }), 40);
  gameState.meteorRafId = requestAnimationFrame(stepMeteorLoop);
}

function updateMeteorLockStatusUi(rock, matchInfo = null) {
  const chip = $("#meteor-lock-status");
  if (!chip) return;
  if (!rock) {
    chip.textContent = "🎯 Gõ phím để khóa mục tiêu";
    chip.classList.remove("is-locked");
    return;
  }
  const progress = matchInfo && matchInfo.totalChars > 0
    ? ` ${matchInfo.typedLen}/${matchInfo.totalChars}`
    : "";
  chip.textContent = `🎯 Khóa: ${rock.entry.japanese}${progress}`;
  chip.classList.add("is-locked");
}

function updateMeteorVitalsUi() {
  const hp = Math.max(0, Math.min(100, Math.round(gameState.meteorHp)));
  const fill = $("#meteor-hp-fill");
  const text = $("#meteor-hp-text");
  if (fill) {
    fill.style.width = `${hp}%`;
    fill.classList.toggle("is-critical", hp <= 30);
  }
  if (text) text.textContent = `${hp}%`;

  const ultBtn = $("#meteor-ult-btn");
  const ultPct = $("#meteor-ult-pct");
  const ultFill = $("#banca-ult-fill");
  const charge = Math.min(100, gameState.meteorUltCharge);
  if (ultPct) ultPct.textContent = `${charge}%`;
  if (ultFill) ultFill.style.width = `${charge}%`;
  if (ultBtn) {
    ultBtn.disabled = charge < 100 || gameState.meteorEnded;
    ultBtn.classList.toggle("is-ready", charge >= 100);
  }
  if ($("#meteor-wave-pill")) $("#meteor-wave-pill").textContent = `SECTOR ${gameState.meteorWave}`;
  updateFlipDigitsScore(gameState.xp);
  updateGameHud(`${gameState.meteorDestroyed} / ${gameState.meteorTotalTarget}`, `${hp}% HP`, hp / 100);
}

function toggleMeteorPause() {
  if (gameState.meteorEnded) return;
  gameState.meteorPaused = !gameState.meteorPaused;
  const btn = $("#meteor-pause-btn");
  if (btn) btn.textContent = gameState.meteorPaused ? "▶ Tiếp tục" : "⏸ Tạm dừng";
  if (!gameState.meteorPaused) {
    gameState.meteorLastTs = 0;
    $("#meteor-input")?.focus({ preventScroll: true });
  }
}

function getCannonOriginPx() {
  const arena = $("#meteor-arena");
  const w = arena ? arena.clientWidth : 800;
  const h = arena ? arena.clientHeight : 490;
  if (gameState.meteorPlayStyle === "radial") {
    return { x: w / 2, y: h / 2, w, h };
  }
  // Center turret mounted cleanly inside the golden bottom arcade console
  return { x: w / 2, y: h - 38, w, h };
}

function formatMoraReadingHtml(rock, matchedMoraCount = 0) {
  const moras = rock.moras || [];
  if (!moras.length) return escapeHtml(rock.readingDisplay);
  return moras.map((m, i) => (
    i < matchedMoraCount
      ? `<span class="banca-kana-hit">${escapeHtml(m.display)}</span>`
      : `<span>${escapeHtml(m.display)}</span>`
  )).join("");
}

function formatRomajiGuideHtml(rock, typedLen = 0, remaining = "") {
  const canonical = rock.canonicalRomaji || "";
  if (!canonical) return "";
  if (typedLen <= 0) return escapeHtml(canonical);
  const typedPart = gameState.meteorTypedBuffer && rock.id === gameState.meteorLockedRockId
    ? gameState.meteorTypedBuffer
    : canonical.slice(0, typedLen);
  const restPart = remaining || canonical.slice(typedLen);
  return `<span class="banca-romaji-hit">${escapeHtml(typedPart)}</span><span class="banca-romaji-rest">${escapeHtml(restPart)}</span>`;
}

function spawnNextMeteorRock() {
  const maxOnScreen = gameState.meteorPlayStyle === "radial" ? 5 : 4;
  if (gameState.meteorActiveRocks.length >= maxOnScreen) return;

  let nextItem = null;
  let isRetryRock = false;
  if (gameState.meteorWeakQueue.length && gameState.meteorWeakQueue[0].readyAt <= performance.now()) {
    nextItem = gameState.meteorWeakQueue.shift().entry;
    isRetryRock = true;
  } else if (gameState.meteorQueue.length) {
    nextItem = gameState.meteorQueue.shift();
  }
  if (!nextItem) return;

  const arena = $("#meteor-arena");
  const arenaW = arena ? arena.clientWidth : 800;
  const arenaH = arena ? arena.clientHeight : 490;
  const isBossRock = !isRetryRock && (gameState.meteorRockSeq % 6 === 0);
  const waveMult = 1 + (gameState.meteorWave - 1) * 0.14;
  const isRadial = gameState.meteorPlayStyle === "radial";

  const speedBase = isRadial
    ? (gameState.meteorSpeedMode === "chill" ? 18 : gameState.meteorSpeedMode === "turbo" ? 35 : 25)
    : (gameState.meteorSpeedMode === "chill" ? 15 : gameState.meteorSpeedMode === "turbo" ? 31 : 22);
  const speed = (speedBase * waveMult) * (isBossRock ? 0.8 : 0.92 + Math.random() * 0.18);

  const readingRaw = getBanCaReading(nextItem);
  const moras = segmentKanaMoras(readingRaw);
  const canonicalRomaji = buildCanonicalRomaji(moras);
  const species = isBossRock ? "is-boss" : isRetryRock ? "is-retry" : BANCA_SPECIES[(gameState.meteorSpeciesSeq++) % BANCA_SPECIES.length];

  let xPx = arenaW / 2;
  let yPx = 10;
  let vx = 0;
  let vy = speed;

  if (isRadial) {
    const angle = Math.random() * Math.PI * 2;
    xPx = arenaW / 2 + Math.cos(angle) * (arenaW * 0.41);
    yPx = arenaH / 2 + Math.sin(angle) * (arenaH * 0.37);
    const dx = (arenaW / 2) - xPx;
    const dy = (arenaH / 2) - yPx;
    const dist = Math.max(1, Math.hypot(dx, dy));
    vx = (dx / dist) * speed;
    vy = (dy / dist) * speed;
  } else {
    const usedXs = gameState.meteorActiveRocks.map((r) => r.xPx);
    const minX = 96;
    const maxX = Math.max(minX + 60, arenaW - 96);
    xPx = minX + Math.random() * (maxX - minX);
    for (let tries = 0; tries < 10; tries++) {
      const candidate = minX + Math.random() * (maxX - minX);
      if (usedXs.every((lx) => Math.abs(lx - candidate) > 142)) {
        xPx = candidate;
        break;
      }
    }
    yPx = 22;
  }

  const showReadingSeparately = Boolean(nextItem.reading && normalizeKanaForBanCa(nextItem.reading) !== normalizeKanaForBanCa(nextItem.japanese));

  const rock = {
    id: gameState.meteorRockSeq++,
    entry: nextItem,
    isBossRock,
    isRetryRock,
    species,
    xPx,
    yPx,
    vx,
    vy,
    swayPhase: Math.random() * Math.PI * 2,
    swayAmp: isRadial ? 0 : (10 + Math.random() * 14),
    baseXPx: xPx,
    moras,
    canonicalRomaji,
    readingDisplay: readingRaw,
    matchedLen: 0,
    hpPct: 100,
    el: null,
    hpFillEl: null,
    hpTextEl: null,
    readingEl: null,
    romajiEl: null
  };

  const codeTag = `SEC-${String(gameState.meteorRockSeq).padStart(2, "0")}`;
  const layer = $("#meteor-rocks-layer");
  if (layer) {
    const el = document.createElement("div");
    el.className = `banca-target ${species} ${isRadial ? "is-radial" : ""}`;
    el.dataset.rockId = String(rock.id);
    el.title = "Chạm để khóa mục tiêu & nghe phát âm";
    el.style.transform = `translate3d(${rock.xPx.toFixed(1)}px, ${rock.yPx.toFixed(1)}px, 0) translate(-50%, -50%)`;
    el.innerHTML = `
      <span class="banca-reticle" aria-hidden="true"></span>
      <div class="banca-orb-body sw-datapad">
        <div class="sw-dp-head">
          <span class="sw-dp-code">${isBossRock ? "◆ BOUNTY ×2" : isRetryRock ? "↻ RETRY" : codeTag}</span>
          <span class="sw-dp-dot" aria-hidden="true"></span>
        </div>
        <strong class="banca-word" lang="ja">${escapeHtml(nextItem.japanese || readingRaw)}</strong>
        ${showReadingSeparately
          ? `<small class="banca-reading" data-rock-reading lang="ja">${formatMoraReadingHtml(rock, 0)}</small>`
          : `<small class="banca-reading is-hidden-dup" data-rock-reading lang="ja" hidden>${formatMoraReadingHtml(rock, 0)}</small>`}
        <span class="banca-romaji-chip" data-rock-romaji>${escapeHtml(canonicalRomaji)}</span>
        <div class="banca-hp-wrap">
          <div class="banca-hp-bar"><i data-rock-hp style="width:100%"></i></div>
        </div>
      </div>`;
    layer.appendChild(el);
    rock.el = el;
    rock.hpFillEl = el.querySelector("[data-rock-hp]");
    rock.readingEl = el.querySelector("[data-rock-reading]");
    rock.romajiEl = el.querySelector("[data-rock-romaji]");
  }

  gameState.meteorActiveRocks.push(rock);
}

function stepMeteorLoop(ts) {
  if (state.vocabTab !== "quiz" || gameState.mode !== "meteor-defense" || gameState.meteorEnded) {
    gameState.meteorRafId = null;
    return;
  }

  if (!gameState.meteorLastTs) gameState.meteorLastTs = ts;
  const dt = Math.min(0.06, Math.max(0, (ts - gameState.meteorLastTs) / 1000));
  gameState.meteorLastTs = ts;

  if (!gameState.meteorPaused) {
    const cannon = getCannonOriginPx();
    const isRadial = gameState.meteorPlayStyle === "radial";
    const impactY = cannon.h - 118;

    gameState.meteorSpawnCooldown -= dt * 1000;
    if (gameState.meteorSpawnCooldown <= 0 && (gameState.meteorQueue.length || gameState.meteorWeakQueue.length)) {
      spawnNextMeteorRock();
      const baseGap = gameState.meteorSpeedMode === "chill" ? 2750 : gameState.meteorSpeedMode === "turbo" ? 1500 : 2100;
      gameState.meteorSpawnCooldown = Math.max(980, baseGap - gameState.meteorWave * 130);
    }

    const impacted = [];
    gameState.meteorActiveRocks.forEach((rock) => {
      if (isRadial) {
        rock.xPx += rock.vx * dt;
        rock.yPx += rock.vy * dt;
        const dist = Math.hypot(rock.xPx - cannon.x, rock.yPx - cannon.y);
        if (rock.el) {
          rock.el.style.transform = `translate3d(${rock.xPx.toFixed(1)}px, ${rock.yPx.toFixed(1)}px, 0) translate(-50%, -50%)`;
          rock.el.classList.toggle("is-danger", dist < 120);
        }
        if (dist <= 52) impacted.push(rock);
      } else {
        rock.swayPhase += dt * 1.45;
        rock.xPx = Math.max(82, Math.min(cannon.w - 82, rock.baseXPx + Math.sin(rock.swayPhase) * rock.swayAmp));
        rock.yPx += rock.vy * dt;
        if (rock.el) {
          rock.el.style.transform = `translate3d(${rock.xPx.toFixed(1)}px, ${rock.yPx.toFixed(1)}px, 0) translate(-50%, -50%)`;
          rock.el.classList.toggle("is-danger", rock.yPx > impactY * 0.72);
        }
        if (rock.yPx >= impactY) impacted.push(rock);
      }
    });

    if (gameState.meteorLockedRockId) {
      const locked = gameState.meteorActiveRocks.find((r) => r.id === gameState.meteorLockedRockId);
      if (locked) aimCannonAt(locked.xPx, locked.yPx);
      else {
        gameState.meteorLockedRockId = null;
        gameState.meteorTypedBuffer = "";
        updateTypingHudPill("");
        updateMeteorLockStatusUi(null);
      }
    }

    impacted.forEach((rock) => handleMeteorImpact(rock));

    if (!gameState.meteorEnded && !gameState.meteorActiveRocks.length && !gameState.meteorQueue.length && !gameState.meteorWeakQueue.length) {
      finishMeteorGame(true);
      return;
    }
  }

  gameState.meteorRafId = requestAnimationFrame(stepMeteorLoop);
}

function aimCannonAt(tx, ty) {
  const turret = $("#meteor-turret");
  const cannon = getCannonOriginPx();
  const dx = tx - cannon.x;
  const dy = ty - (cannon.y - 68);
  const facing = dx < -12 ? -1 : dx > 12 ? 1 : (gameState.meteorTrooperFacing || 1);
  gameState.meteorTrooperFacing = facing;

  const angle = Math.atan2(dx, -(ty - cannon.y)) * (180 / Math.PI);
  if (turret) {
    // Flip stealth trooper horizontally left/right cleanly + subtle shoulder lean toward target
    const tilt = Math.max(-7, Math.min(7, (dy < -180 ? -5 : 2) * facing));
    turret.style.transform = `translate(-50%, -100%) scaleX(${facing}) rotate(${(tilt * facing).toFixed(1)}deg)`;
    turret.classList.toggle("is-facing-left", facing === -1);
  }
  return angle;
}

function getTrooperMuzzlePx() {
  const arena = $("#meteor-arena");
  const sprite = $("#sw-trooper-sprite");
  const facing = gameState.meteorTrooperFacing || 1;
  if (arena && sprite) {
    const aRect = arena.getBoundingClientRect();
    const sRect = sprite.getBoundingClientRect();
    if (sRect.width > 10 && sRect.height > 10) {
      const mx = (sRect.left - aRect.left) + sRect.width * (facing === -1 ? 0.15 : 0.85);
      const my = (sRect.top - aRect.top) + sRect.height * 0.094;
      return { x: mx, y: my, w: aRect.width || 800, h: aRect.height || 520 };
    }
  }
  const c = getCannonOriginPx();
  return { x: c.x + facing * 56, y: c.y - 135, w: c.w, h: c.h };
}

function resetRockVisuals(rock) {
  if (!rock) return;
  rock.matchedLen = 0;
  rock.hpPct = 100;
  if (rock.hpFillEl) rock.hpFillEl.style.width = "100%";
  if (rock.readingEl) rock.readingEl.innerHTML = formatMoraReadingHtml(rock, 0);
  if (rock.romajiEl) rock.romajiEl.textContent = rock.canonicalRomaji;
}

function lockOntoMeteorRock(rock, playSound = false) {
  if (gameState.meteorLockedRockId === rock?.id) return;
  gameState.meteorLockedRockId = rock ? rock.id : null;
  gameState.meteorActiveRocks.forEach((r) => {
    r.el?.classList.toggle("is-locked", Boolean(rock && r.id === rock.id));
  });
  if (rock) {
    aimCannonAt(rock.xPx, rock.yPx);
    if (playSound) playGameTone("lock");
  }
}

function handleBanCaGlobalKeydown(event) {
  const vocabView = $("#view-vocabulary");
  if (!vocabView?.classList.contains("active") || state.vocabTab !== "quiz" || gameState.mode !== "meteor-defense") return;
  if (gameState.meteorEnded || gameState.meteorPaused) return;
  if ($("#auth-modal") && !$("#auth-modal").hidden) return;
  if (event.ctrlKey || event.altKey || event.metaKey) return;

  const target = event.target;
  const isOtherInput = target && target.id !== "meteor-input" && (["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) || target.isContentEditable);
  if (isOtherInput) return;

  if (event.key === " ") {
    if (gameState.meteorUltCharge >= 100) {
      event.preventDefault();
      triggerMeteorUltimate();
    }
    return;
  }

  if (event.key === "Escape") {
    event.preventDefault();
    gameState.meteorTypedBuffer = "";
    if ($("#meteor-input")) $("#meteor-input").value = "";
    gameState.meteorActiveRocks.forEach(resetRockVisuals);
    lockOntoMeteorRock(null);
    updateTypingHudPill("");
    updateMeteorLockStatusUi(null);
    return;
  }

  if (event.key === "Backspace" && target?.id !== "meteor-input") {
    event.preventDefault();
    if (gameState.meteorTypedBuffer.length > 0) {
      gameState.meteorTypedBuffer = gameState.meteorTypedBuffer.slice(0, -1);
      applyRomajiBuffer(gameState.meteorTypedBuffer, false);
    }
    return;
  }

  // Intercept single printable ASCII letter for direct zero-button Romaji shooting!
  if (gameState.meteorAnswerMode === "romaji" && /^[a-zA-Z'\-]$/.test(event.key) && !gameState.meteorComposing) {
    event.preventDefault();
    handleBanCaRomajiChar(event.key.toLowerCase());
  }
}

function handleBanCaRomajiChar(ch) {
  if (gameState.meteorEnded || gameState.meteorPaused || !ch) return;
  const nextBuf = gameState.meteorTypedBuffer + ch;
  const matched = applyRomajiBuffer(nextBuf, true);
  if (!matched && gameState.meteorTypedBuffer.length === 0) {
    updateTypingHudPill("", true);
    playGameTone("wrong");
  } else if (!matched) {
    // Allow smoothly switching to a fresh word if user started typing another word? Keep locked buffer safe + flash red!
    updateTypingHudPill(gameState.meteorTypedBuffer, true,
      gameState.meteorActiveRocks.find((r) => r.id === gameState.meteorLockedRockId));
    playGameTone("wrong");
  }
}

function applyRomajiBuffer(candidate, isNewShot) {
  if (!candidate) {
    gameState.meteorTypedBuffer = "";
    gameState.meteorActiveRocks.forEach(resetRockVisuals);
    lockOntoMeteorRock(null);
    updateTypingHudPill("");
    updateMeteorLockStatusUi(null);
    return true;
  }

  const cannon = getCannonOriginPx();
  const candidates = gameState.meteorActiveRocks
    .map((rock) => ({
      rock,
      res: matchRomajiPrefix(candidate, rock.moras),
      dist: Math.hypot(rock.xPx - cannon.x, rock.yPx - cannon.y)
    }))
    .filter((item) => item.res.matched)
    .sort((a, b) => {
      if (a.res.full !== b.res.full) return a.res.full ? -1 : 1;
      if (a.rock.id === gameState.meteorLockedRockId && b.rock.id !== gameState.meteorLockedRockId) return -1;
      if (b.rock.id === gameState.meteorLockedRockId && a.rock.id !== gameState.meteorLockedRockId) return 1;
      if (b.res.typedLen !== a.res.typedLen) return b.res.typedLen - a.res.typedLen;
      return a.dist - b.dist;
    });

  if (!candidates.length) return false;

  const { rock, res } = candidates[0];
  gameState.meteorTypedBuffer = candidate;
  const wasNewLock = rock.id !== gameState.meteorLockedRockId;
  lockOntoMeteorRock(rock, false);
  updateMeteorLockStatusUi(rock, res);

  // Reset visuals on any other rocks
  gameState.meteorActiveRocks.forEach((other) => {
    if (other.id !== rock.id && other.matchedLen > 0) resetRockVisuals(other);
  });

  if (res.full) {
    gameState.meteorTypedBuffer = "";
    if ($("#meteor-input")) $("#meteor-input").value = "";
    updateTypingHudPill("");
    updateMeteorLockStatusUi(null);
    destroyMeteorRock(rock, false);
    return true;
  }

  // Drain target HP visibly & highlight hit kana/romaji on EVERY keystroke!
  const hpPct = Math.max(8, Math.round(100 - (res.typedLen / Math.max(1, res.totalChars)) * 100));
  rock.matchedLen = res.typedLen;
  rock.hpPct = hpPct;
  if (rock.hpFillEl) rock.hpFillEl.style.width = `${hpPct}%`;
  if (rock.readingEl) rock.readingEl.innerHTML = formatMoraReadingHtml(rock, res.matchedKanaCount);
  if (rock.romajiEl) rock.romajiEl.innerHTML = formatRomajiGuideHtml(rock, res.typedLen, res.remaining);

  updateTypingHudPill(candidate, false, rock, res.remaining);

  if (isNewShot) {
    const chLabel = candidate.slice(-1).toUpperCase();
    fireCannonShot(rock, "chip", chLabel);
    if (wasNewLock) playGameTone("lock");
  }
  return true;
}

function handleBanCaInputValue(rawVal, isComposing) {
  if (gameState.meteorEnded || gameState.meteorPaused) return;
  const cannon = getCannonOriginPx();
  const candidates = gameState.meteorActiveRocks
    .map((rock) => ({
      rock,
      res: matchDirectJapanese(rawVal, rock.entry),
      dist: Math.hypot(rock.xPx - cannon.x, rock.yPx - cannon.y)
    }))
    .filter((item) => item.res.matched)
    .sort((a, b) => {
      if (a.res.full !== b.res.full) return a.res.full ? -1 : 1;
      if (a.rock.id === gameState.meteorLockedRockId && b.rock.id !== gameState.meteorLockedRockId) return -1;
      return a.dist - b.dist;
    });

  if (!candidates.length) {
    updateTypingHudPill(rawVal, !isComposing);
    return;
  }

  const { rock, res } = candidates[0];
  lockOntoMeteorRock(rock, false);
  updateMeteorLockStatusUi(rock, res);
  updateTypingHudPill(rawVal, false, rock);

  if (res.full && !isComposing) {
    if ($("#meteor-input")) $("#meteor-input").value = "";
    gameState.meteorTypedBuffer = "";
    updateTypingHudPill("");
    updateMeteorLockStatusUi(null);
    destroyMeteorRock(rock, false);
    return;
  }

  const prev = rock.matchedLen || 0;
  const hpPct = Math.max(8, Math.round(100 - (res.typedLen / Math.max(1, res.totalChars)) * 100));
  rock.matchedLen = res.typedLen;
  rock.hpPct = hpPct;
  if (rock.hpFillEl) rock.hpFillEl.style.width = `${hpPct}%`;
  if (rock.readingEl) rock.readingEl.innerHTML = formatMoraReadingHtml(rock, res.matchedKanaCount);

  if (res.typedLen > prev) {
    const chLabel = [...normalizeKanaForBanCa(rawVal)].slice(-1)[0] || "✦";
    fireCannonShot(rock, "chip", chLabel);
  }
}

function buildJaggedLightningPath(x1, y1, x2, y2, segments = 9, jitter = 18) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.max(1, Math.hypot(dx, dy));
  const nx = -dy / len;
  const ny = dx / len;
  const pts = [`M ${x1.toFixed(1)} ${y1.toFixed(1)}`];
  for (let i = 1; i < segments; i++) {
    const t = i / segments;
    const envelope = Math.sin(t * Math.PI); // pin endpoints, wildest crackle in middle
    const offset = (Math.random() - 0.5) * 2 * jitter * (0.45 + envelope * 0.75);
    const px = x1 + dx * t + nx * offset;
    const py = y1 + dy * t + ny * offset;
    pts.push(`L ${px.toFixed(1)} ${py.toFixed(1)}`);
  }
  pts.push(`L ${x2.toFixed(1)} ${y2.toFixed(1)}`);
  return pts.join(" ");
}

function appendLightningArc(svg, x1, y1, x2, y2, color, opts = {}) {
  const segments = opts.segments || 9;
  const jitter = opts.jitter || 18;
  const isFinisher = Boolean(opts.finisher);
  const ttl = isFinisher ? 340 : 210;

  const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
  g.setAttribute("class", isFinisher ? "sw-lightning-group is-finisher" : "sw-lightning-group");

  const dMain = buildJaggedLightningPath(x1, y1, x2, y2, segments, jitter);

  // Layer 1: Wide dramatic outer Force glow
  const glow = document.createElementNS("http://www.w3.org/2000/svg", "path");
  glow.setAttribute("d", dMain);
  glow.setAttribute("class", "sw-bolt-glow");
  glow.style.stroke = color;
  glow.style.strokeWidth = String(isFinisher ? 18 : 11);
  glow.style.filter = `drop-shadow(0 0 ${isFinisher ? 14 : 9}px ${color})`;

  // Layer 2: Mid electric plasma sheath
  const mid = document.createElementNS("http://www.w3.org/2000/svg", "path");
  mid.setAttribute("d", dMain);
  mid.setAttribute("class", "sw-bolt-mid");
  mid.style.stroke = opts.midColor || "#e0f2fe";
  mid.style.strokeWidth = String(isFinisher ? 6.5 : 3.8);

  // Layer 3: Blinding white-hot lightning core
  const core = document.createElementNS("http://www.w3.org/2000/svg", "path");
  core.setAttribute("d", dMain);
  core.setAttribute("class", "sw-bolt-core");
  core.style.strokeWidth = String(isFinisher ? 3.2 : 1.9);

  g.appendChild(glow);
  g.appendChild(mid);
  g.appendChild(core);

  // Branching fork arcs (authentic Force Lightning feel!)
  const branchCount = isFinisher ? 3 : 2;
  const dx = x2 - x1;
  const dy = y2 - y1;
  for (let b = 0; b < branchCount; b++) {
    const t = 0.28 + Math.random() * 0.44;
    const bx = x1 + dx * t;
    const by = y1 + dy * t;
    const angle = Math.atan2(dy, dx) + (Math.random() > 0.5 ? 1 : -1) * (0.4 + Math.random() * 0.55);
    const blen = (isFinisher ? 52 : 30) + Math.random() * 44;
    const dBranch = buildJaggedLightningPath(
      bx, by, bx + Math.cos(angle) * blen, by + Math.sin(angle) * blen, 4, isFinisher ? 16 : 10
    );
    const brGlow = document.createElementNS("http://www.w3.org/2000/svg", "path");
    brGlow.setAttribute("d", dBranch);
    brGlow.setAttribute("class", "sw-bolt-branch");
    brGlow.style.stroke = color;
    brGlow.style.strokeWidth = String(isFinisher ? 4.5 : 2.6);
    const brCore = document.createElementNS("http://www.w3.org/2000/svg", "path");
    brCore.setAttribute("d", dBranch);
    brCore.setAttribute("class", "sw-bolt-core");
    brCore.style.strokeWidth = "1.2";
    g.appendChild(brGlow);
    g.appendChild(brCore);
  }

  // Optional diagonal tactical blaster/saber rail line (inspired by Zero Company screenshot!)
  if (opts.striped) {
    const rail = document.createElementNS("http://www.w3.org/2000/svg", "line");
    rail.setAttribute("x1", x1.toFixed(1));
    rail.setAttribute("y1", y1.toFixed(1));
    rail.setAttribute("x2", x2.toFixed(1));
    rail.setAttribute("y2", y2.toFixed(1));
    rail.setAttribute("class", "sw-blaster-rail");
    rail.style.stroke = opts.railColor || "#f87171";
    g.appendChild(rail);
  }

  svg.appendChild(g);
  setTimeout(() => g.remove(), ttl);
}

function fireCannonShot(rock, kind = "finisher", hitLabel = "") {
  const arena = $("#meteor-arena");
  const svg = $("#meteor-laser-svg");
  const fxLayer = $("#meteor-fx-layer");
  const turret = $("#meteor-turret");
  if (!arena || !svg) return;

  const cannon = getCannonOriginPx();
  const angle = aimCannonAt(rock.xPx, rock.yPx);
  const muzzle = getTrooperMuzzlePx();
  const startX = muzzle.x;
  const startY = muzzle.y;
  const lvl = gameState.meteorCannonLevel || 2;

  svg.setAttribute("viewBox", `0 0 ${cannon.w} ${cannon.h}`);

  if (turret) {
    turret.classList.remove("is-recoil", "is-super-recoil");
    void turret.offsetWidth;
    turret.classList.add(kind === "finisher" ? "is-super-recoil" : "is-recoil");
  }

  // Star Wars Kyber Crystal Palette by Cannon Level:
  // LV.1 Jedi Emerald Green | LV.2 Force Cyan-Blue | LV.3 Amber Gold | LV.4 Sith Violet-Crimson
  const levelPalettes = {
    1: { glow: "#22c55e", mid: "#bbf7d0", rail: "#4ade80" },
    2: { glow: "#38bdf8", mid: "#e0f2fe", rail: "#f87171" },
    3: { glow: "#f59e0b", mid: "#fef08a", rail: "#fb923c" },
    4: { glow: "#a855f7", mid: "#f5d0fe", rail: "#f43f5e" }
  };
  const pal = kind === "finisher"
    ? { glow: "#38bdf8", mid: "#fef08a", rail: "#ef4444" }
    : (levelPalettes[lvl] || levelPalettes[2]);

  // Jagged branching Force Lightning arcs from cannon barrel -> target!
  appendLightningArc(svg, startX, startY, rock.xPx, rock.yPx, pal.glow, {
    segments: kind === "finisher" ? 12 : 9,
    jitter: kind === "finisher" ? 26 : 16,
    finisher: kind === "finisher",
    midColor: pal.mid,
    striped: true,
    railColor: pal.rail
  });

  // Extra twin secondary arc on finisher for epic Star Wars climax!
  if (kind === "finisher") {
    appendLightningArc(svg, startX, startY, rock.xPx, rock.yPx, "#f43f5e", {
      segments: 10,
      jitter: 32,
      finisher: true,
      midColor: "#fecdd3",
      striped: false
    });
  }

  if (fxLayer) {
    // High-velocity lightsaber/blaster core bolt flying into target
    const bolt = document.createElement("span");
    bolt.className = kind === "finisher" ? "cannon-plasma-bolt is-finisher" : "cannon-plasma-bolt";
    bolt.style.left = `${startX.toFixed(1)}px`;
    bolt.style.top = `${startY.toFixed(1)}px`;
    bolt.style.background = `linear-gradient(180deg, #ffffff 0%, ${pal.glow} 58%, transparent 100%)`;
    bolt.style.boxShadow = `0 0 18px ${pal.glow}, 0 0 32px ${pal.glow}`;
    fxLayer.appendChild(bolt);
    if (bolt.animate) {
      bolt.animate(
        [
          { transform: `translate(-50%, -50%) rotate(${angle.toFixed(1)}deg) scale(1.1)`, opacity: 1 },
          { transform: `translate(${(rock.xPx - startX).toFixed(1)}px, ${(rock.yPx - startY).toFixed(1)}px) translate(-50%, -50%) rotate(${angle.toFixed(1)}deg) scale(${kind === "finisher" ? 2.1 : 1.35})`, opacity: 0.95 }
        ],
        { duration: kind === "finisher" ? 135 : 90, easing: "cubic-bezier(.2,.8,.3,1)", fill: "forwards" }
      );
    }
    setTimeout(() => bolt.remove(), kind === "finisher" ? 155 : 110);

    // Muzzle flash
    const flash = document.createElement("span");
    flash.className = kind === "finisher" ? "cannon-muzzle-flash is-finisher" : "cannon-muzzle-flash";
    flash.style.left = `${startX.toFixed(1)}px`;
    flash.style.top = `${startY.toFixed(1)}px`;
    fxLayer.appendChild(flash);
    setTimeout(() => flash.remove(), 180);

    // Signature red-white Star Wars tactical hit marker (from Screenshot 1!)
    const hitCross = document.createElement("span");
    hitCross.className = kind === "finisher" ? "sw-impact-flash is-finisher" : "sw-impact-flash";
    hitCross.style.left = `${rock.xPx.toFixed(1)}px`;
    hitCross.style.top = `${rock.yPx.toFixed(1)}px`;
    fxLayer.appendChild(hitCross);
    setTimeout(() => hitCross.remove(), kind === "finisher" ? 560 : 300);

    if (hitLabel && kind === "chip") {
      const pop = document.createElement("span");
      pop.className = "banca-hit-float";
      pop.style.left = `${(rock.xPx + (Math.random() - 0.5) * 34).toFixed(1)}px`;
      pop.style.top = `${(rock.yPx - 18).toFixed(1)}px`;
      pop.textContent = hitLabel;
      fxLayer.appendChild(pop);
      setTimeout(() => pop.remove(), 460);
    }

    // Molten canyon sparks burst
    const sparkCount = kind === "finisher" ? 18 : 7;
    const colors = kind === "finisher"
      ? ["#ffffff", "#38bdf8", "#fde047", "#f43f5e", "#4ade80"]
      : ["#ffffff", pal.glow, "#fde047", "#fb923c"];
    for (let i = 0; i < sparkCount; i++) {
      const sp = document.createElement("span");
      sp.className = "cannon-spark";
      sp.style.left = `${rock.xPx.toFixed(1)}px`;
      sp.style.top = `${rock.yPx.toFixed(1)}px`;
      sp.style.background = colors[i % colors.length];
      const a = (Math.PI * 2 * i) / sparkCount + (Math.random() - 0.5) * 0.35;
      const dist = kind === "finisher" ? 48 + Math.random() * 68 : 22 + Math.random() * 28;
      sp.style.setProperty("--sx", `${(Math.cos(a) * dist).toFixed(1)}px`);
      sp.style.setProperty("--sy", `${(Math.sin(a) * dist).toFixed(1)}px`);
      fxLayer.appendChild(sp);
      setTimeout(() => sp.remove(), kind === "finisher" ? 560 : 310);
    }

    if (kind === "finisher") {
      spawnFlyingCoins(rock.xPx, rock.yPx, rock.isBossRock ? 8 : 5);
      // Brief rim-flash across canyon battlefield on destruction
      arena.classList.remove("is-lightning-flash");
      void arena.offsetWidth;
      arena.classList.add("is-lightning-flash");
    }
  }

  if (kind === "chip") {
    playGameTone("plasma");
    if (rock.el) {
      rock.el.classList.remove("is-struck");
      void rock.el.offsetWidth;
      rock.el.classList.add("is-struck");
      if (gameState.meteorPlayStyle !== "radial") {
        rock.yPx = Math.max(20, rock.yPx - 4.5);
      }
    }
  } else {
    playGameTone("finisher");
  }
}

function spawnFlyingCoins(fromX, fromY, count) {
  const fxLayer = $("#meteor-fx-layer");
  const arena = $("#meteor-arena");
  if (!fxLayer || !arena) return;
  const endX = 82;
  const endY = (arena.clientHeight || 490) - 34;

  for (let i = 0; i < count; i++) {
    const coin = document.createElement("span");
    coin.className = "banca-fly-coin";
    coin.textContent = "🪙";
    coin.style.left = `${fromX.toFixed(1)}px`;
    coin.style.top = `${fromY.toFixed(1)}px`;
    fxLayer.appendChild(coin);
    if (coin.animate) {
      const spreadX = (Math.random() - 0.5) * 90;
      const spreadY = -20 - Math.random() * 50;
      coin.animate(
        [
          { transform: "translate(-50%, -50%) scale(0.6)", opacity: 1 },
          { transform: `translate(${spreadX.toFixed(1)}px, ${spreadY.toFixed(1)}px) translate(-50%, -50%) scale(1.15)`, opacity: 1, offset: 0.35 },
          { transform: `translate(${(endX - fromX).toFixed(1)}px, ${(endY - fromY).toFixed(1)}px) translate(-50%, -50%) scale(0.65)`, opacity: 0.3 }
        ],
        { duration: 680 + i * 70, easing: "cubic-bezier(.25,.7,.3,1)", fill: "forwards" }
      );
    }
    setTimeout(() => coin.remove(), 760 + i * 70);
  }
}

function spawnMeaningPopup(tx, ty, entry, xpEarned) {
  const arena = $("#meteor-arena");
  const layer = $("#meteor-meanings-layer");
  if (!arena || !layer || !entry) return;

  const w = arena.clientWidth || 800;
  const h = arena.clientHeight || 490;
  const clampedX = Math.max(106, Math.min(w - 106, tx));
  const clampedY = Math.max(82, Math.min(h - 135, ty));

  const card = document.createElement("div");
  card.className = "meteor-meaning-pop";
  card.style.left = `${clampedX.toFixed(1)}px`;
  card.style.top = `${clampedY.toFixed(1)}px`;
  card.innerHTML = `
    <div class="meaning-pop-head">
      <span lang="ja">${escapeHtml(entry.japanese)}${entry.reading && entry.reading !== entry.japanese ? ` · ${escapeHtml(entry.reading)}` : ""}</span>
      <b>+${xpEarned} XP</b>
    </div>
    <strong>${escapeHtml(entry.vietnamese || "Đã tiêu diệt!")}</strong>
    <div class="meaning-pop-timer" aria-hidden="true"><i></i></div>`;
  layer.appendChild(card);

  // Stay visibly readable for exactly 3 seconds, then smoothly fade out
  setTimeout(() => card.classList.add("is-leaving"), 2650);
  setTimeout(() => card.remove(), 3050);
}

function destroyMeteorRock(rock, fromUltimate) {
  const idx = gameState.meteorActiveRocks.findIndex((r) => r.id === rock.id);
  if (idx >= 0) gameState.meteorActiveRocks.splice(idx, 1);
  if (gameState.meteorLockedRockId === rock.id) {
    gameState.meteorLockedRockId = null;
    gameState.meteorTypedBuffer = "";
    updateMeteorLockStatusUi(null);
  }

  fireCannonShot(rock, "finisher");
  rock.el?.remove();

  gameState.meteorDestroyed++;
  if (!rock.isRetryRock) gameState.meteorCorrectCount++;
  gameState.meteorWave = 1 + Math.floor(gameState.meteorDestroyed / 5);

  if (!fromUltimate) {
    gameState.meteorUltCharge = Math.min(100, gameState.meteorUltCharge + 20);
  }
  const baseXp = rock.isBossRock ? 30 : 18;
  addXp(baseXp, gameState.combo >= 2 ? "combo" : "finisher");
  recordWordMemory(rock.entry.id, true);

  // Reveal Vietnamese meaning right where the word vanished for 3.0s!
  spawnMeaningPopup(rock.xPx, rock.yPx, rock.entry, baseXp);

  if (rock.entry.id && typeof recordVocabReward === "function") {
    recordVocabReward({
      entryId: rock.entry.id,
      gameMode: "meteor-defense",
      combo: gameState.combo,
      remainingSeconds: 0,
      usedHint: false,
      isRetry: rock.isRetryRock
    }).then((res) => {
      if (res?.awardedPoints > 0) gameState.sessionPoints += res.awardedPoints;
    });
  }

  updateMeteorVitalsUi();
  if (!gameState.meteorActiveRocks.length && (gameState.meteorQueue.length || gameState.meteorWeakQueue.length)) {
    gameState.meteorSpawnCooldown = Math.min(gameState.meteorSpawnCooldown, 240);
  }
}

function handleMeteorImpact(rock) {
  const idx = gameState.meteorActiveRocks.findIndex((r) => r.id === rock.id);
  if (idx >= 0) gameState.meteorActiveRocks.splice(idx, 1);
  if (gameState.meteorLockedRockId === rock.id) {
    gameState.meteorLockedRockId = null;
    gameState.meteorTypedBuffer = "";
    updateTypingHudPill("");
    updateMeteorLockStatusUi(null);
  }
  rock.el?.remove();

  const dmg = rock.isBossRock ? 35 : 22;
  gameState.meteorHp = Math.max(0, gameState.meteorHp - dmg);
  breakCombo("hit");
  recordWordMemory(rock.entry.id, false);
  if (!gameState.meteorMistakes.some((m) => m.id === rock.entry.id)) {
    gameState.meteorMistakes.push(rock.entry);
  }
  if (gameState.meteorHp > 0 && !rock.isRetryRock) {
    gameState.meteorWeakQueue.push({ entry: rock.entry, readyAt: performance.now() + 9000 });
  }

  const arena = $("#meteor-arena");
  if (arena) {
    arena.classList.remove("is-hit");
    void arena.offsetWidth;
    arena.classList.add("is-hit");
  }
  const alertEl = $("#meteor-alert-banner");
  if (alertEl) {
    alertEl.hidden = false;
    alertEl.innerHTML = `💥 -${dmg}% HP! “<b lang="ja">${escapeHtml(rock.entry.japanese)}</b>” (${escapeHtml(rock.canonicalRomaji)}) → <strong>${escapeHtml(rock.entry.vietnamese || "")}</strong>`;
    clearTimeout(alertEl._hideTimer);
    alertEl._hideTimer = setTimeout(() => { alertEl.hidden = true; }, 3200);
  }

  updateMeteorVitalsUi();
  if (gameState.meteorHp <= 0) {
    finishMeteorGame(false);
  }
}

function triggerMeteorUltimate() {
  if (gameState.meteorUltCharge < 100 || gameState.meteorEnded) return;
  gameState.meteorUltCharge = 0;
  playGameTone("ultimate");
  const arena = $("#meteor-arena");
  if (arena) {
    arena.classList.remove("is-ult-flash");
    void arena.offsetWidth;
    arena.classList.add("is-ult-flash");
  }
  const rocks = [...gameState.meteorActiveRocks];
  const svg = $("#meteor-laser-svg");
  if (svg && rocks.length) {
    const muzzle = getTrooperMuzzlePx();
    svg.setAttribute("viewBox", `0 0 ${muzzle.w} ${muzzle.h}`);
    rocks.forEach((r, idx) => {
      appendLightningArc(svg, muzzle.x, muzzle.y, r.xPx, r.yPx, idx % 2 === 0 ? "#38bdf8" : "#f43f5e", {
        segments: 13, jitter: 34, finisher: true, midColor: "#fef08a", striped: true, railColor: "#ef4444"
      });
    });
  }
  rocks.forEach((rock) => destroyMeteorRock(rock, true));
  updateMeteorVitalsUi();
}

function showMeteorHint() {
  if (!gameState.meteorActiveRocks.length) return;
  const cannon = getCannonOriginPx();
  const closest = [...gameState.meteorActiveRocks].sort(
    (a, b) => Math.hypot(a.xPx - cannon.x, a.yPx - cannon.y) - Math.hypot(b.xPx - cannon.x, b.yPx - cannon.y)
  )[0];
  const alertEl = $("#meteor-alert-banner");
  if (alertEl) {
    alertEl.hidden = false;
    alertEl.innerHTML = `💡 <b lang="ja">${escapeHtml(closest.entry.japanese)}</b> · <b>${escapeHtml(closest.readingDisplay)}</b> · <code>${escapeHtml(closest.canonicalRomaji)}</code>`;
    clearTimeout(alertEl._hideTimer);
    alertEl._hideTimer = setTimeout(() => { alertEl.hidden = true; }, 3200);
  }
  lockOntoMeteorRock(closest, true);
  if (typeof speakJapaneseText === "function" && closest.entry.japanese) {
    speakJapaneseText(closest.entry.japanese);
  }
  $("#meteor-input")?.focus({ preventScroll: true });
}

function finishMeteorGame(victory) {
  gameState.meteorEnded = true;
  stopAllGameTimers();
  renderGameSummary({
    title: victory ? "Đại dương sạch bóng! Đã săn hạ toàn bộ mục tiêu!" : "Khiên pháo đài đã cạn HP!",
    correctCount: gameState.meteorCorrectCount,
    totalCount: Math.max(1, gameState.meteorTotalTarget),
    mistakes: gameState.meteorMistakes,
    note: victory
      ? `Tuyệt đỉnh Bắn Cá! Bạn đạt Wave ${gameState.meteorWave} với ${Math.round(gameState.meteorHp)}% HP còn lại.`
      : "Những từ bạn để lọt đã được đưa vào hàng đợi Cần ôn (SRS) để luyện lại nhiều hơn.",
    replayHandler: () => {
      resetQuiz();
      renderQuiz();
    }
  });
}

/* ===== Fullscreen Toggle Helper (Native API + CSS Overlay Fallback) ===== */
function syncFullscreenButtons() {
  const activeEl = document.fullscreenElement || document.querySelector(".is-game-fullscreen");
  const isMeteorFs = Boolean(activeEl && activeEl.id === "game-stage-meteor");
  const isBossFs = Boolean(activeEl && activeEl.id === "boss-duel-shell");
  const mBtn = $("#meteor-fullscreen-btn");
  const bBtn = $("#boss-fullscreen-btn");
  if (mBtn) mBtn.textContent = isMeteorFs ? "🗗 Thu nhỏ" : "⛶ Phóng to";
  if (bBtn) bBtn.textContent = isBossFs ? "🗗 Thu nhỏ" : "⛶ Phóng to";
}

function toggleGameFullscreen(containerSel) {
  const el = $(containerSel);
  if (!el) return;
  const isCurrentlyNative = document.fullscreenElement === el;
  const isCurrentlyCss = el.classList.contains("is-game-fullscreen");

  if (isCurrentlyNative) {
    document.exitFullscreen?.().catch(() => {});
    el.classList.remove("is-game-fullscreen");
    syncFullscreenButtons();
    return;
  }
  if (isCurrentlyCss) {
    el.classList.remove("is-game-fullscreen");
    syncFullscreenButtons();
    return;
  }

  document.querySelectorAll(".is-game-fullscreen").forEach((other) => other.classList.remove("is-game-fullscreen"));
  if (el.requestFullscreen) {
    el.requestFullscreen().then(syncFullscreenButtons).catch(() => {
      el.classList.add("is-game-fullscreen");
      syncFullscreenButtons();
    });
  } else {
    el.classList.add("is-game-fullscreen");
    syncFullscreenButtons();
  }
}

/* =====================================================================
   NEW GAME 2: STAR WARS GALACTIC DUEL RPG (Trảm Ma Ngữ Vựng)
   - Dynamic multi-boss campaign: ~4 words = 1 Boss (1..6 escalating bosses)
   - Real Hero & Boss sprites standing on sunlit desert spaceport floor
   - Hero lunge + dual saber slash arcs + sparks + Force Lightning on hit
   - Stacked Blue Shield + Segmented Health bars above both fighters
   ===================================================================== */
const SW_BOSS_ROSTER = [
  { name: "Vanguard Trooper", title: "Chỉ huy Bão Trắng", sprite: "/img/boss-trooper.png?v=20261219-12", tint: "none", counterDmg: 21 },
  { name: "Shadow Inquisitor", title: "Pháp Quan Bóng Tối", sprite: "/img/boss-inquisitor.png?v=20261219-12", tint: "none", counterDmg: 23 },
  { name: "Cyber Commander", title: "Đô Đốc Người Máy", sprite: "/img/boss-trooper.png?v=20261219-12", tint: "hue-rotate(175deg) saturate(1.25)", counterDmg: 25 },
  { name: "Crimson Warlord", title: "Lãnh Chúa Huyết Kiếm", sprite: "/img/boss-inquisitor.png?v=20261219-12", tint: "hue-rotate(-14deg) saturate(1.45) contrast(1.08)", counterDmg: 27 },
  { name: "Void General", title: "Đại Tướng Hư Không", sprite: "/img/boss-trooper.png?v=20261219-12", tint: "hue-rotate(255deg) saturate(1.35)", counterDmg: 28 },
  { name: "Supreme Dark Lord", title: "Chúa Tể Ngân Hà · Trùm Cuối", sprite: "/img/boss-inquisitor.png?v=20261219-12", tint: "saturate(1.5) brightness(0.92) drop-shadow(0 0 18px rgba(239,68,68,0.85))", counterDmg: 30 }
];

function buildBossCampaignPlan(totalWords) {
  const n = Math.max(1, totalWords);
  // 1 Boss per ~4 words, clamped cleanly between 1 and 6 escalating bosses
  const bossCount = Math.max(1, Math.min(6, Math.ceil(n / 4)));
  const baseWords = Math.floor(n / bossCount);
  let remainder = n % bossCount;
  const plan = [];

  for (let i = 0; i < bossCount; i++) {
    const wordsForBoss = baseWords + (remainder > 0 ? 1 : 0);
    if (remainder > 0) remainder--;
    const template = i === bossCount - 1 && bossCount >= 3
      ? SW_BOSS_ROSTER[SW_BOSS_ROSTER.length - 1]
      : SW_BOSS_ROSTER[i % SW_BOSS_ROSTER.length];
    const isFinal = i === bossCount - 1 && bossCount >= 2;
    const rawHp = wordsForBoss * 38 * (isFinal ? 1.25 : 1);
    const maxHp = Math.max(80, Math.round(rawHp / 10) * 10);
    plan.push({
      ...template,
      tier: i + 1,
      isFinal,
      wordsQuota: wordsForBoss,
      maxHp,
      hp: maxHp,
      defeated: false
    });
  }
  return plan;
}

function setupBossBattle(entries) {
  const valid = entries.filter((e) => e.japanese?.trim() && e.vietnamese?.trim());
  gameState.bossQueue = valid.slice(0, 24).map((entry) => ({ entry, isWeakSpot: getWordSrs(entry.id).misses > 0 }));
  gameState.bossPlan = buildBossCampaignPlan(gameState.bossQueue.length);
  gameState.bossIndex = 0;
  gameState.bossHeroHp = 120;
  gameState.bossHeroMaxHp = 120;
  const activeBoss = gameState.bossPlan[0];
  gameState.bossEnemyMaxHp = activeBoss ? activeBoss.maxHp : 100;
  gameState.bossEnemyHp = gameState.bossEnemyMaxHp;
  gameState.bossFury = 1; // Start with 1 fury so player can try Force Shield or 50/50 early!
  gameState.bossShieldActive = false;
  gameState.bossDoubleActive = false;
  gameState.bossAnswered = false;
  gameState.bossCorrectCount = 0;
  gameState.bossTotalAsked = gameState.bossQueue.length;
  gameState.bossMistakes = [];
  gameState.bossTransitioning = false;
}

function renderBossQueueChips() {
  const box = $("#boss-queue-chips");
  if (!box || !Array.isArray(gameState.bossPlan)) return;
  box.innerHTML = gameState.bossPlan.map((b, i) => {
    const cls = b.defeated ? "is-dead" : i === gameState.bossIndex ? "is-current" : "is-upcoming";
    return `<span class="sw-q-chip ${cls}" title="${escapeHtml(b.name)} (${b.maxHp} HP)">${b.defeated ? "✕" : b.tier}</span>`;
  }).join("");
  if ($("#boss-campaign-label")) {
    const dead = gameState.bossPlan.filter((b) => b.defeated).length;
    $("#boss-campaign-label").textContent = `CHIẾN DỊCH GALACTIC DUEL · ${dead}/${gameState.bossPlan.length} BOSS ĐÃ HẠ (${gameState.bossTotalAsked} từ)`;
  }
}

function renderBossBattle() {
  const plan = gameState.bossPlan || [];
  if (gameState.bossTotalAsked < 2) {
    if ($("#boss-word")) $("#boss-word").textContent = "Chưa đủ từ vựng";
    if ($("#boss-reading")) $("#boss-reading").textContent = "Chọn sổ có ít nhất 2 từ có nghĩa Việt để đấu Boss Star Wars.";
    if ($("#boss-options")) $("#boss-options").innerHTML = "";
    updateGameHud("0 / 0", "--", 0);
    return;
  }

  const allDefeated = plan.length > 0 && plan.every((b) => b.defeated);
  if (allDefeated || (!gameState.bossQueue.length && !gameState.bossTransitioning)) {
    const killedCount = plan.filter((b) => b.defeated).length;
    renderGameSummary({
      title: `Chiến thắng! Đã hạ ${killedCount} / ${plan.length} Boss Ngân Hà!`,
      correctCount: gameState.bossCorrectCount,
      totalCount: Math.max(1, gameState.bossTotalAsked),
      mistakes: gameState.bossMistakes,
      note: "Những từ bạn chém hụt đã được ghi nhận thành Điểm Yếu (SRS) để quay lại ở các lượt đấu sau.",
      replayHandler: () => {
        resetQuiz();
        renderQuiz();
      }
    });
    return;
  }

  if (gameState.bossHeroHp <= 0) {
    renderGameSummary({
      title: "Chiến binh Kotoba đã ngã gục giữa hẻm núi!",
      correctCount: gameState.bossCorrectCount,
      totalCount: Math.max(1, gameState.bossTotalAsked),
      mistakes: gameState.bossMistakes,
      note: "Hãy tận dụng Khiên Force (1⚡) và Song Kiếm ×2 (2⚡) để hạ trọn chuỗi Boss!",
      replayHandler: () => {
        resetQuiz();
        renderQuiz();
      }
    });
    return;
  }

  const item = gameState.bossQueue.shift();
  gameState.bossCurrentEntry = item;
  gameState.bossAnswered = false;
  gameState.bossTransitioning = false;

  const boss = plan[Math.min(gameState.bossIndex, plan.length - 1)] || SW_BOSS_ROSTER[0];
  gameState.bossEnemyMaxHp = boss.maxHp;
  gameState.bossEnemyHp = boss.hp;

  const bossSprite = $("#sw-boss-sprite");
  const medallionImg = $("#boss-medallion-img");
  if (bossSprite) {
    bossSprite.src = boss.sprite;
    bossSprite.style.filter = boss.tint || "none";
    bossSprite.parentElement?.classList.remove("is-dead");
  }
  if (medallionImg) {
    medallionImg.src = boss.sprite;
    medallionImg.style.filter = boss.tint || "none";
  }
  if ($("#boss-monster-name")) $("#boss-monster-name").textContent = boss.name;
  if ($("#boss-stage-label")) $("#boss-stage-label").textContent = `BOSS ${boss.tier}/${plan.length} · ${boss.title}`;
  if ($("#boss-tier-badge")) $("#boss-tier-badge").textContent = String(boss.tier);

  renderBossQueueChips();
  updateBossBars();
  if ($("#boss-weak-tag")) $("#boss-weak-tag").hidden = !item.isWeakSpot;
  if ($("#boss-word")) $("#boss-word").textContent = item.entry.japanese;
  if ($("#boss-reading")) $("#boss-reading").textContent = item.entry.reading || "Chọn đúng nghĩa để vung song kiếm tấn công!";
  if ($("#boss-feedback")) $("#boss-feedback").textContent = "";

  const all = studyVocabulary().filter((e) => e.vietnamese?.trim() && e.id !== item.entry.id);
  const distractors = shuffled(all).slice(0, 3);
  gameState.bossOptions = shuffled([
    { entry: item.entry, correct: true },
    ...distractors.map((e) => ({ entry: e, correct: false }))
  ]);
  if ($("#boss-options")) {
    $("#boss-options").innerHTML = gameState.bossOptions.map((opt, idx) => `
      <button type="button" class="quiz-option sw-duel-opt" data-boss-opt="${idx}">
        <span class="sw-opt-idx">${idx + 1}</span>
        <span>${escapeHtml(opt.entry.vietnamese)}</span>
      </button>
    `).join("");
  }
  updateGameHud(`${gameState.bossCorrectCount} / ${gameState.bossTotalAsked}`, `BOSS ${boss.tier}/${plan.length}`, gameState.bossHeroHp / gameState.bossHeroMaxHp);
}

function updateBossBars() {
  const heroPct = Math.max(0, Math.round((gameState.bossHeroHp / Math.max(1, gameState.bossHeroMaxHp)) * 100));
  const enemyPct = Math.max(0, Math.round((gameState.bossEnemyHp / Math.max(1, gameState.bossEnemyMaxHp)) * 100));
  // Galaxy-of-Heroes dual stacked bars: upper 35% blue Protection Shield, lower 65% Health!
  const bossShieldPct = Math.max(0, Math.min(100, Math.round(((enemyPct - 65) / 35) * 100)));
  const bossHealthPct = Math.max(0, Math.min(100, Math.round((enemyPct / 65) * 100)));

  if ($("#boss-hero-hp-fill")) $("#boss-hero-hp-fill").style.width = `${heroPct}%`;
  if ($("#boss-hero-hp-text")) $("#boss-hero-hp-text").textContent = `HP ${gameState.bossHeroHp} / ${gameState.bossHeroMaxHp}`;
  if ($("#boss-enemy-hp-fill")) $("#boss-enemy-hp-fill").style.width = `${enemyPct}%`;
  if ($("#boss-enemy-hp-text")) $("#boss-enemy-hp-text").textContent = `HP ${gameState.bossEnemyHp} / ${gameState.bossEnemyMaxHp}`;

  if ($("#unit-hero-hp")) $("#unit-hero-hp").style.width = `${heroPct}%`;
  if ($("#unit-hero-shield")) $("#unit-hero-shield").style.width = gameState.bossShieldActive ? "100%" : "0%";
  if ($("#unit-boss-shield")) $("#unit-boss-shield").style.width = `${bossShieldPct}%`;
  if ($("#unit-boss-hp")) $("#unit-boss-hp").style.width = `${bossHealthPct}%`;

  if ($("#boss-fury-pips")) {
    $("#boss-fury-pips").textContent = `${"⚡".repeat(gameState.bossFury)}${"○".repeat(Math.max(0, 3 - gameState.bossFury))} ${gameState.bossFury}/3`;
  }

  const dbl = $("#boss-skill-double");
  const shd = $("#boss-skill-shield");
  const cut = $("#boss-skill-cut");
  if (dbl) {
    dbl.disabled = gameState.bossFury < 2 || gameState.bossDoubleActive;
    dbl.classList.toggle("is-armed", gameState.bossDoubleActive);
  }
  if (shd) {
    shd.disabled = gameState.bossFury < 1 || gameState.bossShieldActive;
    shd.classList.toggle("is-armed", gameState.bossShieldActive);
  }
  if (cut) cut.disabled = gameState.bossFury < 1 || gameState.bossAnswered;
}

function activateBossSkill(skill) {
  if (gameState.bossAnswered) return;
  if (skill === "double" && gameState.bossFury >= 2 && !gameState.bossDoubleActive) {
    gameState.bossFury -= 2;
    gameState.bossDoubleActive = true;
    playGameTone("ultimate");
    if ($("#boss-feedback")) $("#boss-feedback").textContent = "🔥 Đã kích hoạt Song Kiếm ×2 sát thương cho nhát chém tiếp theo!";
  } else if (skill === "shield" && gameState.bossFury >= 1 && !gameState.bossShieldActive) {
    gameState.bossFury -= 1;
    gameState.bossShieldActive = true;
    playGameTone("combo");
    if ($("#boss-feedback")) $("#boss-feedback").textContent = "🛡 Đã dựng Khiên Force — chặn đứng đòn phản công tiếp theo của Boss!";
  } else if (skill === "cut" && gameState.bossFury >= 1) {
    gameState.bossFury -= 1;
    playGameTone("slash");
    const wrongButtons = [...document.querySelectorAll("#boss-options [data-boss-opt]")]
      .filter((btn) => !gameState.bossOptions[Number(btn.dataset.bossOpt)]?.correct && !btn.disabled);
    shuffled(wrongButtons).slice(0, 2).forEach((btn) => { btn.disabled = true; btn.style.opacity = "0.26"; });
    if ($("#boss-feedback")) $("#boss-feedback").textContent = "🔍 Đã chém bay 2 đáp án nhiễu!";
  }
  updateBossBars();
}

function showBossFloatFx(text, isHeroHit = false, isCrit = false) {
  const layer = $("#boss-fx-layer");
  if (!layer) return;
  const fx = document.createElement("span");
  fx.className = `boss-dmg-float ${isHeroHit ? "is-hero-hit" : "is-boss-hit"} ${isCrit ? "is-crit" : ""}`;
  fx.textContent = text;
  layer.appendChild(fx);
  setTimeout(() => fx.remove(), 960);
}

function fireDuelSlashVfx(attackerIsHero, isCrit = false) {
  const stage = $("#sw-duel-stage");
  const svg = $("#sw-duel-fx-svg");
  const heroEl = $("#sw-fighter-hero");
  const bossEl = $("#sw-fighter-boss");
  if (!stage || !svg) return;

  const w = stage.clientWidth || 800;
  const h = stage.clientHeight || 340;
  svg.setAttribute("viewBox", `0 0 ${w} ${h}`);

  const fromX = attackerIsHero ? w * 0.30 : w * 0.72;
  const toX = attackerIsHero ? w * 0.72 : w * 0.28;
  const midY = h * 0.56;

  // Trigger physical dash lunge + hit recoil
  if (attackerIsHero) {
    heroEl?.classList.remove("is-hero-lunge");
    void heroEl?.offsetWidth;
    heroEl?.classList.add("is-hero-lunge");
    setTimeout(() => {
      bossEl?.classList.remove("is-struck-back");
      void bossEl?.offsetWidth;
      bossEl?.classList.add("is-struck-back");
      if (typeof appendLightningArc === "function") {
        appendLightningArc(svg, fromX + w * 0.14, midY - 10, toX, midY - 8, isCrit ? "#fbbf24" : "#38bdf8", {
          segments: 8, jitter: isCrit ? 24 : 15, finisher: isCrit, midColor: "#bbf7d0", striped: true, railColor: "#22c55e"
        });
      }
      // Twin diagonal lightsaber slash arcs right across Boss!
      const slash = document.createElement("span");
      slash.className = isCrit ? "sw-saber-slash is-crit" : "sw-saber-slash";
      slash.style.left = `${toX.toFixed(1)}px`;
      slash.style.top = `${midY.toFixed(1)}px`;
      $("#boss-fx-layer")?.appendChild(slash);
      setTimeout(() => slash.remove(), 420);
      stage.classList.remove("is-duel-flash");
      void stage.offsetWidth;
      stage.classList.add("is-duel-flash");
    }, 150);
  } else {
    bossEl?.classList.remove("is-boss-lunge");
    void bossEl?.offsetWidth;
    bossEl?.classList.add("is-boss-lunge");
    setTimeout(() => {
      heroEl?.classList.remove("is-hero-struck");
      void heroEl?.offsetWidth;
      heroEl?.classList.add("is-hero-struck");
      if (typeof appendLightningArc === "function") {
        appendLightningArc(svg, fromX - w * 0.12, midY - 6, toX, midY - 6, "#ef4444", {
          segments: 8, jitter: 20, finisher: false, midColor: "#fecdd3", striped: true, railColor: "#f87171"
        });
      }
      const slash = document.createElement("span");
      slash.className = "sw-saber-slash is-enemy";
      slash.style.left = `${toX.toFixed(1)}px`;
      slash.style.top = `${midY.toFixed(1)}px`;
      $("#boss-fx-layer")?.appendChild(slash);
      setTimeout(() => slash.remove(), 400);
    }, 150);
  }
}

function showBossBanner(text, tone = "victory") {
  const b = $("#sw-boss-banner");
  if (!b) return;
  b.hidden = false;
  b.className = `sw-boss-banner is-${tone}`;
  b.textContent = text;
  setTimeout(() => { b.hidden = true; }, 1150);
}

function handleBossAnswer(event) {
  const btn = event.target.closest("[data-boss-opt]");
  if (!btn || btn.disabled || gameState.bossAnswered || !gameState.bossCurrentEntry) return;
  gameState.bossAnswered = true;
  const opt = gameState.bossOptions[Number(btn.dataset.bossOpt)];
  const current = gameState.bossCurrentEntry;
  const plan = gameState.bossPlan || [];
  const activeBoss = plan[Math.min(gameState.bossIndex, plan.length - 1)] || SW_BOSS_ROSTER[0];

  const buttons = [...document.querySelectorAll("#boss-options [data-boss-opt]")];
  buttons.forEach((b, i) => {
    b.disabled = true;
    if (gameState.bossOptions[i]?.correct) b.classList.add("correct");
  });

  let delayMs = 980;

  if (opt?.correct) {
    btn.classList.add("correct");
    gameState.bossCorrectCount++;
    gameState.bossFury = Math.min(3, gameState.bossFury + 1);
    const isCrit = Boolean(gameState.bossDoubleActive || current.isWeakSpot);
    const mult = (gameState.bossDoubleActive ? 2 : 1) * (current.isWeakSpot ? 1.5 : 1);
    gameState.bossDoubleActive = false;
    const baseDmg = 35 + Math.min(24, gameState.combo * 8);
    const dmg = Math.round(baseDmg * mult);

    activeBoss.hp = Math.max(0, activeBoss.hp - dmg);
    gameState.bossEnemyHp = activeBoss.hp;
    addXp(18, "slash");
    recordWordMemory(current.entry.id, true);

    fireDuelSlashVfx(true, isCrit);
    showBossFloatFx(isCrit ? `CRIT -${dmg}!` : `-${dmg}`, false, isCrit);

    if (activeBoss.hp <= 0 && !activeBoss.defeated) {
      activeBoss.defeated = true;
      gameState.bossTransitioning = true;
      addXp(25, "finisher");
      gameState.bossFury = Math.min(3, gameState.bossFury + 1);
      $("#sw-fighter-boss")?.classList.add("is-dead");
      showBossBanner(`✦ HẠ GỤC ${activeBoss.name.toUpperCase()}! +25 XP`, "victory");
      if ($("#boss-feedback")) {
        $("#boss-feedback").textContent = `💥 Đã tiêu diệt ${activeBoss.name}! (+25 XP thưởng hạ Boss)`;
      }
      if (gameState.bossIndex + 1 < plan.length) {
        gameState.bossIndex++;
        delayMs = 1350;
      } else {
        delayMs = 1250;
      }
    } else if ($("#boss-feedback")) {
      $("#boss-feedback").textContent = `⚔️ Trúng đích! Gây ${dmg} sát thương${isCrit ? " CHÍ MẠNG" : ""} lên ${activeBoss.name}!`;
    }

    if (current.entry.id && typeof recordVocabReward === "function") {
      recordVocabReward({
        entryId: current.entry.id,
        gameMode: "boss-battle",
        combo: gameState.combo,
        remainingSeconds: 0,
        usedHint: false,
        isRetry: current.isWeakSpot
      }).then((res) => {
        if (res?.awardedPoints > 0) gameState.sessionPoints += res.awardedPoints;
      });
    }
  } else {
    btn.classList.add("incorrect");
    breakCombo("hit");
    recordWordMemory(current.entry.id, false);
    if (!gameState.bossMistakes.some((m) => m.id === current.entry.id)) {
      gameState.bossMistakes.push(current.entry);
    }
    const insertAt = Math.min(2, gameState.bossQueue.length);
    gameState.bossQueue.splice(insertAt, 0, { entry: current.entry, isWeakSpot: true });

    if (gameState.bossShieldActive) {
      gameState.bossShieldActive = false;
      fireDuelSlashVfx(false, false);
      showBossFloatFx("🛡 BLOCKED!", true, false);
      if ($("#boss-feedback")) $("#boss-feedback").textContent = `🛡 Khiên Force đã chặn đứng đòn phản công! Đáp án: ${current.entry.vietnamese}`;
    } else {
      const heroDmg = activeBoss.counterDmg || 20;
      gameState.bossHeroHp = Math.max(0, gameState.bossHeroHp - heroDmg);
      fireDuelSlashVfx(false, false);
      showBossFloatFx(`-${heroDmg} HP`, true, false);
      if ($("#boss-feedback")) $("#boss-feedback").textContent = `💥 Bị ${activeBoss.name} phản công -${heroDmg} HP! Đáp án: ${current.entry.vietnamese}`;
    }
  }

  renderBossQueueChips();
  updateBossBars();
  setTimeout(renderBossBattle, delayMs);
}

/* =====================================================================
   NEW GAME 3: Audio Listening Blitz (Thám Tử Âm Thanh)
   ===================================================================== */
function setupAudioBlitz(entries) {
  gameState.audioEntries = entries.filter((e) => e.japanese?.trim() && e.vietnamese?.trim()).slice(0, 20);
  gameState.audioIndex = 0;
  gameState.audioAnswered = false;
  gameState.audioCorrectCount = 0;
  gameState.audioMistakes = [];
}

function playCurrentAudioWord() {
  const entry = gameState.audioEntries[gameState.audioIndex];
  if (!entry) return;
  const textToSpeak = entry.reading?.trim() || entry.japanese;
  const viz = $("#audio-visualizer");
  if (viz) viz.classList.add("is-playing");
  if ("speechSynthesis" in window) {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(textToSpeak);
    u.lang = "ja-JP";
    u.rate = gameState.audioRate || 1;
    u.onend = () => viz?.classList.remove("is-playing");
    u.onerror = () => viz?.classList.remove("is-playing");
    window.speechSynthesis.speak(u);
  } else {
    setTimeout(() => viz?.classList.remove("is-playing"), 700);
  }
}

function renderAudioBlitz() {
  if (gameState.audioEntries.length < 2) {
    $("#audio-clue").textContent = "Cần ít nhất 2 từ có nghĩa tiếng Việt trong sổ để chơi Thám tử âm thanh.";
    $("#audio-options").innerHTML = "";
    $("#audio-reveal-card").hidden = true;
    $("#audio-next-btn").hidden = true;
    updateGameHud("0 / 0", "--", 0);
    return;
  }
  if (gameState.audioIndex >= gameState.audioEntries.length) {
    renderGameSummary({
      title: "Hoàn thành Thám tử âm thanh!",
      correctCount: gameState.audioCorrectCount,
      totalCount: gameState.audioEntries.length,
      mistakes: gameState.audioMistakes,
      note: "Luyện nghe trước khi nhìn chữ giúp kích hoạt trí nhớ thính giác và phản xạ giao tiếp.",
      replayHandler: () => {
        resetQuiz();
        renderQuiz();
      }
    });
    return;
  }

  const target = gameState.audioEntries[gameState.audioIndex];
  gameState.audioAnswered = false;
  $("#audio-clue").textContent = `Câu ${gameState.audioIndex + 1} / ${gameState.audioEntries.length}: Nghe phát âm và chọn đúng từ + nghĩa`;
  $("#audio-reveal-card").hidden = true;
  $("#audio-next-btn").hidden = true;
  $("#audio-feedback").textContent = "";

  const distractors = shuffled(gameState.audioEntries.filter((e) => e.id !== target.id)).slice(0, 3);
  gameState.audioOptions = shuffled([{ entry: target, correct: true }, ...distractors.map((e) => ({ entry: e, correct: false }))]);
  $("#audio-options").innerHTML = gameState.audioOptions.map((opt, idx) => `
    <button type="button" class="quiz-option" data-audio-opt="${idx}">
      <strong lang="ja">${escapeHtml(opt.entry.japanese)}</strong> — ${escapeHtml(opt.entry.vietnamese)}
    </button>
  `).join("");

  updateGameHud(`${gameState.audioIndex + 1} / ${gameState.audioEntries.length}`, `${gameState.audioRate}×`, 1);
  setTimeout(playCurrentAudioWord, 120);
}

function handleAudioOptionClick(event) {
  const btn = event.target.closest("[data-audio-opt]");
  if (!btn || btn.disabled || gameState.audioAnswered) return;
  gameState.audioAnswered = true;
  const opt = gameState.audioOptions[Number(btn.dataset.audioOpt)];
  const target = gameState.audioEntries[gameState.audioIndex];

  const buttons = [...$("#audio-options").querySelectorAll("[data-audio-opt]")];
  buttons.forEach((b, idx) => {
    b.disabled = true;
    if (gameState.audioOptions[idx]?.correct) b.classList.add("correct");
  });

  if (opt?.correct) {
    btn.classList.add("correct");
    gameState.audioCorrectCount++;
    const xp = addXp(15);
    recordWordMemory(target.id, true);
    $("#audio-feedback").textContent = `Chính xác! Tai nghe cực nhạy (+${xp} XP)`;
    if (target.id && typeof recordVocabReward === "function") {
      recordVocabReward({
        entryId: target.id,
        gameMode: "audio-blitz",
        combo: gameState.combo,
        remainingSeconds: 0,
        usedHint: false,
        isRetry: false
      }).then((res) => {
        if (res?.awardedPoints > 0) gameState.sessionPoints += res.awardedPoints;
      });
    }
  } else {
    btn.classList.add("incorrect");
    breakCombo("wrong");
    recordWordMemory(target.id, false);
    if (!gameState.audioMistakes.some((m) => m.id === target.id)) {
      gameState.audioMistakes.push(target);
    }
    $("#audio-feedback").textContent = `Chưa đúng rồi! Hãy nghe lại để neo âm thanh từ này.`;
  }

  $("#audio-reveal-ja").textContent = target.japanese;
  $("#audio-reveal-reading").textContent = target.reading || "";
  $("#audio-reveal-vi").textContent = target.vietnamese || "";
  $("#audio-reveal-example").textContent = target.example || "";
  $("#audio-reveal-card").hidden = false;
  $("#audio-next-btn").hidden = false;
  $("#audio-next-btn").textContent = gameState.audioIndex === gameState.audioEntries.length - 1 ? "Xem tổng kết →" : "Câu tiếp theo →";
}

/* =====================================================================
   NEW GAME 4: Memory Palace 3D (Cung Điện Ký Ức)
   ===================================================================== */
function setupMemoryPalace(entries) {
  const valid = entries.filter((e) => e.japanese?.trim() && e.vietnamese?.trim());
  gameState.memoryRounds = [];
  for (let i = 0; i < valid.length; i += 4) {
    const slice = valid.slice(i, i + 4);
    if (slice.length >= 2) gameState.memoryRounds.push(slice);
  }
  if (!gameState.memoryRounds.length && valid.length >= 2) {
    gameState.memoryRounds.push(valid);
  }
  gameState.memoryRoundIndex = 0;
  gameState.memoryFever = 0;
  gameState.memoryErrors = 0;
  gameState.memoryMistakes = [];
}

function renderMemoryPalace() {
  if (!gameState.memoryRounds.length) {
    $("#memory-grid").innerHTML = `<div class="no-results">Cần ít nhất 2 từ có nghĩa Việt để chơi Cung điện ký ức 3D.</div>`;
    $("#memory-round-info").textContent = "Chưa đủ từ vựng";
    $("#memory-phase-banner").hidden = true;
    updateGameHud("0 / 0", "--", 0);
    return;
  }
  $("#memory-phase-banner").hidden = false;
  startMemoryRound(gameState.memoryRoundIndex);
}

function startMemoryRound(roundIndex) {
  clearTimeout(gameState.memoryPeekTimer);
  gameState.memoryRoundIndex = roundIndex;
  const roundEntries = gameState.memoryRounds[roundIndex] || [];
  const cards = [];
  roundEntries.forEach((entry) => {
    cards.push({ uid: `mja-${entry.id}`, pairId: entry.id, side: "ja", primary: entry.japanese, secondary: entry.reading || "", entry, flipped: true, matched: false });
    cards.push({ uid: `mvi-${entry.id}`, pairId: entry.id, side: "vi", primary: entry.vietnamese, secondary: "Nghĩa Việt", entry, flipped: true, matched: false });
  });
  gameState.memoryCards = shuffled(cards);
  gameState.memoryPhase = "memorize";
  gameState.memoryFirstId = null;
  gameState.memoryLocked = true;
  gameState.memoryMatchedCount = 0;

  $("#memory-round-info").textContent = `Vòng ${roundIndex + 1} / ${gameState.memoryRounds.length} · ${roundEntries.length} cặp`;
  $("#memory-fever-pill").textContent = `✨ Chuỗi ×${Math.max(1, gameState.memoryFever + 1)}`;
  $("#memory-phase-banner").textContent = "👁 Ghi nhớ vị trí các thẻ trong 3 giây…";
  $("#memory-feedback").textContent = "Nhìn lướt vị trí mặt chữ trước khi thẻ úp xuống!";
  renderMemoryCardsDom();
  updateGameHud(`0 / ${roundEntries.length} cặp`, "3s nhớ", 1);

  gameState.memoryPeekTimer = setTimeout(() => {
    gameState.memoryCards.forEach((c) => { c.flipped = false; });
    gameState.memoryPhase = "play";
    gameState.memoryLocked = false;
    $("#memory-phase-banner").textContent = "🧠 Hãy lật các cặp thẻ Nhật – Việt đúng vị trí!";
    $("#memory-feedback").textContent = "Chạm thẻ để lật và ghép cặp.";
    renderMemoryCardsDom();
    updateGameHud(`0 / ${roundEntries.length} cặp`, "Đang chơi", 1);
  }, 3000);
}

function renderMemoryCardsDom() {
  const grid = $("#memory-grid");
  if (!grid) return;
  grid.innerHTML = gameState.memoryCards.map((card) => `
    <button type="button" class="memory-card-3d ${card.flipped || card.matched ? "is-flipped" : ""} ${card.matched ? "is-matched" : ""}" data-mem-uid="${escapeHtml(card.uid)}">
      <div class="memory-card-inner">
        <div class="memory-card-back"><span>言</span><small>KOTOBA</small></div>
        <div class="memory-card-front">
          <strong lang="${card.side === "ja" ? "ja" : "vi"}">${escapeHtml(card.primary)}</strong>
          <small lang="${card.side === "ja" ? "ja" : "vi"}">${escapeHtml(card.secondary)}</small>
        </div>
      </div>
    </button>
  `).join("");
}

function triggerMemoryPeek() {
  if (gameState.memoryPhase !== "play" || gameState.memoryLocked) return;
  gameState.memoryLocked = true;
  gameState.memoryCards.forEach((c) => { if (!c.matched) c.flipped = true; });
  renderMemoryCardsDom();
  playGameTone("flip");
  gameState.memoryPeekTimer = setTimeout(() => {
    gameState.memoryCards.forEach((c) => { if (!c.matched && c.uid !== gameState.memoryFirstId) c.flipped = false; });
    gameState.memoryLocked = false;
    renderMemoryCardsDom();
  }, 1500);
}

function handleMemoryCardClick(event) {
  const btn = event.target.closest("[data-mem-uid]");
  if (!btn || gameState.memoryLocked || gameState.memoryPhase !== "play") return;
  const uid = btn.dataset.memUid;
  const card = gameState.memoryCards.find((c) => c.uid === uid);
  if (!card || card.matched || card.flipped) return;

  card.flipped = true;
  playGameTone("flip");
  btn.classList.add("is-flipped");
  if (card.side === "ja" && typeof speakJapaneseText === "function" && "speechSynthesis" in window) {
    speakJapaneseText(card.entry.reading || card.entry.japanese);
  }

  if (!gameState.memoryFirstId) {
    gameState.memoryFirstId = uid;
    return;
  }

  const first = gameState.memoryCards.find((c) => c.uid === gameState.memoryFirstId);
  const firstBtn = $("#memory-grid").querySelector(`[data-mem-uid="${CSS.escape(gameState.memoryFirstId)}"]`);
  gameState.memoryFirstId = null;

  if (first && first.pairId === card.pairId && first.side !== card.side) {
    first.matched = true;
    card.matched = true;
    gameState.memoryMatchedCount++;
    gameState.memoryFever++;
    const earned = addXp(14);
    recordWordMemory(card.entry.id, true);
    $("#memory-fever-pill").textContent = `✨ Chuỗi ×${gameState.memoryFever + 1}`;
    $("#memory-feedback").textContent = `Chuẩn xác! Ghép đúng "${card.entry.japanese}" (+${earned} XP)`;
    renderMemoryCardsDom();

    if (card.entry.id && typeof recordVocabReward === "function") {
      recordVocabReward({
        entryId: card.entry.id,
        gameMode: "memory-palace",
        combo: gameState.combo,
        remainingSeconds: 0,
        usedHint: false,
        isRetry: false
      }).then((res) => {
        if (res?.awardedPoints > 0) gameState.sessionPoints += res.awardedPoints;
      });
    }

    const totalPairs = gameState.memoryRounds[gameState.memoryRoundIndex].length;
    updateGameHud(`${gameState.memoryMatchedCount} / ${totalPairs} cặp`, "Đang chơi", 1);

    if (gameState.memoryMatchedCount >= totalPairs) {
      if (gameState.memoryRoundIndex + 1 < gameState.memoryRounds.length) {
        $("#memory-feedback").textContent = "Tuyệt đỉnh! Đang mở Cung điện vòng tiếp theo…";
        setTimeout(() => startMemoryRound(gameState.memoryRoundIndex + 1), 850);
      } else {
        const totalAll = gameState.memoryRounds.reduce((acc, r) => acc + r.length, 0);
        renderGameSummary({
          title: "Hoàn thành Cung điện ký ức 3D!",
          correctCount: Math.max(0, totalAll - gameState.memoryErrors),
          totalCount: totalAll,
          mistakes: gameState.memoryMistakes,
          note: "Ghi nhớ vị trí không gian kết hợp âm thanh giúp nhớ từ vựng lâu gấp 2 lần.",
          replayHandler: () => {
            resetQuiz();
            renderQuiz();
          }
        });
      }
    }
  } else {
    gameState.memoryErrors++;
    gameState.memoryFever = 0;
    breakCombo("wrong");
    if (first) {
      recordWordMemory(first.entry.id, false);
      if (!gameState.memoryMistakes.some((m) => m.id === first.entry.id)) gameState.memoryMistakes.push(first.entry);
    }
    $("#memory-fever-pill").textContent = `✨ Chuỗi ×1`;
    $("#memory-feedback").textContent = "Chưa khớp rồi, hãy nhớ lại vị trí thẻ vừa lật nhé!";
    gameState.memoryLocked = true;
    firstBtn?.classList.add("is-wrong");
    btn.classList.add("is-wrong");
    setTimeout(() => {
      if (first) first.flipped = false;
      card.flipped = false;
      gameState.memoryLocked = false;
      renderMemoryCardsDom();
    }, 650);
  }
}

/* ===== 1. Speed Quiz ===== */
function renderSpeedQuiz() {
  if (baseRenderQuiz) baseRenderQuiz();
  const entries = state.quizRound === "retry" ? state.quizRetryEntries : state.quizEntries;
  if (state.quizCompleted) {
    renderGameSummary({
      title: "Hoàn thành Phản xạ nhanh!",
      correctCount: state.quizCorrectCount,
      totalCount: state.quizEntries.length,
      mistakes: state.quizMistakeEntries,
      note: "Các từ sai đã được ôn lại ngay trong ván để ghi nhớ sâu hơn.",
      replayHandler: () => {
        resetQuiz();
        renderQuiz();
      }
    });
    return;
  }
  if (state.quizRound === "initial" && state.quizEntries.length < 2) {
    updateGameHud("0 / 0", "--", 0);
    return;
  }

  const label = state.quizRound === "retry"
    ? `Ôn sai ${state.quizIndex + 1}/${entries.length}`
    : `${state.quizIndex + 1} / ${entries.length}`;
  startSpeedCountdown(label);
}

function startSpeedCountdown(progressLabel) {
  clearInterval(gameState.speedTimerId);
  gameState.speedRemainingMs = gameState.speedMaxMs;
  updateGameHud(progressLabel, "12s", 1);

  gameState.speedTimerId = setInterval(() => {
    if (state.vocabTab !== "quiz" || gameState.mode !== "speed-quiz" || state.quizAnswered || state.quizCompleted) {
      clearInterval(gameState.speedTimerId);
      return;
    }
    gameState.speedRemainingMs = Math.max(0, gameState.speedRemainingMs - 200);
    const sec = Math.ceil(gameState.speedRemainingMs / 1000);
    updateGameHud(progressLabel, `${sec}s`, gameState.speedRemainingMs / gameState.speedMaxMs);
    if (gameState.speedRemainingMs <= 0) {
      clearInterval(gameState.speedTimerId);
      handleSpeedTimeout();
    }
  }, 200);
}

function handleSpeedTimeout() {
  if (state.quizAnswered || state.quizCompleted) return;
  state.quizAnswered = true;
  state.quizLastAnswerCorrect = false;
  breakCombo();
  const correct = state.quizOptions.find((item) => item.correct)?.entry;
  if (correct?.id) recordWordMemory(correct.id, false);
  const buttons = [...$("#quiz-options").querySelectorAll(".quiz-option")];
  buttons.forEach((btn, idx) => {
    btn.disabled = true;
    if (state.quizOptions[idx]?.correct) btn.classList.add("correct");
  });
  if (correct && state.quizRound === "initial" && !state.quizMistakeEntries.some((item) => item.id === correct.id)) {
    state.quizMistakeEntries.push(correct);
  }
  $("#quiz-feedback").textContent = `Hết giờ! Đáp án đúng là: ${correct?.vietnamese || correct?.japanese || ""}`;
  $("#quiz-next").disabled = false;
  updateGameHud($("#quiz-progress").textContent, "0s", 0);
}

const baseAnswerQuiz = typeof answerQuiz === "function" ? answerQuiz : null;
answerQuiz = function (event) {
  if (gameState.mode !== "speed-quiz") return;
  const wasAnswered = state.quizAnswered;
  if (baseAnswerQuiz) baseAnswerQuiz(event);
  if (!wasAnswered && state.quizAnswered) {
    clearInterval(gameState.speedTimerId);
    const answeredEntry = state.quizOptions.find((item) => item.correct)?.entry;
    if (state.quizLastAnswerCorrect) {
      const speedBonus = Math.ceil(gameState.speedRemainingMs / 1000) * 2;
      const gained = addXp(10 + speedBonus);
      if (answeredEntry?.id) recordWordMemory(answeredEntry.id, true);
      $("#quiz-feedback").textContent = `${$("#quiz-feedback").textContent} (+${gained} XP)`;
      if (answeredEntry?.id && typeof recordVocabReward === "function") {
        recordVocabReward({
          entryId: answeredEntry.id,
          gameMode: "speed-quiz",
          combo: gameState.combo,
          remainingSeconds: Math.ceil(gameState.speedRemainingMs / 1000),
          usedHint: false,
          isRetry: state.quizRound === "retry"
        }).then((res) => {
          if (res?.awardedPoints > 0) gameState.sessionPoints += res.awardedPoints;
        });
      }
    } else {
      if (answeredEntry?.id) recordWordMemory(answeredEntry.id, false);
      breakCombo();
    }
    updateGameHud($("#quiz-progress").textContent, `${Math.ceil(gameState.speedRemainingMs / 1000)}s`, gameState.speedRemainingMs / gameState.speedMaxMs);
  }
};

/* ===== 2. Match Pairs ===== */
function setupMatchGame(allEntries) {
  const valid = allEntries.filter((e) => e.japanese?.trim() && e.vietnamese?.trim());
  gameState.matchRounds = [];
  for (let i = 0; i < valid.length; i += 6) {
    const slice = valid.slice(i, i + 6);
    if (slice.length >= 2) gameState.matchRounds.push(slice);
  }
  if (!gameState.matchRounds.length && valid.length >= 2) {
    gameState.matchRounds.push(valid);
  }
  gameState.matchRoundIndex = 0;
  gameState.matchMoves = 0;
  gameState.matchErrors = 0;
  gameState.matchMistakes = [];
  gameState.matchElapsedSec = 0;
}

function renderMatchGame() {
  if (!gameState.matchRounds.length) {
    $("#match-grid").innerHTML = `<div class="no-results">Cần ít nhất 2 từ có nghĩa tiếng Việt trong sổ đã chọn để chơi Ghép thẻ.</div>`;
    $("#match-round-info").textContent = "Chưa đủ từ vựng";
    $("#match-feedback").textContent = "";
    updateGameHud("0 / 0", "--", 0);
    return;
  }
  startMatchRound(gameState.matchRoundIndex);
}

function startMatchRound(roundIndex) {
  clearInterval(gameState.matchTimerId);
  gameState.matchRoundIndex = roundIndex;
  const roundEntries = gameState.matchRounds[roundIndex] || [];
  const cards = [];
  roundEntries.forEach((entry) => {
    cards.push({ uid: `ja-${entry.id}`, pairId: entry.id, side: "ja", primary: entry.japanese, secondary: entry.reading || "", entry });
    cards.push({ uid: `vi-${entry.id}`, pairId: entry.id, side: "vi", primary: entry.vietnamese, secondary: "Nghĩa Việt", entry });
  });
  gameState.matchCards = shuffled(cards);
  gameState.matchSelectedId = null;
  gameState.matchMatchedCount = 0;
  gameState.matchLocked = false;

  $("#match-round-info").textContent = `Vòng ${roundIndex + 1} / ${gameState.matchRounds.length} · ${roundEntries.length} cặp từ`;
  $("#match-feedback").textContent = "Chọn một thẻ tiếng Nhật và thẻ nghĩa tiếng Việt tương ứng.";
  $("#match-grid").innerHTML = gameState.matchCards.map((card) => `
    <button type="button" class="match-card" data-match-uid="${escapeHtml(card.uid)}">
      <strong ${card.side === "ja" ? 'lang="ja"' : ""}>${escapeHtml(card.primary)}</strong>
      <small>${escapeHtml(card.secondary)}</small>
    </button>
  `).join("");

  updateGameHud(`0 / ${roundEntries.length} cặp`, `${gameState.matchElapsedSec}s`, 1);
  gameState.matchTimerId = setInterval(() => {
    if (state.vocabTab !== "quiz" || gameState.mode !== "match-pairs") {
      clearInterval(gameState.matchTimerId);
      return;
    }
    gameState.matchElapsedSec++;
    updateGameHud(`${gameState.matchMatchedCount} / ${roundEntries.length} cặp`, `${gameState.matchElapsedSec}s`, 1);
  }, 1000);
}

function handleMatchCardClick(event) {
  const button = event.target.closest("[data-match-uid]");
  if (!button || gameState.matchLocked || button.classList.contains("is-matched")) return;
  const uid = button.dataset.matchUid;
  const card = gameState.matchCards.find((item) => item.uid === uid);
  if (!card) return;

  if (!gameState.matchSelectedId) {
    gameState.matchSelectedId = uid;
    button.classList.add("is-selected");
    playGameTone("click");
    return;
  }

  if (gameState.matchSelectedId === uid) {
    gameState.matchSelectedId = null;
    button.classList.remove("is-selected");
    return;
  }

  const firstCard = gameState.matchCards.find((item) => item.uid === gameState.matchSelectedId);
  const firstBtn = $("#match-grid").querySelector(`[data-match-uid="${CSS.escape(gameState.matchSelectedId)}"]`);
  gameState.matchMoves++;
  gameState.matchSelectedId = null;

  if (firstCard && firstCard.pairId === card.pairId && firstCard.side !== card.side) {
    firstBtn?.classList.remove("is-selected");
    firstBtn?.classList.add("is-matched");
    button.classList.add("is-matched");
    gameState.matchMatchedCount++;
    const earned = addXp(12);
    recordWordMemory(card.entry.id, true);
    const totalPairs = gameState.matchRounds[gameState.matchRoundIndex].length;
    $("#match-feedback").textContent = `Chuẩn xác! Ghép đúng "${card.entry.japanese}" (+${earned} XP)`;
    if (card.entry?.id && typeof recordVocabReward === "function") {
      recordVocabReward({
        entryId: card.entry.id,
        gameMode: "match-pairs",
        combo: gameState.combo,
        remainingSeconds: 0,
        usedHint: false,
        isRetry: false
      }).then((res) => {
        if (res?.awardedPoints > 0) gameState.sessionPoints += res.awardedPoints;
      });
    }
    updateGameHud(`${gameState.matchMatchedCount} / ${totalPairs} cặp`, `${gameState.matchElapsedSec}s`, 1);

    if (gameState.matchMatchedCount >= totalPairs) {
      if (gameState.matchRoundIndex + 1 < gameState.matchRounds.length) {
        $("#match-feedback").textContent = "Tuyệt vời! Đang mở vòng ghép thẻ tiếp theo…";
        setTimeout(() => startMatchRound(gameState.matchRoundIndex + 1), 850);
      } else {
        const totalAllPairs = gameState.matchRounds.reduce((acc, r) => acc + r.length, 0);
        const correctEstimate = Math.max(0, totalAllPairs - gameState.matchErrors);
        renderGameSummary({
          title: `Hoàn thành Ghép thẻ trong ${gameState.matchElapsedSec} giây!`,
          correctCount: correctEstimate,
          totalCount: totalAllPairs,
          mistakes: gameState.matchMistakes,
          note: `Tổng số lượt lật: ${gameState.matchMoves}.`,
          replayHandler: () => {
            resetQuiz();
            renderQuiz();
          }
        });
      }
    }
  } else {
    gameState.matchErrors++;
    breakCombo();
    if (firstCard) {
      recordWordMemory(firstCard.entry.id, false);
      if (!gameState.matchMistakes.some((m) => m.id === firstCard.entry.id)) {
        gameState.matchMistakes.push(firstCard.entry);
      }
    }
    gameState.matchLocked = true;
    firstBtn?.classList.remove("is-selected");
    firstBtn?.classList.add("is-wrong");
    button.classList.add("is-wrong");
    $("#match-feedback").textContent = "Chưa khớp rồi, thử lại nhé!";
    setTimeout(() => {
      firstBtn?.classList.remove("is-wrong");
      button.classList.remove("is-wrong");
      gameState.matchLocked = false;
    }, 480);
  }
}

/* ===== 3. Typing Sprint (Gõ nhanh cứu núi) ===== */
function setupTypingGame() {
  const all = prioritizeEntriesBySrs(studyVocabulary());
  const filtered = all.filter((entry) =>
    gameState.typingMode === "reading"
      ? (entry.reading || entry.japanese)?.trim()
      : entry.vietnamese?.trim()
  );
  gameState.typingEntries = filtered;
  gameState.typingIndex = 0;
  gameState.typingHintCount = 0;
  gameState.typingCorrect = 0;
  gameState.typingMistakes = [];
}

function renderTypingGame() {
  if (!gameState.typingEntries.length) {
    $("#typing-word").textContent = "Chưa đủ dữ liệu";
    $("#typing-sub").textContent = "Hãy chọn sổ có từ vựng (cách đọc hoặc nghĩa Việt) để chơi.";
    $("#typing-input").disabled = true;
    updateGameHud("0 / 0", "--", 0);
    return;
  }
  if (gameState.typingIndex >= gameState.typingEntries.length) {
    renderGameSummary({
      title: "Bạn đã leo tới đỉnh Phú Sĩ!",
      correctCount: gameState.typingCorrect,
      totalCount: gameState.typingEntries.length,
      mistakes: gameState.typingMistakes,
      note: "Luyện gõ chủ động giúp phản xạ nhớ mặt chữ và cách đọc nhanh gấp đôi.",
      replayHandler: () => {
        resetQuiz();
        renderQuiz();
      }
    });
    return;
  }

  const entry = gameState.typingEntries[gameState.typingIndex];
  const progressPct = Math.round((gameState.typingIndex / gameState.typingEntries.length) * 100);
  $("#typing-climber-fill").style.width = `${progressPct}%`;
  $("#typing-climber-avatar").textContent = `🧗 ${progressPct}%`;
  $("#typing-word").textContent = entry.japanese;
  $("#typing-sub").textContent = gameState.typingMode === "reading"
    ? `Nghĩa: ${entry.vietnamese || "Gõ cách đọc Hiragana/Katakana"}`
    : `Cách đọc: ${entry.reading || "Gõ nghĩa tiếng Việt"}`;
  $("#typing-input").disabled = false;
  $("#typing-input").value = "";
  $("#typing-input").focus();
  $("#typing-hint-box").hidden = true;
  $("#typing-feedback").textContent = "";
  gameState.typingHintCount = 0;
  updateGameHud(`${gameState.typingIndex + 1} / ${gameState.typingEntries.length}`, "∞", 1);
}

function expectedTypingAnswer(entry) {
  return gameState.typingMode === "reading"
    ? (entry.reading || entry.japanese || "").trim()
    : (entry.vietnamese || "").trim();
}

function normalizeAnswerText(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/[.,;!?()（）「」]/g, "");
}

function submitTypingAnswer(event) {
  event.preventDefault();
  const entry = gameState.typingEntries[gameState.typingIndex];
  if (!entry) return;
  const userValue = normalizeAnswerText($("#typing-input").value);
  if (!userValue) return;

  const expectedRaw = expectedTypingAnswer(entry);
  const candidates = expectedRaw.split(/[;,/・]/).map(normalizeAnswerText).filter(Boolean);
  const isMatch = candidates.includes(userValue) || normalizeAnswerText(expectedRaw) === userValue;

  if (isMatch) {
    gameState.typingCorrect++;
    const usedHint = gameState.typingHintCount > 0;
    const earned = addXp(15);
    recordWordMemory(entry.id, true);
    $("#typing-feedback").textContent = `Chính xác! "${expectedRaw}" (+${earned} XP)`;
    if (entry.id && typeof recordVocabReward === "function") {
      recordVocabReward({
        entryId: entry.id,
        gameMode: "typing-sprint",
        combo: gameState.combo,
        remainingSeconds: 0,
        usedHint,
        isRetry: false
      }).then((res) => {
        if (res?.awardedPoints > 0) gameState.sessionPoints += res.awardedPoints;
      });
    }
    gameState.typingIndex++;
    setTimeout(renderTypingGame, 550);
  } else {
    breakCombo();
    recordWordMemory(entry.id, false);
    if (!gameState.typingMistakes.some((m) => m.id === entry.id)) {
      gameState.typingMistakes.push(entry);
    }
    $("#typing-feedback").textContent = "Chưa khớp — thử xem gợi ý hoặc kiểm tra chính tả nhé.";
  }
}

function revealTypingHint() {
  const entry = gameState.typingEntries[gameState.typingIndex];
  if (!entry) return;
  const expected = expectedTypingAnswer(entry);
  gameState.typingHintCount = Math.min(expected.length, gameState.typingHintCount + 2);
  const revealed = expected.slice(0, gameState.typingHintCount);
  const masked = "•".repeat(Math.max(0, expected.length - gameState.typingHintCount));
  $("#typing-hint-box").textContent = `Gợi ý: ${revealed}${masked} (${expected.length} ký tự)`;
  $("#typing-hint-box").hidden = false;
}

function skipTypingWord() {
  const entry = gameState.typingEntries[gameState.typingIndex];
  if (!entry) return;
  breakCombo();
  recordWordMemory(entry.id, false);
  if (!gameState.typingMistakes.some((m) => m.id === entry.id)) {
    gameState.typingMistakes.push(entry);
  }
  $("#typing-feedback").textContent = `Đáp án là: ${expectedTypingAnswer(entry)}`;
  gameState.typingIndex++;
  setTimeout(renderTypingGame, 700);
}

/* ===== 4. Kana / Word Scramble ===== */
function setupScrambleGame() {
  const all = prioritizeEntriesBySrs(studyVocabulary());
  const valid = all.filter((e) => (e.reading && e.reading.trim().length >= 2) || (e.vietnamese && e.vietnamese.trim().length >= 2));
  gameState.scrambleEntries = valid;
  gameState.scrambleIndex = 0;
  gameState.scrambleCorrect = 0;
  gameState.scrambleMistakes = [];
  gameState.scrambleCompleted = false;
}

function buildScrambleTokens(entry) {
  const reading = (entry.reading || "").trim();
  if (reading.length >= 2) {
    return {
      tokens: [...reading],
      promptSub: `Nghĩa: ${entry.vietnamese || "Ghép cách đọc Hiragana/Katakana"}`
    };
  }
  const words = (entry.vietnamese || "").trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return {
      tokens: words,
      promptSub: "Sắp xếp thành nghĩa tiếng Việt đúng"
    };
  }
  return {
    tokens: [...(entry.vietnamese || entry.japanese || "").trim()],
    promptSub: "Ghép ký tự thành đáp án đúng"
  };
}

function renderScrambleGame() {
  if (!gameState.scrambleEntries.length) {
    $("#scramble-word").textContent = "Chưa đủ từ vựng";
    $("#scramble-sub").textContent = "Hãy chọn sổ có từ vựng có cách đọc hoặc nghĩa để chơi Đảo chữ.";
    $("#scramble-slots").innerHTML = "";
    $("#scramble-bank").innerHTML = "";
    updateGameHud("0 / 0", "--", 0);
    return;
  }
  if (gameState.scrambleIndex >= gameState.scrambleEntries.length) {
    renderGameSummary({
      title: "Hoàn thành Đảo chữ ghép từ!",
      correctCount: gameState.scrambleCorrect,
      totalCount: gameState.scrambleEntries.length,
      mistakes: gameState.scrambleMistakes,
      note: "Bạn đã luyện nhận diện từng âm tiết Kana và cấu trúc nghĩa của từ.",
      replayHandler: () => {
        resetQuiz();
        renderQuiz();
      }
    });
    return;
  }

  const entry = gameState.scrambleEntries[gameState.scrambleIndex];
  const { tokens, promptSub } = buildScrambleTokens(entry);
  gameState.scrambleTargetTokens = tokens;
  gameState.scrambleBank = shuffled(tokens.map((text, idx) => ({ id: idx, text, used: false })));
  gameState.scramblePicked = [];
  gameState.scrambleUsedHint = false;

  $("#scramble-word").textContent = entry.japanese;
  $("#scramble-sub").textContent = promptSub;
  $("#scramble-feedback").textContent = "";
  renderScrambleTiles();
  updateGameHud(`${gameState.scrambleIndex + 1} / ${gameState.scrambleEntries.length}`, "∞", 1);
}

function renderScrambleTiles() {
  $("#scramble-slots").innerHTML = gameState.scramblePicked.length
    ? gameState.scramblePicked.map((item, pos) => `
        <button type="button" class="scramble-tile is-picked" data-slot-pos="${pos}">${escapeHtml(item.text)}</button>
      `).join("")
    : `<span style="color:#464964;font-size:12.5px">Chạm vào các mảnh bên dưới theo đúng thứ tự…</span>`;

  $("#scramble-bank").innerHTML = gameState.scrambleBank.map((item) => `
    <button type="button" class="scramble-tile" data-bank-id="${item.id}" ${item.used ? "disabled" : ""}>${escapeHtml(item.text)}</button>
  `).join("");
}

function pickScrambleTile(event) {
  const button = event.target.closest("[data-bank-id]");
  if (!button) return;
  const id = Number(button.dataset.bankId);
  const tile = gameState.scrambleBank.find((t) => t.id === id);
  if (!tile || tile.used) return;
  tile.used = true;
  gameState.scramblePicked.push(tile);
  playGameTone("click");
  renderScrambleTiles();
}

function unpickScrambleSlot(event) {
  const button = event.target.closest("[data-slot-pos]");
  if (!button) return;
  const pos = Number(button.dataset.slotPos);
  const [removed] = gameState.scramblePicked.splice(pos, 1);
  if (removed) {
    const bankItem = gameState.scrambleBank.find((t) => t.id === removed.id);
    if (bankItem) bankItem.used = false;
  }
  renderScrambleTiles();
}

function clearScrambleSelection() {
  gameState.scramblePicked = [];
  gameState.scrambleBank.forEach((t) => { t.used = false; });
  renderScrambleTiles();
}

function hintScrambleNext() {
  const nextPos = gameState.scramblePicked.length;
  if (nextPos >= gameState.scrambleTargetTokens.length) return;
  gameState.scrambleUsedHint = true;
  const expectedText = gameState.scrambleTargetTokens[nextPos];
  const candidate = gameState.scrambleBank.find((t) => !t.used && t.text === expectedText);
  if (candidate) {
    candidate.used = true;
    gameState.scramblePicked.push(candidate);
    playGameTone("click");
    renderScrambleTiles();
  }
}

function checkScrambleAnswer() {
  const entry = gameState.scrambleEntries[gameState.scrambleIndex];
  if (!entry) return;
  const userStr = gameState.scramblePicked.map((t) => t.text).join("");
  const targetStr = gameState.scrambleTargetTokens.join("");
  if (userStr === targetStr) {
    gameState.scrambleCorrect++;
    const earned = addXp(14);
    recordWordMemory(entry.id, true);
    $("#scramble-feedback").textContent = `Chuẩn xác! "${entry.reading || entry.vietnamese}" (+${earned} XP)`;
    if (entry.id && typeof recordVocabReward === "function") {
      recordVocabReward({
        entryId: entry.id,
        gameMode: "kana-scramble",
        combo: gameState.combo,
        remainingSeconds: 0,
        usedHint: Boolean(gameState.scrambleUsedHint),
        isRetry: false
      }).then((res) => {
        if (res?.awardedPoints > 0) gameState.sessionPoints += res.awardedPoints;
      });
    }
    gameState.scrambleIndex++;
    setTimeout(renderScrambleGame, 650);
  } else {
    breakCombo();
    recordWordMemory(entry.id, false);
    if (!gameState.scrambleMistakes.some((m) => m.id === entry.id)) {
      gameState.scrambleMistakes.push(entry);
    }
    $("#scramble-feedback").textContent = "Thứ tự chưa đúng rồi — hãy điều chỉnh lại nhé!";
  }
}
