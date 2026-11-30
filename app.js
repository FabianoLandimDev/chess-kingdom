// Carregamento resiliente do motor: tenta provedores alternativos.
let Chess;
const chessSources = [
  "https://cdn.jsdelivr.net/npm/chess.js@1.4.0/+esm",
  "https://esm.sh/chess.js@1.4.0",
  "https://unpkg.com/chess.js@1.4.0/dist/esm/chess.js"
];
let chessLoadError = null;
for (const source of chessSources) {
  try {
    const module = await import(source);
    if (typeof module.Chess === "function") {
      Chess = module.Chess;
      break;
    }
    throw new Error("O provedor não exportou a classe Chess.");
  } catch (error) {
    chessLoadError = error;
  }
}

if (!Chess) {
  const board = document.querySelector("#board");
  const status = document.querySelector("#status");
  const hint = document.querySelector("#hint");
  if (board) {
    board.innerHTML = '<div class="engine-error"><strong>Não foi possível carregar o motor de xadrez.</strong><span>Verifique sua conexão com a internet e atualize a página. O jogo tentou três provedores diferentes.</span><button type="button" id="retry-engine">Tentar novamente</button></div>';
    board.style.display = "block";
  }
  if (status) status.textContent = "Motor de xadrez indisponível";
  if (hint) hint.textContent = "A interface abriu, mas o motor chess.js não respondeu.";
  document.querySelector("#retry-engine")?.addEventListener("click", () => location.reload());
  throw chessLoadError || new Error("Não foi possível carregar chess.js.");
}

const game = new Chess();
const boardEl = document.querySelector("#board");
if (!boardEl) {
  throw new Error("Chess Kingdom: elemento #board não encontrado no index.html.");
}
const statusEl = document.querySelector("#status");
const hintEl = document.querySelector("#hint");
const movesEl = document.querySelector("#moves");
const moveCountEl = document.querySelector("#move-count");
const undoBtn = document.querySelector("#undo");
const restartBtn = document.querySelector("#restart");
const toastEl = document.querySelector("#toast");
const promotionEl = document.querySelector("#promotion");
const promotionChoicesEl = document.querySelector("#promotion-choices");
const cinematicEl = document.querySelector("#cinematic");
const cinematicCharacterEl = document.querySelector("#cinematic-character");
const cinematicTitleEl = document.querySelector("#cinematic-title");
const cinematicLineEl = document.querySelector("#cinematic-line");
const cinematicKickerEl = document.querySelector("#cinematic-kicker");
const cinematicEmblemEl = document.querySelector("#cinematic-emblem");
const cinematicSkipEl = document.querySelector("#cinematic-skip");
const soundToggle = document.querySelector("#sound-toggle");
const musicToggle = document.querySelector("#music-toggle");
let selected = null, legalTargets = [], lastMove = null, pendingPromotion = null, toastTimer, cinematicTimer = null;
let soundEnabled = true, audioContext = null, musicEnabled = false, musicTimer = null, musicStep = 0;
let gameMode = "pvp";
let humanColor = "w";
let aiDifficulty = "medium";
let stockfishWorker = null, stockfishReady = false, stockfishLoading = null;
let aiThinking = false, aiToken = 0, aiTimer = null, engineSearchActive = false, ignoreNextBestmove = false;


const names = { p:"Peão", n:"Cavalo", b:"Bispo", r:"Torre", q:"Rainha", k:"Rei" };
const imageFor = (color, type) => `assets/${color === "w" ? "light" : "dark"}-${({k:"king",q:"queen",r:"rook",b:"bishop",n:"knight",p:"pawn"})[type]}.webp`;
const cinematicMediaFor = (color, type) => {
  const side = color === "w" ? "light" : "dark";
  if (type === "q" || type === "n") return `media/${side}-${type === "q" ? "queen" : "knight"}-cinematic.webp`;
  return null;
};

function notify(message) {
  toastEl.textContent = message;
  toastEl.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove("show"), 2100);
}
function squareName(file, rank) { return "abcdefgh"[file] + (8 - rank); }

