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

  // Meteor Defense state
  meteorRafId: null,
  meteorLastTs: 0,
  meteorPaused: false,
  meteorAnswerMode: "vietnamese",
  meteorSpeedMode: "normal",
  meteorTapMode: false,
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
  meteorNextSpawnDelay: 1800,
  meteorEnded: false,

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

  // New Game 1: Meteor Defense
  $("#meteor-answer-mode")?.addEventListener("change", (event) => {
    gameState.meteorAnswerMode = event.target.value;
    resetQuiz();
    renderQuiz();
  });
  $("#meteor-speed-mode")?.addEventListener("change", (event) => {
    gameState.meteorSpeedMode = event.target.value;
  });
  $("#meteor-tap-toggle")?.addEventListener("click", () => {
    gameState.meteorTapMode = !gameState.meteorTapMode;
    const btn = $("#meteor-tap-toggle");
    if (btn) {
      btn.setAttribute("aria-pressed", String(gameState.meteorTapMode));
      btn.textContent = gameState.meteorTapMode ? "📱 Chạm nhanh: Bật" : "📱 Chạm nhanh: Tắt";
    }
    renderMeteorQuickTapOptions();
  });
  $("#meteor-pause-btn")?.addEventListener("click", toggleMeteorPause);
  $("#meteor-restart-btn")?.addEventListener("click", () => {
    resetQuiz();
    renderQuiz();
  });
  $("#meteor-ult-btn")?.addEventListener("click", triggerMeteorUltimate);
  $("#meteor-hint-btn")?.addEventListener("click", showMeteorHint);
  $("#meteor-input")?.addEventListener("input", handleMeteorLiveInput);
  $("#meteor-form")?.addEventListener("submit", (event) => {
    event.preventDefault();
    handleMeteorLiveInput(true);
  });
  $("#meteor-tap-options")?.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-meteor-tap]");
    if (!btn) return;
    const val = btn.dataset.meteorTap;
    if (val) {
      $("#meteor-input").value = val;
      handleMeteorLiveInput(true);
    }
  });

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
      scheduleNote(920, 0, 0.12, "sawtooth", 0.055, 290);
      scheduleNote(1280, 0.03, 0.09, "triangle", 0.05, 620);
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
    btn.classList.toggle("is-active", btn.dataset.gameMode === mode);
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
  summary.innerHTML = `
    <div class="quiz-result-heading">
      <p class="eyebrow">TỔNG KẾT MINI-GAME</p>
      <div class="game-stars">${stars}</div>
      <h3>${escapeHtml(title)}</h3>
    </div>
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

  if (typeof recordGameSessionBonus === "function") {
    recordGameSessionBonus({ gameMode: gameState.mode, correctCount: Math.min(correctCount, totalCount), totalCount }).then((res) => {
      if (!res) return;
      const bonus = Number(res.awardedPoints) || 0;
      const totalSession = gameState.sessionPoints + bonus;
      const el = $("#summary-reward-points");
      const noteEl = $("#summary-reward-note");
      if (el) el.textContent = `+${totalSession}`;
      if (noteEl) {
        noteEl.textContent = bonus > 0
          ? `Gồm +${bonus} điểm thưởng độ chính xác · Ví: ${res.pointsBalance} điểm`
          : `Ví hiện tại: ${res.pointsBalance} điểm`;
      }
    });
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
   NEW GAME 1: Meteor Defense (Thiên Thạch Hán Tự)
   ===================================================================== */
function normalizeLooseVi(value) {
  return normalizeAnswerText(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d");
}

function getMeteorExpectedAnswer(entry) {
  if (gameState.meteorAnswerMode === "reading") return (entry.reading || entry.japanese || "").trim();
  if (gameState.meteorAnswerMode === "japanese") return (entry.japanese || "").trim();
  return (entry.vietnamese || "").trim();
}

function setupMeteorGame(entries) {
  const valid = entries.filter((entry) => getMeteorExpectedAnswer(entry));
  gameState.meteorQueue = valid.slice(0, 24);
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
  gameState.meteorSpawnCooldown = 350;
  gameState.meteorLastTs = 0;
}

function renderMeteorGame() {
  const rocksLayer = $("#meteor-rocks-layer");
  const fxLayer = $("#meteor-fx-layer");
  const laserSvg = $("#meteor-laser-svg");
  if (rocksLayer) rocksLayer.innerHTML = "";
  if (fxLayer) fxLayer.innerHTML = "";
  if (laserSvg) laserSvg.innerHTML = "";
  if ($("#meteor-alert-banner")) $("#meteor-alert-banner").hidden = true;
  if ($("#meteor-input")) $("#meteor-input").value = "";

  updateMeteorVitalsUi();
  if (!gameState.meteorQueue.length) {
    if (rocksLayer) {
      rocksLayer.innerHTML = `<div class="meteor-empty-msg">Hãy chọn một sổ có ít nhất 1 từ vựng đầy đủ để chơi Thiên thạch Hán tự.</div>`;
    }
    updateGameHud("0 / 0", "--", 0);
    return;
  }

  if ($("#meteor-pause-btn")) $("#meteor-pause-btn").textContent = "⏸ Tạm dừng";
  $("#meteor-input")?.focus();
  spawnNextMeteorRock();
  renderMeteorQuickTapOptions();
  gameState.meteorRafId = requestAnimationFrame(stepMeteorLoop);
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
  const charge = Math.min(100, gameState.meteorUltCharge);
  if (ultPct) ultPct.textContent = `${charge}%`;
  if (ultBtn) {
    ultBtn.disabled = charge < 100 || gameState.meteorEnded;
    ultBtn.classList.toggle("is-ready", charge >= 100);
  }
  if ($("#meteor-wave-pill")) $("#meteor-wave-pill").textContent = `WAVE ${gameState.meteorWave}`;
  updateGameHud(`${gameState.meteorDestroyed} / ${gameState.meteorTotalTarget}`, `${hp}% HP`, hp / 100);
}

function toggleMeteorPause() {
  if (gameState.meteorEnded) return;
  gameState.meteorPaused = !gameState.meteorPaused;
  const btn = $("#meteor-pause-btn");
  if (btn) btn.textContent = gameState.meteorPaused ? "▶ Tiếp tục" : "⏸ Tạm dừng";
  if (!gameState.meteorPaused) {
    gameState.meteorLastTs = 0;
    $("#meteor-input")?.focus();
  }
}

function spawnNextMeteorRock() {
  if (gameState.meteorActiveRocks.length >= 4) return;
  let nextItem = null;
  let isRetryRock = false;
  if (gameState.meteorWeakQueue.length && gameState.meteorWeakQueue[0].readyAt <= performance.now()) {
    nextItem = gameState.meteorWeakQueue.shift().entry;
    isRetryRock = true;
  } else if (gameState.meteorQueue.length) {
    nextItem = gameState.meteorQueue.shift();
  }
  if (!nextItem) return;

  const isBossRock = !isRetryRock && (gameState.meteorRockSeq % 6 === 0);
  const speedBase = gameState.meteorSpeedMode === "chill" ? 13 : gameState.meteorSpeedMode === "turbo" ? 27 : 19;
  const waveMult = 1 + (gameState.meteorWave - 1) * 0.14;
  const speedPxPerSec = (speedBase * waveMult) * (isBossRock ? 0.82 : 0.94 + Math.random() * 0.18);

  const usedLanes = gameState.meteorActiveRocks.map((r) => r.xPct);
  let xPct = 14 + Math.random() * 72;
  for (let tries = 0; tries < 6; tries++) {
    const candidate = 14 + Math.random() * 72;
    if (usedLanes.every((lx) => Math.abs(lx - candidate) > 16)) {
      xPct = candidate;
      break;
    }
  }

  const rock = {
    id: gameState.meteorRockSeq++,
    entry: nextItem,
    isBossRock,
    isRetryRock,
    xPct,
    yPx: -26,
    speed: speedPxPerSec,
    promptMain: gameState.meteorAnswerMode === "japanese"
      ? (nextItem.vietnamese || nextItem.reading)
      : nextItem.japanese,
    promptSub: gameState.meteorAnswerMode === "vietnamese" ? (nextItem.reading || "") : "",
    el: null
  };

  const layer = $("#meteor-rocks-layer");
  if (layer) {
    const el = document.createElement("div");
    el.className = `meteor-rock ${isBossRock ? "is-boss" : ""} ${isRetryRock ? "is-retry" : ""}`;
    el.dataset.rockId = String(rock.id);
    el.style.left = `${rock.xPct.toFixed(1)}%`;
    el.style.transform = `translate(-50%, ${rock.yPx}px)`;
    el.innerHTML = `
      <span class="meteor-tail" aria-hidden="true"></span>
      <div class="meteor-stone-body">
        ${isBossRock ? `<span class="meteor-tag is-boss">★ BOSS ×2</span>` : isRetryRock ? `<span class="meteor-tag is-retry">🔁 ÔN LẠI</span>` : ""}
        <strong lang="${gameState.meteorAnswerMode === "japanese" ? "vi" : "ja"}">${escapeHtml(rock.promptMain)}</strong>
        ${rock.promptSub ? `<small lang="ja">${escapeHtml(rock.promptSub)}</small>` : ""}
      </div>`;
    layer.appendChild(el);
    rock.el = el;
  }

  gameState.meteorActiveRocks.push(rock);
  renderMeteorQuickTapOptions();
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
    const arena = $("#meteor-arena");
    const arenaHeight = arena ? arena.clientHeight : 330;
    const impactY = arenaHeight - 54;

    gameState.meteorSpawnCooldown -= dt * 1000;
    if (gameState.meteorSpawnCooldown <= 0 && (gameState.meteorQueue.length || gameState.meteorWeakQueue.length)) {
      spawnNextMeteorRock();
      const baseGap = gameState.meteorSpeedMode === "chill" ? 2900 : gameState.meteorSpeedMode === "turbo" ? 1650 : 2250;
      gameState.meteorSpawnCooldown = Math.max(1150, baseGap - gameState.meteorWave * 110);
    }

    const impacted = [];
    gameState.meteorActiveRocks.forEach((rock) => {
      rock.yPx += rock.speed * dt;
      if (rock.el) {
        rock.el.style.transform = `translate(-50%, ${rock.yPx.toFixed(1)}px)`;
        rock.el.classList.toggle("is-danger", rock.yPx > impactY * 0.68);
      }
      if (rock.yPx >= impactY) {
        impacted.push(rock);
      }
    });

    impacted.forEach((rock) => handleMeteorImpact(rock));

    if (!gameState.meteorEnded && !gameState.meteorActiveRocks.length && !gameState.meteorQueue.length && !gameState.meteorWeakQueue.length) {
      finishMeteorGame(true);
      return;
    }
  }

  gameState.meteorRafId = requestAnimationFrame(stepMeteorLoop);
}

function matchesMeteorAnswer(rawInput, rock) {
  const expectedRaw = getMeteorExpectedAnswer(rock.entry);
  if (!expectedRaw) return false;
  const typedExact = normalizeAnswerText(rawInput);
  if (!typedExact) return false;

  const candidates = expectedRaw.split(/[;,/・()（）]/).map((s) => s.trim()).filter(Boolean);
  candidates.push(expectedRaw);

  if (gameState.meteorAnswerMode === "vietnamese") {
    const typedLoose = normalizeLooseVi(rawInput);
    return candidates.some((cand) => {
      const exact = normalizeAnswerText(cand);
      const loose = normalizeLooseVi(cand);
      return exact === typedExact || (typedLoose.length >= 2 && loose === typedLoose);
    });
  }
  return candidates.some((cand) => normalizeAnswerText(cand) === typedExact);
}

function handleMeteorLiveInput(forceFeedback = false) {
  if (gameState.meteorEnded || gameState.meteorPaused) return;
  const input = $("#meteor-input");
  if (!input) return;
  const val = input.value;
  if (!val.trim()) return;

  // Prefer lowest rock (most urgent) that matches
  const sorted = [...gameState.meteorActiveRocks].sort((a, b) => b.yPx - a.yPx);
  const hit = sorted.find((rock) => matchesMeteorAnswer(val, rock));
  if (hit) {
    input.value = "";
    destroyMeteorRock(hit, false);
  } else if (forceFeedback === true) {
    breakCombo("wrong");
    updateMeteorVitalsUi();
    input.classList.add("is-shake");
    setTimeout(() => input.classList.remove("is-shake"), 320);
  }
}

function fireMeteorLaserAt(rock) {
  const arena = $("#meteor-arena");
  const svg = $("#meteor-laser-svg");
  const turret = $("#meteor-turret");
  if (!arena || !svg) return;

  const arenaH = Math.max(1, arena.clientHeight);
  const targetY = Math.max(5, Math.min(92, ((rock.yPx + 20) / arenaH) * 100));
  const targetX = rock.xPct;

  if (turret) {
    const dx = targetX - 50;
    const dy = targetY - 94;
    const angle = Math.atan2(dx, -dy) * (180 / Math.PI);
    turret.style.transform = `translateX(-50%) rotate(${Math.max(-68, Math.min(68, angle)).toFixed(1)}deg)`;
  }

  const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
  line.setAttribute("x1", "50");
  line.setAttribute("y1", "93");
  line.setAttribute("x2", String(targetX.toFixed(1)));
  line.setAttribute("y2", String(targetY.toFixed(1)));
  line.setAttribute("class", "meteor-laser-beam");
  svg.appendChild(line);
  setTimeout(() => line.remove(), 220);

  const fxLayer = $("#meteor-fx-layer");
  if (fxLayer) {
    const burst = document.createElement("div");
    burst.className = "meteor-explosion";
    burst.style.left = `${targetX.toFixed(1)}%`;
    burst.style.top = `${Math.max(16, rock.yPx + 18)}px`;
    burst.innerHTML = `<span>💥</span>`;
    fxLayer.appendChild(burst);
    setTimeout(() => burst.remove(), 550);
  }
}

function destroyMeteorRock(rock, fromUltimate) {
  const idx = gameState.meteorActiveRocks.findIndex((r) => r.id === rock.id);
  if (idx >= 0) gameState.meteorActiveRocks.splice(idx, 1);
  rock.el?.remove();
  fireMeteorLaserAt(rock);

  gameState.meteorDestroyed++;
  if (!rock.isRetryRock) gameState.meteorCorrectCount++;
  gameState.meteorWave = 1 + Math.floor(gameState.meteorDestroyed / 5);

  if (!fromUltimate) {
    gameState.meteorUltCharge = Math.min(100, gameState.meteorUltCharge + 20);
  }
  const baseXp = rock.isBossRock ? 28 : 16;
  addXp(baseXp, gameState.combo >= 2 ? "combo" : "laser");
  recordWordMemory(rock.entry.id, true);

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
  renderMeteorQuickTapOptions();
}

function handleMeteorImpact(rock) {
  const idx = gameState.meteorActiveRocks.findIndex((r) => r.id === rock.id);
  if (idx >= 0) gameState.meteorActiveRocks.splice(idx, 1);
  rock.el?.remove();

  const dmg = rock.isBossRock ? 30 : 20;
  gameState.meteorHp = Math.max(0, gameState.meteorHp - dmg);
  breakCombo("hit");
  recordWordMemory(rock.entry.id, false);
  if (!gameState.meteorMistakes.some((m) => m.id === rock.entry.id)) {
    gameState.meteorMistakes.push(rock.entry);
  }
  // Re-drop missed word after 9 seconds for active memory reinforcement!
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
    alertEl.innerHTML = `💥 -${dmg}% HP! Đáp án “<b lang="ja">${escapeHtml(rock.entry.japanese)}</b>”: <strong>${escapeHtml(getMeteorExpectedAnswer(rock.entry))}</strong>`;
    clearTimeout(alertEl._hideTimer);
    alertEl._hideTimer = setTimeout(() => { alertEl.hidden = true; }, 2600);
  }

  updateMeteorVitalsUi();
  renderMeteorQuickTapOptions();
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
  rocks.forEach((rock) => destroyMeteorRock(rock, true));
  updateMeteorVitalsUi();
}

function showMeteorHint() {
  if (!gameState.meteorActiveRocks.length) return;
  const lowest = [...gameState.meteorActiveRocks].sort((a, b) => b.yPx - a.yPx)[0];
  const ans = getMeteorExpectedAnswer(lowest.entry);
  const hint = ans.slice(0, Math.max(1, Math.ceil(ans.length / 2))) + "•".repeat(Math.max(0, ans.length - Math.ceil(ans.length / 2)));
  const alertEl = $("#meteor-alert-banner");
  if (alertEl) {
    alertEl.hidden = false;
    alertEl.innerHTML = `💡 Gợi ý cho <b lang="ja">${escapeHtml(lowest.entry.japanese)}</b>: <strong>${escapeHtml(hint)}</strong>`;
  }
  $("#meteor-input")?.focus();
}

function renderMeteorQuickTapOptions() {
  const container = $("#meteor-tap-options");
  if (!container) return;
  if (!gameState.meteorTapMode || !gameState.meteorActiveRocks.length) {
    container.hidden = true;
    container.innerHTML = "";
    return;
  }
  const lowest = [...gameState.meteorActiveRocks].sort((a, b) => b.yPx - a.yPx)[0];
  const targetAns = getMeteorExpectedAnswer(lowest.entry);
  const pool = studyVocabulary().filter((e) => e.id !== lowest.entry.id && getMeteorExpectedAnswer(e));
  const distractors = shuffled(pool).slice(0, 3).map((e) => getMeteorExpectedAnswer(e));
  const choices = shuffled([targetAns, ...distractors]);
  container.hidden = false;
  container.innerHTML = choices.map((choice) => `
    <button type="button" class="meteor-tap-btn" data-meteor-tap="${escapeHtml(choice)}">${escapeHtml(choice)}</button>
  `).join("");
}

function finishMeteorGame(victory) {
  gameState.meteorEnded = true;
  stopAllGameTimers();
  renderGameSummary({
    title: victory ? "Thành phố an toàn! Đã bắn hạ toàn bộ thiên thạch!" : "Khiên thành phố đã cạn HP!",
    correctCount: gameState.meteorCorrectCount,
    totalCount: Math.max(1, gameState.meteorTotalTarget),
    mistakes: gameState.meteorMistakes,
    note: victory
      ? `Phản xạ gõ từ cực đỉnh! Bạn đạt Wave ${gameState.meteorWave} với ${Math.round(gameState.meteorHp)}% HP còn lại.`
      : "Những từ bạn để rơi đã được đánh dấu Cần ôn (SRS) để xuất hiện nhiều hơn ở ván sau.",
    replayHandler: () => {
      resetQuiz();
      renderQuiz();
    }
  });
}

/* =====================================================================
   NEW GAME 2: Samurai Boss RPG (Trảm Ma Ngữ Vựng)
   ===================================================================== */
function setupBossBattle(entries) {
  const valid = entries.filter((e) => e.japanese?.trim() && e.vietnamese?.trim());
  gameState.bossQueue = valid.slice(0, 20).map((entry) => ({ entry, isWeakSpot: getWordSrs(entry.id).misses > 0 }));
  gameState.bossIndex = 0;
  gameState.bossHeroHp = 100;
  gameState.bossHeroMaxHp = 100;
  gameState.bossEnemyMaxHp = Math.max(80, gameState.bossQueue.length * 16);
  gameState.bossEnemyHp = gameState.bossEnemyMaxHp;
  gameState.bossFury = 0;
  gameState.bossShieldActive = false;
  gameState.bossDoubleActive = false;
  gameState.bossAnswered = false;
  gameState.bossCorrectCount = 0;
  gameState.bossTotalAsked = gameState.bossQueue.length;
  gameState.bossMistakes = [];
}

function renderBossBattle() {
  if (gameState.bossQueue.length < 2) {
    $("#boss-word").textContent = "Chưa đủ từ vựng";
    $("#boss-reading").textContent = "Chọn sổ có ít nhất 2 từ có nghĩa Việt để đấu Boss Yokai.";
    $("#boss-options").innerHTML = "";
    updateGameHud("0 / 0", "--", 0);
    return;
  }
  if (gameState.bossEnemyHp <= 0 || !gameState.bossQueue.length) {
    renderGameSummary({
      title: `Chiến thắng! Đã tiêu diệt ${gameState.bossList[gameState.bossIndex % gameState.bossList.length].name}!`,
      correctCount: gameState.bossCorrectCount,
      totalCount: Math.max(1, gameState.bossTotalAsked),
      mistakes: gameState.bossMistakes,
      note: "Những từ bạn chém hụt sẽ quay lại làm Điểm Yếu để khắc sâu vào trí nhớ dài hạn.",
      replayHandler: () => {
        resetQuiz();
        renderQuiz();
      }
    });
    return;
  }
  if (gameState.bossHeroHp <= 0) {
    renderGameSummary({
      title: "Kiếm sĩ đã kiệt sức trước Yokai!",
      correctCount: gameState.bossCorrectCount,
      totalCount: Math.max(1, gameState.bossTotalAsked),
      mistakes: gameState.bossMistakes,
      note: "Hãy dùng kỹ năng Hộ Thể hoặc Nhất Kích để lật kèo ở lượt tái đấu!",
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

  const boss = gameState.bossList[gameState.bossIndex % gameState.bossList.length];
  $("#boss-monster-svg").textContent = boss.icon;
  $("#boss-monster-name").textContent = boss.name;
  $("#boss-stage-label").textContent = boss.title;

  updateBossBars();
  $("#boss-weak-tag").hidden = !item.isWeakSpot;
  $("#boss-word").textContent = item.entry.japanese;
  $("#boss-reading").textContent = item.entry.reading || "Chọn nghĩa chính xác để tung đòn chém";
  $("#boss-feedback").textContent = "";

  const all = studyVocabulary().filter((e) => e.vietnamese?.trim() && e.id !== item.entry.id);
  const distractors = shuffled(all).slice(0, 3);
  gameState.bossOptions = shuffled([
    { entry: item.entry, correct: true },
    ...distractors.map((e) => ({ entry: e, correct: false }))
  ]);
  $("#boss-options").innerHTML = gameState.bossOptions.map((opt, idx) => `
    <button type="button" class="quiz-option" data-boss-opt="${idx}">${escapeHtml(opt.entry.vietnamese)}</button>
  `).join("");
  updateGameHud(`${gameState.bossCorrectCount} / ${gameState.bossTotalAsked}`, `${gameState.bossHeroHp} HP`, gameState.bossHeroHp / 100);
}

function updateBossBars() {
  const heroPct = Math.max(0, Math.round((gameState.bossHeroHp / gameState.bossHeroMaxHp) * 100));
  const enemyPct = Math.max(0, Math.round((gameState.bossEnemyHp / gameState.bossEnemyMaxHp) * 100));
  if ($("#boss-hero-hp-fill")) $("#boss-hero-hp-fill").style.width = `${heroPct}%`;
  if ($("#boss-hero-hp-text")) $("#boss-hero-hp-text").textContent = `HP ${gameState.bossHeroHp} / ${gameState.bossHeroMaxHp}`;
  if ($("#boss-enemy-hp-fill")) $("#boss-enemy-hp-fill").style.width = `${enemyPct}%`;
  if ($("#boss-enemy-hp-text")) $("#boss-enemy-hp-text").textContent = `HP ${gameState.bossEnemyHp} / ${gameState.bossEnemyMaxHp}`;
  if ($("#boss-fury-pips")) {
    $("#boss-fury-pips").textContent = `${"⚡".repeat(gameState.bossFury)}${"○".repeat(Math.max(0, 3 - gameState.bossFury))} (${gameState.bossFury}/3)`;
  }

  const dbl = $("#boss-skill-double");
  const shd = $("#boss-skill-shield");
  const cut = $("#boss-skill-cut");
  if (dbl) dbl.disabled = gameState.bossFury < 2 || gameState.bossDoubleActive;
  if (shd) shd.disabled = gameState.bossFury < 1 || gameState.bossShieldActive;
  if (cut) cut.disabled = gameState.bossFury < 1 || gameState.bossAnswered;
}

function activateBossSkill(skill) {
  if (gameState.bossAnswered) return;
  if (skill === "double" && gameState.bossFury >= 2 && !gameState.bossDoubleActive) {
    gameState.bossFury -= 2;
    gameState.bossDoubleActive = true;
    playGameTone("ultimate");
    $("#boss-feedback").textContent = "🔥 Đã tụ lực Nhất Kích ×2 sát thương cho đòn tiếp theo!";
  } else if (skill === "shield" && gameState.bossFury >= 1 && !gameState.bossShieldActive) {
    gameState.bossFury -= 1;
    gameState.bossShieldActive = true;
    playGameTone("combo");
    $("#boss-feedback").textContent = "🛡 Đã bật Hộ Thể Khiên — miễn nhiễm sát thương nếu lỡ trả lời nhầm!";
  } else if (skill === "cut" && gameState.bossFury >= 1) {
    gameState.bossFury -= 1;
    playGameTone("slash");
    const wrongButtons = [...$("#boss-options").querySelectorAll("[data-boss-opt]")]
      .filter((btn) => !gameState.bossOptions[Number(btn.dataset.bossOpt)]?.correct && !btn.disabled);
    shuffled(wrongButtons).slice(0, 2).forEach((btn) => { btn.disabled = true; btn.style.opacity = "0.28"; });
    $("#boss-feedback").textContent = "🔍 Đã chém rụng 2 đáp án nhiễu!";
  }
  updateBossBars();
}

function showBossFloatFx(text, isHeroHit = false) {
  const layer = $("#boss-fx-layer");
  if (!layer) return;
  const fx = document.createElement("span");
  fx.className = `boss-dmg-float ${isHeroHit ? "is-hero-hit" : "is-boss-hit"}`;
  fx.textContent = text;
  layer.appendChild(fx);
  setTimeout(() => fx.remove(), 900);
}

function handleBossAnswer(event) {
  const btn = event.target.closest("[data-boss-opt]");
  if (!btn || btn.disabled || gameState.bossAnswered || !gameState.bossCurrentEntry) return;
  gameState.bossAnswered = true;
  const opt = gameState.bossOptions[Number(btn.dataset.bossOpt)];
  const current = gameState.bossCurrentEntry;

  const buttons = [...$("#boss-options").querySelectorAll("[data-boss-opt]")];
  buttons.forEach((b, i) => {
    b.disabled = true;
    if (gameState.bossOptions[i]?.correct) b.classList.add("correct");
  });

  if (opt?.correct) {
    btn.classList.add("correct");
    gameState.bossCorrectCount++;
    gameState.bossFury = Math.min(3, gameState.bossFury + 1);
    const mult = (gameState.bossDoubleActive ? 2 : 1) * (current.isWeakSpot ? 1.5 : 1);
    gameState.bossDoubleActive = false;
    const dmg = Math.round((22 + Math.min(18, gameState.combo * 3)) * mult);
    gameState.bossEnemyHp = Math.max(0, gameState.bossEnemyHp - dmg);
    addXp(18, "slash");
    recordWordMemory(current.entry.id, true);

    const yokaiCard = $("#boss-yokai-card");
    if (yokaiCard) {
      yokaiCard.classList.remove("is-slashed");
      void yokaiCard.offsetWidth;
      yokaiCard.classList.add("is-slashed");
    }
    showBossFloatFx(`⚔️ -${dmg}`, false);
    $("#boss-feedback").textContent = `Trúng đích! Gây ${dmg} sát thương lên Yokai!`;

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
    // Re-queue 2 turns later as Weak Spot!
    const insertAt = Math.min(2, gameState.bossQueue.length);
    gameState.bossQueue.splice(insertAt, 0, { entry: current.entry, isWeakSpot: true });

    if (gameState.bossShieldActive) {
      gameState.bossShieldActive = false;
      showBossFloatFx("🛡 ĐỠ ĐÒN!", true);
      $("#boss-feedback").textContent = `Sai rồi! Khiên đã chặn sát thương. Đáp án: ${current.entry.vietnamese}`;
    } else {
      const heroDmg = 20;
      gameState.bossHeroHp = Math.max(0, gameState.bossHeroHp - heroDmg);
      showBossFloatFx(`💥 -${heroDmg} HP`, true);
      $("#boss-feedback").textContent = `Bị Yokai phản công -${heroDmg} HP! Đáp án: ${current.entry.vietnamese}`;
    }
  }

  updateBossBars();
  setTimeout(renderBossBattle, 950);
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
