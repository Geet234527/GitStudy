'use strict';

const LEVELS = {
  1: { count: 10, time: 60 },
  2: { count: 20, time: 90 },
  3: { count: 30, time: 120 },
  4: { count: 50, time: 180 }
};
const STORAGE_KEY = 'kraepelinHistory';
const MAX_HISTORY = 30;

const $ = (id) => document.getElementById(id);

const screens = ['menuScreen', 'gameScreen', 'resultScreen', 'historyScreen'];

let selectedLevel = '1';
let game = null;
let timerId = null;
let memoryHistory = [];
let clearArmed = false;

function showScreen(id) {
  screens.forEach((name) => { $(name).hidden = name !== id; });
  if (document.activeElement) document.activeElement.blur();
}

/* ---------- Pengaturan ---------- */

function selectLevel(level) {
  selectedLevel = level;
  document.querySelectorAll('.level').forEach((button) => {
    button.classList.toggle('active', button.dataset.level === level);
  });
  $('freeSettings').hidden = level !== 'free';
  $('menuError').textContent = '';
  if (level === 'free') $('startBtn').scrollIntoView({ block: 'nearest' });
}

function readConfig() {
  if (selectedLevel !== 'free') {
    return { label: 'Level ' + selectedLevel, ...LEVELS[selectedLevel] };
  }
  const count = Number($('freeCount').value);
  const time = Number($('freeTime').value);
  if (!Number.isInteger(count) || count < 1 || count > 500) {
    $('menuError').textContent = 'Jumlah soal harus bilangan bulat 1–500.';
    return null;
  }
  if (!Number.isInteger(time) || time < 10 || time > 3600) {
    $('menuError').textContent = 'Waktu harus bilangan bulat 10–3600 detik.';
    return null;
  }
  return { label: 'Mode Bebas', count, time };
}

/* ---------- Permainan ---------- */

function startGame(config) {
  stopTimer();
  game = {
    config,
    // N soal membutuhkan N + 1 angka
    digits: Array.from({ length: config.count + 1 }, () => Math.floor(Math.random() * 10)),
    answers: new Array(config.count).fill(null),
    index: 0,
    elapsed: 0,
    startedAt: performance.now(),
    paused: false,
    finished: false
  };
  $('menuError').textContent = '';
  $('pauseOverlay').hidden = true;
  $('lastText').textContent = '\u00a0';
  showScreen('gameScreen');
  renderQuestion();
  runTimer();
}

function restartGame() {
  if (game) startGame(game.config);
}

function getElapsed() {
  const running = game.paused || game.finished ? 0 : performance.now() - game.startedAt;
  return Math.min(game.elapsed + running, game.config.time * 1000);
}

function runTimer() {
  stopTimer();
  updateTimer();
  timerId = setInterval(updateTimer, 200);
}

function stopTimer() {
  clearInterval(timerId);
  timerId = null;
}

function updateTimer() {
  const total = game.config.time * 1000;
  const left = total - getElapsed();
  const seconds = Math.ceil(left / 1000);
  $('timerText').textContent = formatClock(seconds);
  $('timerText').classList.toggle('low', seconds <= 10);
  $('timeBar').style.width = (left / total * 100) + '%';
  if (left <= 0) finishGame('Waktu habis.');
}

function formatClock(seconds) {
  const m = String(Math.floor(seconds / 60)).padStart(2, '0');
  const s = String(seconds % 60).padStart(2, '0');
  return m + ':' + s;
}

function renderQuestion() {
  const { digits, index, answers, config } = game;
  const at = (i) => (i >= 0 && i < digits.length ? digits[i] : '');
  // Dikerjakan dari bawah ke atas, seperti lembar Kraepelin
  $('digitPrev').textContent = at(index - 1);
  $('digitBottom').textContent = at(index);
  $('digitTop').textContent = at(index + 1);
  $('digitNext1').textContent = at(index + 2);
  $('digitNext2').textContent = at(index + 3);
  $('progressText').textContent = (index + 1) + '/' + config.count;
  $('answerBox').textContent = answers[index] === null ? '_' : answers[index];
}

function canPlay() {
  return game && !game.paused && !game.finished && !$('gameScreen').hidden;
}

function handleKey(key) {
  if (!canPlay()) return;
  // Cegah jawaban masuk setelah waktu habis
  if (getElapsed() >= game.config.time * 1000) {
    updateTimer();
    return;
  }

  if (key === 'back') {
    if (game.index === 0) return;
    game.index -= 1;
    game.answers[game.index] = null;
    $('lastText').textContent = 'Isi ulang';
    renderQuestion();
    return;
  }

  const value = key === 'skip' ? null : Number(key);
  game.answers[game.index] = value;
  $('lastText').textContent = value === null ? 'Dilewati' : 'Terisi: ' + value;
  game.index += 1;

  if (game.index >= game.config.count) {
    finishGame('Semua soal sudah dilalui.');
  } else {
    renderQuestion();
  }
}

function pauseGame() {
  if (!canPlay()) return;
  game.elapsed = getElapsed();
  game.paused = true;
  stopTimer();
  $('pauseOverlay').hidden = false;
}

function resumeGame() {
  if (!game || !game.paused || game.finished) return;
  game.paused = false;
  game.startedAt = performance.now();
  $('pauseOverlay').hidden = true;
  runTimer();
}

function quitGame() {
  stopTimer();
  game = null;
  showScreen('menuScreen');
}

/* ---------- Penilaian ---------- */