function audio() {
  if (!soundEnabled) return null;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  audioContext ||= new AudioCtx();
  if (audioContext.state === "suspended") audioContext.resume();
  return audioContext;
}
function tone(freq, duration, type = "sine", volume = .08, endFreq = null, delay = 0) {
  const ctx = audio(); if (!ctx) return;
  const osc = ctx.createOscillator(), gain = ctx.createGain();
  const start = ctx.currentTime + delay;
  osc.type = type; osc.frequency.setValueAtTime(freq, start);
  if (endFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(1, endFreq), start + duration);
  gain.gain.setValueAtTime(.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + .025);
  gain.gain.exponentialRampToValueAtTime(.0001, start + duration);
  osc.connect(gain); gain.connect(ctx.destination); osc.start(start); osc.stop(start + duration + .03);
}
function playSound(kind) {
  if (!soundEnabled) return;
  if (kind === "move") { tone(260,.09,"triangle",.035,190); }
  if (kind === "sword") { tone(720,.16,"sawtooth",.045,180); tone(1050,.1,"triangle",.025,420,.07); }
  if (kind === "magic") { tone(440,.38,"sine",.06,1180); tone(880,.32,"triangle",.035,260,.08); }
  if (kind === "explosion") { tone(105,.42,"sawtooth",.09,38); tone(58,.3,"triangle",.07,28,.04); }
  if (kind === "queen") { tone(520,.75,"sine",.045,220); tone(330,1.1,"sine",.035,110,.28); }
  if (kind === "check") { tone(660,.12,"square",.04,880); tone(880,.2,"sine",.04,660,.14); }
}

// Trilha procedural em quatro frases distintas, alternadas para evitar um loop curto.
const musicPhrases = [
  { melody:[392,0,466,523,0,466,392,349,0,392,466,587,523,466,349,330], bass:[98,0,98,0,116.54,0,87.31,0,98,0,73.42,0,87.31,0,82.41,0], pulse:4 },
  { melody:[440,523,587,0,659,587,523,440,392,0,440,523,587,659,523,466], bass:[110,0,110,0,130.81,0,98,0,110,0,87.31,0,98,0,92.5,0], pulse:3 },
  { melody:[523,0,659,698,784,0,698,659,587,523,0,587,698,784,698,587], bass:[130.81,0,130.81,0,146.83,0,110,0,130.81,0,98,0,110,0,116.54,0], pulse:4 },
  { melody:[349,392,466,0,523,466,392,349,330,0,392,466,523,587,466,392], bass:[87.31,0,87.31,0,98,0,73.42,0,87.31,0,65.41,0,73.42,0,82.41,0], pulse:2 }
];
function musicNote(freq, duration, volume=.018, wave="triangle", delay=0) {
  const ctx = audio(); if (!ctx || !musicEnabled || !freq) return;
  const osc = ctx.createOscillator(), gain = ctx.createGain(), filter = ctx.createBiquadFilter();
  const start = ctx.currentTime + delay;
  osc.type = wave; osc.frequency.setValueAtTime(freq, start);
  filter.type = "lowpass"; filter.frequency.setValueAtTime(wave === "sawtooth" ? 850 : 1900, start);
  gain.gain.setValueAtTime(.0001, start);
  gain.gain.linearRampToValueAtTime(volume, start + .04);
  gain.gain.setTargetAtTime(.0001, start + duration * .66, duration * .24);
  osc.connect(filter); filter.connect(gain); gain.connect(ctx.destination);
  osc.start(start); osc.stop(start + duration + .12);
}
function musicBeat() {
  if (!musicEnabled) return;
  const phraseIndex = Math.floor(musicStep / 16) % musicPhrases.length;
  const phrase = musicPhrases[phraseIndex];
  const step = musicStep % 16;
  musicNote(phrase.melody[step], .46, .014, "triangle");
  if (step % 2 === 0) musicNote(phrase.bass[step], .72, .032, "sawtooth");
  if (step % phrase.pulse === 0) {
    musicNote(58 + phraseIndex * 3, .18, .045, "sine");
    musicNote([164.81,196,220,146.83][phraseIndex], .16, .013, "triangle", .05);
  }
  if (step === 7 || step === 15) musicNote([783.99,880,1046.5,698.46][phraseIndex], .24, .011, "sine", .04);
  musicStep++;
}
function startMusic() {
  if (musicEnabled) return;
  const ctx = audio(); if (!ctx) { notify("Áudio não disponível neste navegador."); return; }
  musicEnabled = true;
  musicStep = 0;
  musicBeat();
  musicTimer = window.setInterval(musicBeat, 273);
  musicToggle?.setAttribute("aria-pressed", "true");
  if (musicToggle) musicToggle.classList.add("is-on");
}
function stopMusic() {
  musicEnabled = false;
  if (musicTimer) window.clearInterval(musicTimer);
  musicTimer = null;
  musicToggle?.setAttribute("aria-pressed", "false");
  if (musicToggle) musicToggle.classList.remove("is-on");
}

function closeCinematic() {
  if (cinematicEl) cinematicEl.hidden = true;
  cinematicEl?.querySelector(".cinematic-slowmo")?.remove();
  if (cinematicTimer) window.clearTimeout(cinematicTimer);
  cinematicTimer = null;
}
const cinematicCopy = {
  q: { title:"A ÚLTIMA REVERÊNCIA", kicker:"A RAINHA DA LUZ SE DESPEDE", line:"Com dignidade, a soberana apoia sua espada no chão. A luz dourada a envolve e sua presença se transforma em lembrança.", emblem:"♛" },
  r: { title:"A FORTALEZA RUIU", kicker:"AS MURALHAS NÃO RESISTIRAM", line:"A torre que protegia o reino desmorona. Poeira e brasas cobrem o campo de batalha.", emblem:"♜" },
  b: { title:"A LUZ SE DISSIPOU", kicker:"O ÚLTIMO FEITIÇO", line:"A magia abandona o campo. As últimas faíscas se perdem na escuridão.", emblem:"✧" },
  n: { title:"A ÚLTIMA INVESTIDA", kicker:"O CAVALEIRO SE DESPEDE", line:"O cavaleiro ergue sua lâmina uma última vez. Seu corcel o envolve em luz e ambos deixam a arena sob uma chuva de faíscas douradas.", emblem:"♞" },
  k: { title:"O REI FOI DERROTADO", kicker:"O FIM DE UM REINADO", line:"Xeque-mate. As bandeiras se curvam e a batalha chega ao seu desfecho.", emblem:"♚" }
};
function showPieceCinematic(type, color) {
  if (!cinematicEl || !cinematicCharacterEl) return;
  const copy = cinematicCopy[type] || cinematicCopy.q;
  cinematicEl.dataset.piece = type;
  const cinematicMedia = cinematicMediaFor(color, type);
  cinematicCharacterEl.src = cinematicMedia || imageFor(color, type);
  cinematicCharacterEl.classList.toggle("is-cinematic-media", Boolean(cinematicMedia));
  cinematicCharacterEl.alt = `${names[type]} em cena cinematográfica`;
  cinematicTitleEl.textContent = copy.title;
  cinematicKickerEl.textContent = copy.kicker;
  cinematicLineEl.textContent = copy.line;
  cinematicEmblemEl.textContent = copy.emblem;
  cinematicEl.hidden = false;
  if (cinematicTimer) window.clearTimeout(cinematicTimer);
  cinematicTimer = window.setTimeout(closeCinematic, 5000);
}