function finishGame(reason) {
  if (!game || game.finished) return;
  game.elapsed = getElapsed();
  game.finished = true;
  stopTimer();

  const review = game.answers.map((answer, i) => {
    const a = game.digits[i];
    const b = game.digits[i + 1];
    const key = (a + b) % 10;
    const status = answer === null ? 'empty' : answer === key ? 'correct' : 'wrong';
    return { a, b, key, answer, status };
  });

  const countOf = (status) => review.filter((item) => item.status === status).length;
  const correct = countOf('correct');
  const wrong = countOf('wrong');
  const empty = countOf('empty');
  const answered = correct + wrong;
  const seconds = Math.max(game.elapsed / 1000, 0.1);

  const result = {
    date: Date.now(),
    label: game.config.label,
    count: game.config.count,
    time: game.config.time,
    correct,
    wrong,
    empty,
    accuracy: answered ? Math.round(correct / answered * 100) : 0,
    speed: Number((answered / seconds * 60).toFixed(1)),
    average: answered ? Number((seconds / answered).toFixed(2)) : 0,
    duration: Number(seconds.toFixed(1))
  };

  saveHistory(result);
  showResult(result, review, reason);
}

function showResult(result, review, reason) {
  $('resultMode').textContent = result.label + ' · ' + result.count + ' soal';
  $('finishReason').textContent = reason;
  $('resCorrect').textContent = result.correct;
  $('resWrong').textContent = result.wrong;
  $('resEmpty').textContent = result.empty;
  $('resAccuracy').textContent = result.accuracy + '%';
  $('resSpeed').textContent = result.speed + ' jawaban/menit';
  $('resAverage').textContent = result.average ? result.average + ' detik' : '-';
  $('resDuration').textContent = result.duration + ' detik';

  const names = { correct: 'Benar', wrong: 'Salah', empty: 'Kosong' };
  const fragment = document.createDocumentFragment();
  review.forEach((item, i) => {
    const li = document.createElement('li');
    li.className = item.status;
    const yours = item.answer === null ? '-' : item.answer;
    li.textContent = (i + 1) + '. ' + item.a + ' + ' + item.b + ' = ' + (item.a + item.b) +
      ' → kunci ' + item.key + ' | jawabanmu ' + yours + ' (' + names[item.status] + ')';
    fragment.appendChild(li);
  });
  $('reviewList').replaceChildren(fragment);

  showScreen('resultScreen');
  document.querySelector('#resultScreen .scroll').scrollTop = 0;
}

/* ---------- Riwayat ---------- */

function loadHistory() {
  try {
    const data = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    return Array.isArray(data) ? data.filter((item) => item && typeof item === 'object') : [];
  } catch (error) {
    return memoryHistory;
  }
}

function saveHistory(result) {
  memoryHistory = [result, ...loadHistory()].slice(0, MAX_HISTORY);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(memoryHistory));
  } catch (error) {
    // Penyimpanan diblokir: riwayat hanya bertahan selama halaman terbuka
  }
}

function showHistory() {
  const history = loadHistory();
  const fragment = document.createDocumentFragment();
  history.forEach((item) => {
    const li = document.createElement('li');
    const title = document.createElement('b');
    const detail = document.createElement('div');
    title.textContent = item.label + ' · ' + new Date(item.date).toLocaleString('id-ID');
    detail.textContent = 'B ' + item.correct + ' · S ' + item.wrong + ' · K ' + item.empty +
      ' · Akurasi ' + item.accuracy + '% · ' + item.speed + '/menit · ' + item.duration + ' dtk';
    li.append(title, detail);
    fragment.appendChild(li);
  });
  $('historyList').replaceChildren(fragment);
  $('historyEmpty').hidden = history.length > 0;
  $('clearBtn').disabled = history.length === 0;
  resetClearButton();
  showScreen('historyScreen');
}

function resetClearButton() {
  clearArmed = false;
  $('clearBtn').textContent = 'Hapus Riwayat';
}

function clearHistory() {
  // Perlu dua kali ketuk agar tidak terhapus tanpa sengaja
  if (!clearArmed) {
    clearArmed = true;
    $('clearBtn').textContent = 'Ketuk lagi untuk hapus';
    return;
  }
  memoryHistory = [];
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch (error) {
    // Abaikan jika penyimpanan diblokir
  }
  showHistory();
}

/* ---------- Event ---------- */

$('levelList').addEventListener('click', (event) => {
  const button = event.target.closest('.level');
  if (button) selectLevel(button.dataset.level);
});

$('startBtn').addEventListener('click', () => {
  const config = readConfig();
  if (config) startGame(config);
});

$('keypad').addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (button) handleKey(button.dataset.key);
});

$('pauseBtn').addEventListener('click', pauseGame);
$('resumeBtn').addEventListener('click', resumeGame);
$('restartBtn').addEventListener('click', restartGame);
$('pauseRestartBtn').addEventListener('click', restartGame);
$('quitBtn').addEventListener('click', quitGame);
$('againBtn').addEventListener('click', restartGame);
$('menuBtn').addEventListener('click', quitGame);
$('historyBtn').addEventListener('click', showHistory);
$('historyBackBtn').addEventListener('click', () => showScreen('menuScreen'));
$('clearBtn').addEventListener('click', clearHistory);

document.addEventListener('keydown', (event) => {
  if ($('gameScreen').hidden || event.ctrlKey || event.metaKey || event.altKey) return;
  if (/^[0-9]$/.test(event.key)) {
    if (!event.repeat) handleKey(event.key);
  } else if (event.key === 'Backspace') {
    event.preventDefault();
    handleKey('back');
  } else if (event.key === ' ') {
    event.preventDefault();
    if (document.activeElement) document.activeElement.blur();
    if (!event.repeat) handleKey('skip');
  } else if (event.key === 'Escape') {
    if (game && game.paused) resumeGame();
    else pauseGame();
  }
});

// Jeda otomatis saat pindah aplikasi atau layar mati
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pauseGame();
});