function renderBoard(effect = null) {
  boardEl.innerHTML = "";
  const board = game.board();
  for (let rank = 0; rank < 8; rank++) for (let file = 0; file < 8; file++) {
    const square = squareName(file, rank), piece = board[rank][file];
    const button = document.createElement("button");
    button.type = "button";
    button.className = `square ${(rank + file) % 2 ? "dark" : "light"}`;
    button.dataset.square = square;
    button.setAttribute("aria-label", `${square}${piece ? ", " + names[piece.type] : ""}`);
    if (selected === square) button.classList.add("selected");
    if (lastMove && (lastMove.from === square || lastMove.to === square)) button.classList.add("last-move");
    if (legalTargets.includes(square)) {
      const marker = document.createElement("span"); marker.className = "target"; button.append(marker);
      if (piece) button.classList.add("has-capture");
    }
    if (piece) {
      const img = document.createElement("img");
      img.className = "piece-art"; img.src = imageFor(piece.color, piece.type);
      img.alt = names[piece.type]; img.draggable = false;
      button.append(img);
    }
    if (file === 0 || rank === 7) {
      const coord = document.createElement("span"); coord.className = "coord";
      coord.textContent = file === 0 ? 8 - rank : "abcdefgh"[file]; button.append(coord);
    }
    if (effect?.to === square) button.classList.add(`anim-${effect.type}`);
    if (effect?.captured && effect.to === square) {
      const ghost = document.createElement("span");
      ghost.className = `capture-ghost ${effect.captured === "r" ? "explode" : effect.captured === "q" ? "queen-fall" : effect.type === "b" ? "lightning" : "shatter"}`;
      const ghostImg = document.createElement("img");
      ghostImg.src = imageFor(effect.capturedColor, effect.captured);
      ghost.append(ghostImg); button.append(ghost);
      window.setTimeout(() => ghost.remove(), 1050);
    }
    button.addEventListener("click", () => onSquareClick(square));
    boardEl.append(button);
  }
  if (effect) {
    boardEl.classList.remove("fx-zoom", "fx-shake");
    void boardEl.offsetWidth;
    boardEl.classList.add(effect.captured ? "fx-shake" : "fx-zoom");
    window.setTimeout(() => boardEl.classList.remove("fx-zoom", "fx-shake"), 900);
  }
  if (effect?.captured && ["n","p","q","r","k"].includes(effect.type)) {
    const layer = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    layer.setAttribute("viewBox", "0 0 800 800");
    layer.setAttribute("class", "attack-trail");
    const center = square => ({ x: (square.charCodeAt(0) - 97 + .5) * 100, y: (8 - Number(square[1]) + .5) * 100 });
    const a = center(effect.from), b = center(effect.to);
    const d = effect.type === "p"
      ? `M ${a.x} ${a.y} L ${(a.x+b.x)/2+18} ${(a.y+b.y)/2-22} L ${b.x} ${b.y}`
      : `M ${a.x-18} ${a.y-28} Q ${(a.x+b.x)/2+35} ${(a.y+b.y)/2-35} ${b.x+12} ${b.y-8}`;
    for (const cls of (effect.type === "p" ? ["spear-line"] : ["sword-glow","sword-line"])) {
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", d); path.setAttribute("class", cls); layer.append(path);
    }
    boardEl.append(layer);
    window.setTimeout(() => layer.remove(), 550);
  }
  if (effect?.type === "b" && effect.captured) {
    const layer = document.createElement("div");
    layer.className = "fx-layer";
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 800 800");
    svg.setAttribute("preserveAspectRatio", "none");
    const center = square => ({ x: (square.charCodeAt(0) - 97 + .5) * 100, y: (8 - Number(square[1]) + .5) * 100 });
    const a = center(effect.from), b = center(effect.to);
    const midX = (a.x + b.x) / 2 + (a.y % 3 - 1) * 24;
    const midY = (a.y + b.y) / 2 - 24;
    const pathData = `M ${a.x} ${a.y} L ${midX} ${midY} L ${b.x} ${b.y}`;
    for (const cls of ["lightning-glow", "lightning-bolt"]) {
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", pathData); path.setAttribute("class", cls); svg.append(path);
    }
    layer.append(svg);
    const flash = document.createElement("div"); flash.className = "lightning-flash"; layer.append(flash);
    boardEl.append(layer);
    window.setTimeout(() => layer.remove(), 650);
  }
  updatePanel();
}

function updatePanel() {
  const turn = game.turn() === "w" ? "Brancas" : "Pretas";
  let status = `${turn} jogam`, hint = "Selecione um personagem e depois uma casa destacada.";
  if (game.isCheckmate()) { status = "Xeque-mate!"; hint = `Vitória das ${game.turn() === "w" ? "pretas" : "brancas"}. O reino adversário foi derrotado.`; }
  else if (game.isDraw()) { status = "Empate"; hint = "A batalha terminou empatada."; }
  else if (game.isCheck()) { status = "Xeque!"; hint = `${turn}: seu rei está ameaçado.`; }
  statusEl.textContent = status; hintEl.textContent = hint;
  undoBtn.disabled = game.history().length === 0 || aiThinking;
  const modeLabel = document.querySelector("#mode-label");
  const aiStatus = document.querySelector("#ai-status");
  const engineBadge = document.querySelector("#engine-badge");
  if (modeLabel) modeLabel.textContent = gameMode === "pvp" ? "Modo: Dois jogadores" : gameMode === "pvc" ? "Modo: Contra Stockfish" : "Modo: Bot vs Bot";
  if (aiStatus) aiStatus.textContent = gameMode === "pvp" ? "Partida local · Brancas contra Pretas" : gameMode === "pvc" ? `${humanColor === "w" ? "Você: Reino da Luz" : "Você: Reino Sombrio"} · ${difficultyLabel()}` : `Dois motores · ${difficultyLabel()}`;
  if (engineBadge) engineBadge.textContent = gameMode === "pvp" ? "PVP" : gameMode === "pvc" ? "IA" : "AUTO";
  document.querySelector("#ai-status-card")?.classList.toggle("is-thinking", aiThinking);
  const history = game.history(); moveCountEl.textContent = `${history.length} ${history.length === 1 ? "lance" : "lances"}`;
  movesEl.innerHTML = "";
  if (!history.length) { const li = document.createElement("li"); li.className = "empty"; li.textContent = "A batalha ainda não começou."; movesEl.append(li); }
  else for (let i = 0; i < history.length; i += 2) {
    const li = document.createElement("li"); li.textContent = `${Math.floor(i / 2) + 1}. ${history[i]}${history[i + 1] ? "   " + history[i + 1] : ""}`; movesEl.append(li);
  }
}

function onSquareClick(square) {
  if (!musicEnabled && soundEnabled) startMusic();
  if (game.isGameOver() || pendingPromotion || aiThinking || isAutomatedTurn()) return;
  const piece = game.get(square);
  if (selected && legalTargets.includes(square)) {
    const moving = game.get(selected);
    if (moving?.type === "p" && (square.endsWith("8") || square.endsWith("1"))) {
      openPromotion(selected, square); return;
    }
    makeMove(selected, square); return;
  }
  if (piece && piece.color === game.turn()) {
    selected = square; legalTargets = game.moves({ square, verbose: true }).map(move => move.to); renderBoard();
  } else { selected = null; legalTargets = []; renderBoard(); }
}

function openPromotion(from, to) {
  pendingPromotion = { from, to };
  promotionChoicesEl.innerHTML = "";
  for (const type of ["q", "r", "b", "n"]) {
    const button = document.createElement("button"); button.className = "promotion-choice"; button.type = "button";
    const img = document.createElement("img"); img.src = imageFor(game.turn(), type); img.alt = names[type];
    const label = document.createElement("span"); label.textContent = names[type];
    button.append(img, label);
    button.addEventListener("click", () => { const move = pendingPromotion; closePromotion(); makeMove(move.from, move.to, type); });
    promotionChoicesEl.append(button);
  }
  promotionEl.hidden = false;
}
function closePromotion() { promotionEl.hidden = true; pendingPromotion = null; }

function makeMove(from, to, promotion = "q") {
  const movingPiece = game.get(from), targetPiece = game.get(to);
  try {
    const move = game.move({ from, to, promotion });
    lastMove = { from: move.from, to: move.to }; selected = null; legalTargets = [];
    const effect = {
      from, to, type: movingPiece.type,
      captured: move.captured || (move.flags.includes("e") ? "p" : null),
      capturedColor: movingPiece.color === "w" ? "b" : "w"
    };
    renderBoard(effect);
    if (move.captured) {
      const capturedType = move.captured;
      if (capturedType === "r") playSound("explosion");
      else if (movingPiece.type === "b") playSound("magic");
      else if (capturedType === "q") playSound("queen");
      else playSound("sword");
      if (["q","r","b","n"].includes(capturedType)) {
        showPieceCinematic(capturedType, effect.capturedColor);
      } else {
        notify(`${names[capturedType].toUpperCase()} CAPTURADO!`);
      }
      if (movingPiece.type === "b") notify("RAIO ARCANO!");
    } else if (move.san.includes("#")) {
      playSound("check");
      showPieceCinematic("k", game.turn());
    } else if (move.san.includes("+")) { playSound("check"); notify("XEQUE!"); }
    else playSound("move");
    window.setTimeout(() => scheduleAutomatedTurn(), move.captured && ["q","r","b","n"].includes(move.captured) ? 1800 : 550);
  } catch (error) { notify("Movimento não permitido."); selected = null; legalTargets = []; renderBoard(); }
}

undoBtn?.addEventListener("click", () => {
  cancelAutomatedTurn();
  closeCinematic(); closePromotion();
  const move = game.undo(); if (!move) return;
  if (gameMode === "pvc" && game.history().length && game.turn() !== humanColor) game.undo();
  selected = null; legalTargets = []; lastMove = null; renderBoard();
});
restartBtn?.addEventListener("click", () => {
  cancelAutomatedTurn();
  closeCinematic(); closePromotion(); game.reset(); selected = null; legalTargets = []; lastMove = null; renderBoard(); notify("Uma nova batalha começou!");
  window.setTimeout(scheduleAutomatedTurn, 300);
});
promotionEl?.addEventListener("click", event => { if (event.target === promotionEl) closePromotion(); });
cinematicSkipEl?.addEventListener("click", closeCinematic);
musicToggle?.addEventListener("click", () => musicEnabled ? stopMusic() : startMusic());
soundToggle?.addEventListener("click", () => {
  soundEnabled = !soundEnabled;
  soundToggle.setAttribute("aria-pressed", String(soundEnabled));
  soundToggle.textContent = soundEnabled ? "⚔ Efeitos: ligados" : "⚔ Efeitos: desligados";
  if (soundEnabled) { audio(); playSound("move"); }
});
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && pendingPromotion) closePromotion();
  if (event.key === "Escape" && cinematicEl && !cinematicEl.hidden) closeCinematic();
});

const kingdomModal = document.querySelector("#kingdom-modal");
const modalTitle = document.querySelector("#modal-title");
const modalKicker = document.querySelector("#modal-kicker");
const modalContent = document.querySelector("#modal-content");
function openKingdomModal(title, kicker, content) {
  if (!kingdomModal) return;
  modalTitle.textContent = title;
  modalKicker.textContent = kicker;
  modalContent.innerHTML = content;
  kingdomModal.hidden = false;
}
function closeKingdomModal() { if (kingdomModal) kingdomModal.hidden = true; }
document.querySelector("#modal-close")?.addEventListener("click", closeKingdomModal);
kingdomModal?.addEventListener("click", e => { if (e.target === kingdomModal) closeKingdomModal(); });

document.querySelector("#save-game")?.addEventListener("click", () => {
  try {
    localStorage.setItem("chessKingdomSavedPgn", game.pgn());
    notify("Partida salva neste navegador!");
  } catch { notify("Não foi possível salvar a partida neste navegador."); }
});
document.querySelector("#load-game")?.addEventListener("click", () => {
  const pgn = localStorage.getItem("chessKingdomSavedPgn");
  if (!pgn) { notify("Nenhuma partida salva foi encontrada."); return; }
  try {
    game.reset();
    if (pgn.trim()) game.loadPgn(pgn);
    closeCinematic(); closePromotion(); selected = null; legalTargets = []; lastMove = null;
    renderBoard(); notify("Partida carregada com sucesso!");
  } catch { notify("O arquivo de partida salva não pôde ser carregado."); }
});
document.querySelector("#settings-button")?.addEventListener("click", () => {
  openKingdomModal("Configurações do Reino", "AJUSTES DA PARTIDA", `
    <div class="settings-row"><span>Efeitos sonoros</span><button id="modal-sound">${soundEnabled ? "Ligados" : "Desligados"}</button></div>
    <div class="settings-row"><span>Trilha de batalha</span><button id="modal-music">${musicEnabled ? "Ligada" : "Desligada"}</button></div>
    <div class="settings-row"><span>Animações cinematográficas</span><strong>5 segundos</strong></div>
  `);
  document.querySelector("#modal-sound")?.addEventListener("click", () => soundToggle?.click());
  document.querySelector("#modal-music")?.addEventListener("click", () => musicEnabled ? stopMusic() : startMusic());
});
function openCinematicsGallery() {
  const entries = [
    ["Rainha da Luz","media/light-queen-cinematic.webp"],["Rainha Sombria","media/dark-queen-cinematic.webp"],
    ["Cavaleiro da Luz","media/light-knight-cinematic.webp"],["Cavaleiro Sombrio","media/dark-knight-cinematic.webp"]
  ];
  openKingdomModal("Cinemáticas de captura", "GALERIA DOS REINOS", `<div class="gallery-grid">${entries.map(([name,src]) => `<div class="gallery-item"><img src="${src}" alt="${name}"><span>${name}</span></div>`).join("")}</div>`);
}
document.querySelector("#cinematics-button")?.addEventListener("click", openCinematicsGallery);
document.querySelector("#cinematics-play")?.addEventListener("click", openCinematicsGallery);
document.querySelector("#gallery-button")?.addEventListener("click", () => {
  const entries = [
    ["Rei da Luz","light-king"],["Rainha da Luz","light-queen"],["Torre da Luz","light-rook"],["Bispo da Luz","light-bishop"],["Cavaleiro da Luz","light-knight"],["Peão da Luz","light-pawn"],
    ["Rei Sombrio","dark-king"],["Rainha Sombria","dark-queen"],["Torre Sombria","dark-rook"],["Bispo Sombrio","dark-bishop"],["Cavaleiro Sombrio","dark-knight"],["Peão Sombrio","dark-pawn"]
  ];
  openKingdomModal("Personagens dos dois reinos", "GALERIA DE PERSONAGENS", `<div class="gallery-grid">${entries.map(([name,file]) => `<div class="gallery-item"><img src="assets/${file}.webp" alt="${name}"><span>${name}</span></div>`).join("")}</div>`);
});
document.querySelector("#credits-button")?.addEventListener("click", () => {
  openKingdomModal("Créditos", "CHESS KINGDOM · 0.8", `<p>Um projeto independente de xadrez em HTML, CSS e JavaScript.</p><p>Regras oficiais processadas por chess.js. Inteligência artificial: Stockfish.js 19 Lite, WebAssembly, executado em Web Worker.</p><p>Stockfish.js é distribuído sob licença GNU GPL v3. Código-fonte: github.com/nmrugg/stockfish.js.</p><p>Personagens e cenas cinematográficas desenvolvidos para os dois reinos.</p>`);
});


// CHESS KINGDOM 0.8 — MODOS DE JOGO + STOCKFISH 19 (WASM / UCI)
const difficultySettings = {
  veryeasy:{label:"Muito fácil",skill:0,movetime:220},
  easy:{label:"Fácil",skill:3,movetime:350},
  medium:{label:"Médio",skill:7,movetime:650},
  hard:{label:"Difícil",skill:13,movetime:1000},
  master:{label:"Mestre",skill:18,movetime:1500}
};
function difficultyLabel(){return (difficultySettings[aiDifficulty]||difficultySettings.medium).label;}
function isAutomatedTurn(){
  if(gameMode==="bvb") return true;
  if(gameMode==="pvc") return game.turn()!==humanColor;
  return false;
}
function cancelAutomatedTurn(){
  aiToken++; aiThinking=false;
  if(aiTimer) clearTimeout(aiTimer); aiTimer=null;
  if(engineSearchActive){ ignoreNextBestmove=true; engineSearchActive=false; }
  try{stockfishWorker?.postMessage("stop");}catch{}
  updatePanel();
}
function ensureStockfish(){
  if(stockfishReady) return Promise.resolve();
  if(stockfishLoading) return stockfishLoading;
  stockfishLoading=new Promise((resolve,reject)=>{
    let timeout;
    try{
      if(!window.Worker) throw new Error("Este navegador não oferece suporte a Web Workers.");
      stockfishWorker=new Worker("engine/stockfish-19-lite-single.js");
      timeout=setTimeout(()=>{stockfishLoading=null;reject(new Error("Tempo esgotado ao iniciar Stockfish."));},25000);
      stockfishWorker.onmessage=event=>{
        const line=String(event.data||"").trim();
        if(line==="uciok") stockfishWorker.postMessage("isready");
        if(line==="readyok"){
          clearTimeout(timeout); stockfishReady=true; stockfishLoading=null; resolve();
        }
        const best=line.match(/^bestmove\s+([a-h][1-8])([a-h][1-8])([qrbn])?/);
        if(best) handleStockfishMove(best[1],best[2],best[3]||"q");
      };
      stockfishWorker.onerror=(event)=>{
        clearTimeout(timeout); stockfishLoading=null;
        reject(new Error("Falha ao carregar o motor local Stockfish. Execute preparar_stockfish.sh dentro da pasta do jogo e recarregue a página. Detalhe: " + (event.message || "erro do Worker")));
      };
      stockfishWorker.postMessage("uci");
    }catch(error){clearTimeout(timeout);stockfishLoading=null;reject(error);}
  });
  return stockfishLoading;
}
async function scheduleAutomatedTurn(){
  if(!isAutomatedTurn()||game.isGameOver()||aiThinking) return;
  const token=++aiToken;
  aiThinking=true; selected=null; legalTargets=[]; updatePanel(); renderBoard();
  notify(gameMode==="bvb" ? `Bot ${game.turn()==="w"?"Branco":"Sombrio"} está pensando...` : "O adversário está calculando sua jogada...");
  try{
    await ensureStockfish();
    if(token!==aiToken||!isAutomatedTurn()||game.isGameOver()) return;
    const cfg=difficultySettings[aiDifficulty]||difficultySettings.medium;
    stockfishWorker.postMessage("setoption name Skill Level value "+cfg.skill);
    stockfishWorker.postMessage("position fen "+game.fen());
    engineSearchActive=true;
    stockfishWorker.postMessage("go movetime "+cfg.movetime);
  }catch(error){
    engineSearchActive=false;
    aiThinking=false; updatePanel(); notify(error.message||"Falha ao iniciar a inteligência artificial.");
  }
}
function handleStockfishMove(from,to,promotion){
  if(ignoreNextBestmove){ ignoreNextBestmove=false; return; }
  if(!aiThinking || !engineSearchActive) return;
  engineSearchActive=false;
  aiThinking=false; updatePanel();
  if(!isAutomatedTurn()||game.isGameOver()) return;
  makeMove(from,to,promotion);
  if(gameMode==="bvb"&&!game.isGameOver()) aiTimer=setTimeout(scheduleAutomatedTurn,750);
}
function openGameModeDialog(){
  openKingdomModal("Escolha sua batalha","MODALIDADES DE JOGO",`
    <div class="mode-options">
      <label class="mode-option"><input type="radio" name="game-mode" value="pvp" ${gameMode==="pvp"?"checked":""}><span><b>⚔ Jogador vs Jogador</b><small>Duas pessoas no mesmo computador.</small></span></label>
      <label class="mode-option"><input type="radio" name="game-mode" value="pvc" ${gameMode==="pvc"?"checked":""}><span><b>♟ Jogador vs Máquina</b><small>Enfrente o Stockfish no navegador.</small></span></label>
      <label class="mode-option"><input type="radio" name="game-mode" value="bvb" ${gameMode==="bvb"?"checked":""}><span><b>✦ Bot vs Bot</b><small>Assista a uma batalha automática entre os reinos.</small></span></label>
    </div>
    <div class="mode-config">
      <label for="mode-color">Seu reino</label>
      <select id="mode-color"><option value="w" ${humanColor==="w"?"selected":""}>Reino da Luz — Brancas</option><option value="b" ${humanColor==="b"?"selected":""}>Reino Sombrio — Pretas</option></select>
      <label for="mode-difficulty">Dificuldade do adversário</label>
      <select id="mode-difficulty">
        <option value="veryeasy" ${aiDifficulty==="veryeasy"?"selected":""}>Muito fácil</option>
        <option value="easy" ${aiDifficulty==="easy"?"selected":""}>Fácil</option>
        <option value="medium" ${aiDifficulty==="medium"?"selected":""}>Médio</option>
        <option value="hard" ${aiDifficulty==="hard"?"selected":""}>Difícil</option>
        <option value="master" ${aiDifficulty==="master"?"selected":""}>Mestre</option>
      </select>
    </div>
    <p class="mode-note">Stockfish 19 Lite · WebAssembly · executado em segundo plano no navegador. A primeira partida baixa aproximadamente 1,8 MB do motor.</p>
    <button id="apply-game-mode" class="button primary mode-apply">Iniciar modalidade</button>
  `);
  const color=document.querySelector("#mode-color"), level=document.querySelector("#mode-difficulty");
  const sync=()=>{
    const mode=document.querySelector('input[name="game-mode"]:checked')?.value||"pvp";
    color.disabled=mode!=="pvc"; level.disabled=mode==="pvp";
  };
  modalContent.querySelectorAll('input[name="game-mode"]').forEach(el=>el.addEventListener("change",sync)); sync();
  document.querySelector("#apply-game-mode")?.addEventListener("click",async()=>{
    const mode=document.querySelector('input[name="game-mode"]:checked')?.value||"pvp";
    cancelAutomatedTurn(); gameMode=mode; humanColor=color.value; aiDifficulty=level.value;
    game.reset(); selected=null; legalTargets=[]; lastMove=null; closeKingdomModal(); renderBoard();
    notify(mode==="pvp"?"Partida entre dois jogadores iniciada.":mode==="pvc"?`Você joga pelo ${humanColor==="w"?"Reino da Luz":"Reino Sombrio"}.`:"Os dois bots vão iniciar a batalha!");
    if(mode!=="pvp"){
      try{notify("Preparando Stockfish 19..."); await ensureStockfish(); notify("Stockfish carregado. Boa batalha!"); scheduleAutomatedTurn();}
      catch(error){notify(error.message||"Não foi possível carregar Stockfish.");}
    }
  });
}
document.querySelector("#mode-button")?.addEventListener("click",openGameModeDialog);

renderBoard();
