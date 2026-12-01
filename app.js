// ==========================================================================
// KANJI MASTER IPAD APPLICATION LOGIC
// ==========================================================================

const KANJI_DATA_URL = 'kanji.json';
const PAGE_SIZE = 60;

// App State
let fullDataset = [];
let filteredItems = [];
let currentPage = 1;
let currentPracticeKanji = null;
let currentPracticeIdx = 0;
let showGuide = true;
let showNumbers = true;
const strokeAnimState = {
  modal: { rafId: null, timerId: null },
  canvas: { rafId: null, timerId: null }
};

function cancelStrokeAnimation(target) {
  const state = strokeAnimState[target];
  if (!state) return;
  if (state.rafId) {
    cancelAnimationFrame(state.rafId);
    state.rafId = null;
  }
  if (state.timerId) {
    clearTimeout(state.timerId);
    state.timerId = null;
  }
}

// ==========================================================================
// UTILITIES: ESCAPING, AUDIO (TTS), KANA-TO-ROMAJI
// ==========================================================================

/**
 * Escapes HTML special characters for safe template insertion.
 */
function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getPrimarySpokenText(kanjiItem) {
  if (!kanjiItem) return '';
  return (
    (Array.isArray(kanjiItem.kunyomi) && kanjiItem.kunyomi[0]) ||
    (Array.isArray(kanjiItem.onyomi) && kanjiItem.onyomi[0]) ||
    kanjiItem.kanji ||
    ''
  );
}

let activeAudioObj = null;

function speakJapanese(text) {
  if (!text) return;
  const cleanText = text.replace(/[()[\]/\-]/g, '').trim();
  if (!cleanText) return;

  if (activeAudioObj) {
    try {
      activeAudioObj.pause();
      activeAudioObj.currentTime = 0;
    } catch (e) {}
    activeAudioObj = null;
  }

  let spoken = false;

  // 1. Try browser Web Speech API
  if ('speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
      const voices = window.speechSynthesis.getVoices() || [];
      const jaVoice = voices.find(
        (v) =>
          (v.lang && v.lang.startsWith('ja')) ||
          (v.name && v.name.toLowerCase().includes('japan'))
      );

      if (jaVoice) {
        const utterance = new SpeechSynthesisUtterance(cleanText);
        utterance.voice = jaVoice;
        utterance.lang = 'ja-JP';
        utterance.rate = 0.88;
        utterance.pitch = 1.0;
        window.speechSynthesis.speak(utterance);
        spoken = true;
        return;
      }
    } catch (e) {
      console.warn('SpeechSynthesis error:', e);
    }
  }

  // 2. Audio Stream Fallback (Google Translate TTS)
  try {
    const audioUrl = `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=ja&q=${encodeURIComponent(cleanText)}`;
    activeAudioObj = new Audio(audioUrl);
    activeAudioObj
      .play()
      .then(() => {
        spoken = true;
      })
      .catch(() => {
        if ('speechSynthesis' in window && !spoken) {
          try {
            const utterance = new SpeechSynthesisUtterance(cleanText);
            utterance.lang = 'ja-JP';
            window.speechSynthesis.speak(utterance);
          } catch (err) {}
        }
      });
  } catch (err) {
    console.warn('Audio fallback failed:', err);
  }
}

if ('speechSynthesis' in window) {
  window.speechSynthesis.onvoiceschanged = () => {
    window.speechSynthesis.getVoices();
  };
  window.speechSynthesis.getVoices();
}

const KANA_MAP = {
  あ: 'a', い: 'i', う: 'u', え: 'e', お: 'o',
  か: 'ka', き: 'ki', く: 'ku', け: 'ke', こ: 'ko',
  さ: 'sa', し: 'shi', す: 'su', せ: 'se', そ: 'so',
  た: 'ta', ち: 'chi', つ: 'tsu', て: 'te', と: 'to',
  な: 'na', に: 'ni', ぬ: 'nu', ね: 'ne', の: 'no',
  は: 'ha', ひ: 'hi', ふ: 'fu', へ: 'he', ほ: 'ho',
  ま: 'ma', み: 'mi', む: 'mu', め: 'me', も: 'mo',
  や: 'ya', ゆ: 'yu', よ: 'yo',
  ら: 'ra', り: 'ri', る: 'ru', れ: 're', ろ: 'ro',
  わ: 'wa', を: 'wo', ん: 'n',
  が: 'ga', ぎ: 'gi', ぐ: 'gu', げ: 'ge', ご: 'go',
  ざ: 'za', じ: 'ji', ず: 'zu', ぜ: 'ze', ぞ: 'zo',
  だ: 'da', ぢ: 'ji', づ: 'zu', で: 'de', ど: 'do',
  ば: 'ba', び: 'bi', ぶ: 'bu', べ: 'be', ぼ: 'bo',
  ぱ: 'pa', ぴ: 'pi', ぷ: 'pu', ぺ: 'pe', ぽ: 'po',
  きゃ: 'kya', きゅ: 'kyu', きょ: 'kyo',
  しゃ: 'sha', しゅ: 'shu', しょ: 'sho',
  ちゃ: 'cha', ちゅ: 'chu', ちょ: 'cho',
  にゃ: 'nya', にゅ: 'nyu', にょ: 'nyo',
  ひゃ: 'hya', ひゅ: 'hyu', ひょ: 'hyo',
  みゃ: 'mya', みゅ: 'myu', みょ: 'myo',
  りゃ: 'rya', りゅ: 'ryu', りょ: 'ryo',
  ぎゃ: 'gya', ぎゅ: 'gyu', ぎょ: 'gyo',
  じゃ: 'ja', じゅ: 'ju', じょ: 'jo',
  びゃ: 'bya', びゅ: 'byu', びょ: 'byo',
  ぴゃ: 'pya', ぴゅ: 'pyu', ぴょ: 'pyo',

  ア: 'a', イ: 'i', ウ: 'u', エ: 'e', オ: 'o',
  カ: 'ka', キ: 'ki', ク: 'ku', ケ: 'ke', コ: 'ko',
  サ: 'sa', シ: 'shi', ス: 'su', セ: 'se', ソ: 'so',
  タ: 'ta', チ: 'chi', ツ: 'tsu', テ: 'te', ト: 'to',
  ナ: 'na', ニ: 'ni', ヌ: 'nu', ネ: 'ne', ノ: 'no',
  ハ: 'ha', ヒ: 'hi', フ: 'fu', ヘ: 'he', ホ: 'ho',
  マ: 'ma', ミ: 'mi', ム: 'mu', メ: 'me', モ: 'mo',
  ヤ: 'ya', ユ: 'yu', ヨ: 'yo',
  ラ: 'ra', リ: 'ri', ル: 'ru', レ: 're', ロ: 'ro',
  ワ: 'wa', ヲ: 'wo', ン: 'n',
  ガ: 'ga', ギ: 'gi', グ: 'gu', ゲ: 'ge', ゴ: 'go',
  ザ: 'za', ジ: 'ji', ズ: 'zu', ゼ: 'ze', ゾ: 'zo',
  ダ: 'da', ヂ: 'ji', ヅ: 'zu', デ: 'de', ド: 'do',
  バ: 'ba', ビ: 'bi', ブ: 'bu', ベ: 'be', ボ: 'bo',
  パ: 'pa', ピ: 'pi', プ: 'pu', ペ: 'pe', ポ: 'po',
  キャ: 'kya', キュ: 'kyu', キョ: 'kyo',
  シャ: 'sha', シュ: 'shu', ショ: 'sho',
  チャ: 'cha', チュ: 'chu', チョ: 'cho',
  ニャ: 'nya', ニュ: 'nyu', ニョ: 'nyo',
  ヒャ: 'hya', ヒュ: 'hyu', ヒョ: 'hyo',
  ミャ: 'mya', ミュ: 'myu', ミョ: 'myo',
  リャ: 'rya', リュ: 'ryu', リョ: 'ryo',
  ギャ: 'gya', ギュ: 'gyu', ギョ: 'gyo',
  ジャ: 'ja', ジュ: 'ju', ジョ: 'jo',
  ビャ: 'bya', ビュ: 'byu', ビョ: 'byo',
  ピャ: 'pya', ピュ: 'pyu', ピョ: 'pyo'
};

function kanaToRomaji(kana) {
  if (!kana) return '';
  const str = kana.replace(/[.-]/g, '');
  let res = '';
  let i = 0;
  while (i < str.length) {
    const ch = str.substr(i, 1);
    if ((ch === 'っ' || ch === 'ッ') && i + 1 < str.length) {
      const nextPair = str.substr(i + 1, 2);
      const nextRomaji = KANA_MAP[nextPair] || KANA_MAP[str.substr(i + 1, 1)] || '';
      if (nextRomaji) {
        res += nextRomaji[0];
        i++;
        continue;
      }
    }
    if (i + 1 < str.length) {
      const pair = str.substr(i, 2);
      if (KANA_MAP[pair]) {
        res += KANA_MAP[pair];
        i += 2;
        continue;
      }
    }
    res += KANA_MAP[ch] || ch;
    i++;
  }
  return res;
}

function formatReadingWithRomaji(kana) {
  if (!kana) return '';
  const r = kanaToRomaji(kana);
  return r ? `${kana} (${r})` : kana;
}

function showToast(msg) {
  const toast = document.getElementById('toast-notification');
  if (!toast) return;
  toast.textContent = msg;
  toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), 2500);
}

// ==========================================================================
// STORAGE & SRS PERSISTENCE
// ==========================================================================

const storage = {
  reviews: JSON.parse(localStorage.getItem('kanji_reviews') || '{}'),
  quizStats: JSON.parse(
    localStorage.getItem('kanji_quiz_stats') || '{"totalQuestions":0, "totalCorrect":0}'
  ),
  srs: JSON.parse(localStorage.getItem('kanji_srs_data') || '{}'),

  incReview(id) {
    this.reviews[id] = (this.reviews[id] || 0) + 1;
    localStorage.setItem('kanji_reviews', JSON.stringify(this.reviews));
    updateHeader();
    return this.reviews[id];
  },

  recordQuiz(correct, total) {
    this.quizStats.totalQuestions += total;
    this.quizStats.totalCorrect += correct;
    localStorage.setItem('kanji_quiz_stats', JSON.stringify(this.quizStats));
  },

  recordSRS(id, grade) {
    const now = Date.now();
    const card = this.srs[id] || { interval: 0, ease: 2.5, reps: 0, nextReview: now };

    if (grade === 'again') {
      card.reps = 0;
      card.interval = 1;
      card.nextReview = now + 10 * 60 * 1000;
    } else if (grade === 'hard') {
      card.interval = Math.max(1, Math.round((card.interval || 1) * 1.2));
      card.ease = Math.max(1.3, card.ease - 0.15);
      card.nextReview = now + card.interval * 24 * 60 * 60 * 1000;
      card.reps++;
    } else if (grade === 'good') {
      if (card.reps === 0) card.interval = 1;
      else if (card.reps === 1) card.interval = 3;
      else card.interval = Math.round(card.interval * card.ease);
      card.nextReview = now + card.interval * 24 * 60 * 60 * 1000;
      card.reps++;
    } else if (grade === 'easy') {
      if (card.reps === 0) card.interval = 4;
      else card.interval = Math.round(card.interval * card.ease * 1.3);
      card.ease += 0.15;
      card.nextReview = now + card.interval * 24 * 60 * 60 * 1000;
      card.reps++;
    }

    this.srs[id] = card;
    localStorage.setItem('kanji_srs_data', JSON.stringify(this.srs));
    this.incReview(id);
    updateHeader();
    return card;
  },

  getDueSRSCards(level = 'all') {
    const now = Date.now();
    let pool = fullDataset;
    if (level !== 'all') {
      pool = pool.filter((k) => k && k.jlpt === level);
    }
    return pool.filter((k) => {
      const c = this.srs[k.id];
      if (!c) return true;
      return c.nextReview <= now;
    });
  },

  getReview(id) {
    return this.reviews[id] || 0;
  },
  getTotal() {
    return Object.values(this.reviews).reduce((a, b) => a + b, 0);
  },
  getUniqueCount() {
    return Object.keys(this.reviews).length;
  },
  getMasteredSRSCount() {
    return Object.values(this.srs).filter((c) => c.interval >= 14).length;
  }
};

// ==========================================================================
// DATA LOADING & INITIALIZATION
// ==========================================================================

async function loadKanjiDataset() {
  const grid = document.getElementById('kanji-grid');
  if (grid) {
    grid.innerHTML =
      '<div class="grid-status-msg"><i class="fa-solid fa-spinner fa-spin"></i> Loading Kanji dataset...</div>';
  }

  const response = await fetch(KANJI_DATA_URL);
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} (${response.statusText})`);
  }

  const data = await response.json();
  if (!Array.isArray(data)) {
    throw new Error('Expected an array in kanji.json');
  }
  return data;
}

async function initApp() {
  bindStaticEvents();
  initPrecisionCanvas();

  try {
    fullDataset = await loadKanjiDataset();

    const quickTotal = document.getElementById('quick-total-count');
    if (quickTotal) quickTotal.textContent = fullDataset.length.toLocaleString();

    applyFilters();
    initQuizEngine();
    initSRSFlashcards();
    updateHeader();

    if (fullDataset.length > 0) {
      updatePracticeKanji(fullDataset[0]);
    }
  } catch (err) {
    console.error('Failed to load Kanji data:', err);
    const grid = document.getElementById('kanji-grid');
    if (grid) {
      grid.innerHTML = `<div class="grid-status-msg grid-status-msg--error">
        <i class="fa-solid fa-triangle-exclamation"></i>
        Could not load <code>${escapeHtml(KANJI_DATA_URL)}</code>. Make sure you are running the app via a local web server (e.g. <code>npx serve</code> or VS Code Live Server).
      </div>`;
    }
    showToast('Failed to load kanji.json');
  }
}

function updateHeader() {
  const revEl = document.getElementById('quick-reviews-count');
  if (revEl) revEl.textContent = storage.getTotal();

  const dueEl = document.getElementById('quick-srs-due');
  if (dueEl) {
    dueEl.textContent = storage.getDueSRSCards('all').length;
  }
}

// ==========================================================================
// LIBRARY FILTER & DYNAMIC CARD GRID
// ==========================================================================

function applyFilters() {
  const search = (document.getElementById('kanji-search-input').value || '').toLowerCase().trim();
  const jlpt = document.getElementById('jlpt-filter').value;

  filteredItems = fullDataset.filter((item) => {
    if (!item) return false;
    const kunArr = Array.isArray(item.kunyomi) ? item.kunyomi : [];
    const onArr = Array.isArray(item.onyomi) ? item.onyomi : [];
    const meaningText = item.meaning ? item.meaning.toLowerCase() : '';

    const matchSearch =
      !search ||
      (item.kanji && item.kanji.includes(search)) ||
      meaningText.includes(search) ||
      kunArr.some((k) => k && (k.includes(search) || kanaToRomaji(k).includes(search))) ||
      onArr.some((o) => o && (o.includes(search) || kanaToRomaji(o).includes(search)));

    const matchJlpt = jlpt === 'all' || item.jlpt === jlpt;
    return matchSearch && matchJlpt;
  });

  currentPage = 1;
  renderGridPage();
}

function buildKanjiCardHtml(item) {
  const kun1 =
    Array.isArray(item.kunyomi) && item.kunyomi.length > 0
      ? formatReadingWithRomaji(item.kunyomi[0])
      : '';
  const on1 =
    Array.isArray(item.onyomi) && item.onyomi.length > 0
      ? formatReadingWithRomaji(item.onyomi[0])
      : '';

  return `
    <div class="kanji-card" data-kanji-id="${escapeHtml(item.id)}">
      <span class="card-jlpt-tag">${escapeHtml(item.jlpt || 'N1')}</span>
      <span class="card-review-tag"><i class="fa-solid fa-eye"></i> ${storage.getReview(item.id)}</span>
      <div class="kanji-symbol">${escapeHtml(item.kanji || '')}</div>
      <div class="kanji-meaning">${escapeHtml(item.meaning || 'Meaning N/A')}</div>
      <div class="kanji-readings-mini">
        <span class="badge kunyomi">${escapeHtml(kun1)}</span>
        <span class="badge onyomi">${escapeHtml(on1)}</span>
      </div>
    </div>
  `;
}

function renderGridPage() {
  const grid = document.getElementById('kanji-grid');
  if (!grid) return;

  const totalPages = Math.ceil(filteredItems.length / PAGE_SIZE) || 1;
  const curPageEl = document.getElementById('current-page-num');
  const totPageEl = document.getElementById('total-page-num');
  if (curPageEl) curPageEl.textContent = currentPage;
  if (totPageEl) totPageEl.textContent = totalPages;

  const startIdx = (currentPage - 1) * PAGE_SIZE;
  const pageItems = filteredItems.slice(startIdx, startIdx + PAGE_SIZE);

  if (pageItems.length === 0) {
    grid.innerHTML = '<div class="grid-status-msg">No Kanji found matching your filter.</div>';
    return;
  }

  grid.innerHTML = pageItems.map(buildKanjiCardHtml).join('');
}

// ==========================================================================
// DETAIL MODAL WITH RADICALS, AUDIO & SEQUENTIAL STROKE ANIMATION
// ==========================================================================

function getCenteredSvgTransform(groupEl, viewBoxSize) {
  let bbox = null;
  try {
    const raw = groupEl.getBBox();
    if (raw && raw.width > 0 && raw.height > 0) {
      bbox = raw;
    }
  } catch (e) {}

  if (!bbox) {
    bbox = { x: 0, y: 0, width: 109, height: 109 };
  }

  const targetSpan = viewBoxSize * 0.64;
  const maxScale = (viewBoxSize * 0.66) / 100;
  const scale = Math.min(maxScale, targetSpan / Math.max(bbox.width, bbox.height, 1));
  const cx = bbox.x + bbox.width / 2;
  const cy = bbox.y + bbox.height / 2;

  return {
    tx: viewBoxSize / 2 - cx * scale,
    ty: viewBoxSize / 2 - cy * scale,
    scale
  };
}

function getStrokeGeometryInfo(pathEl, tx, ty, scale) {
  try {
    const len = pathEl.getTotalLength();
    if (!len || !Number.isFinite(len)) return null;
    const p0 = pathEl.getPointAtLength(0);
    const sampleDist = Math.min(len, Math.max(4, len * 0.18));
    const p1 = pathEl.getPointAtLength(sampleDist);
    const pEnd = pathEl.getPointAtLength(len);
    const pPreEnd = pathEl.getPointAtLength(Math.max(0, len - Math.min(len * 0.18, 8)));

    const startAngleDeg = (Math.atan2(p1.y - p0.y, p1.x - p0.x) * 180) / Math.PI;
    const endAngleDeg = (Math.atan2(pEnd.y - pPreEnd.y, pEnd.x - pPreEnd.x) * 180) / Math.PI;

    return {
      len,
      start: { x: tx + p0.x * scale, y: ty + p0.y * scale },
      end: { x: tx + pEnd.x * scale, y: ty + pEnd.y * scale },
      startAngleDeg,
      endAngleDeg
    };
  } catch (e) {
    return null;
  }
}

function renderStrokeNumberBadges(numbersGroup, pathEls, tx, ty, scale, viewBoxSize, activeIdx = -1) {
  if (!numbersGroup) return;
  const isDark = document.body.classList.contains('dark-theme');
  const defaultColor = isDark ? '#e9d5ff' : '#2e1065';
  const activeColor = '#d97706';
  const badgeBg = isDark ? 'rgba(18, 16, 26, 0.88)' : 'rgba(255, 255, 255, 0.92)';
  const badgeBorder = isDark ? 'rgba(221, 214, 254, 0.32)' : 'rgba(59, 29, 110, 0.25)';

  numbersGroup.innerHTML = pathEls
    .map((pathEl, idx) => {
      const info = getStrokeGeometryInfo(pathEl, tx, ty, scale);
      if (!info) return '';

      const isActive = idx === activeIdx;
      const color = isActive ? activeColor : defaultColor;
      const border = isActive ? activeColor : badgeBorder;
      const labelNum = String(idx + 1);
      const pillW = labelNum.length > 1 ? 31 : 25;
      const pillH = 16;

      // Offset badge slightly away from the start point so it stays clear of the stroke
      const rad = (info.startAngleDeg * Math.PI) / 180;
      const perpX = Math.sin(rad) * 13;
      const perpY = -Math.cos(rad) * 13;
      const bx = Math.min(viewBoxSize - pillW / 2 - 4, Math.max(pillW / 2 + 4, info.start.x + perpX));
      const by = Math.min(viewBoxSize - pillH / 2 - 4, Math.max(pillH / 2 + 4, info.start.y + perpY));

      const numX = bx - 4.5;
      const arrowX = bx + (labelNum.length > 1 ? 7.5 : 5.5);

      return `
        <g class="stroke-badge" opacity="${activeIdx >= 0 && !isActive ? '0.45' : '1'}">
          <circle cx="${info.start.x.toFixed(1)}" cy="${info.start.y.toFixed(1)}" r="${isActive ? 4 : 2.6}" fill="${color}" />
          <path d="M-3,-2.5 L2.5,0 L-3,2.5" transform="translate(${info.end.x.toFixed(1)}, ${info.end.y.toFixed(1)}) rotate(${info.endAngleDeg.toFixed(1)})" fill="none" stroke="${color}" stroke-width="${isActive ? 2 : 1.4}" stroke-linecap="round" stroke-linejoin="round" opacity="${isActive ? 0.95 : 0.65}" />
          <rect x="${(bx - pillW / 2).toFixed(1)}" y="${(by - pillH / 2).toFixed(1)}" width="${pillW}" height="${pillH}" rx="8" fill="${badgeBg}" stroke="${border}" stroke-width="${isActive ? 1.4 : 1}" />
          <text x="${numX.toFixed(1)}" y="${(by + 3.6).toFixed(1)}" fill="${color}" font-size="10.5" font-weight="800" text-anchor="middle">${labelNum}</text>
          <path d="M-3.2,0 L2.8,0 M0.6,-2.3 L3.1,0 L0.6,2.3" transform="translate(${arrowX.toFixed(1)}, ${by.toFixed(1)}) rotate(${info.startAngleDeg.toFixed(1)})" fill="none" stroke="${color}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
        </g>
      `;
    })
    .join('');
}

function renderAnimatedStrokeSvg(container, strokePaths, viewBoxSize, baseWidth, activeWidth, timerRefName, onComplete) {
  cancelStrokeAnimation(timerRefName);

  const isModal = timerRefName === 'modal';
  const isDark = isModal || document.body.classList.contains('dark-theme');
  const baseColor = isModal ? '#ddd6fe' : isDark ? '#ddd6fe' : '#3b1d6e';
  const ghostColor = isDark ? '#a78bfa' : '#3b1d6e';
  const activeColor = '#f59e0b';
  const glowColor = isDark ? 'rgba(245, 158, 11, 0.34)' : 'rgba(245, 158, 11, 0.28)';
  const penTipHalo = isDark ? '#140b24' : '#ffffff';

  const pathsHtml = strokePaths
    .map((p) => `<path d="${escapeHtml(p)}" fill="none" />`)
    .join('');

  container.innerHTML = `
    <svg viewBox="0 0 ${viewBoxSize} ${viewBoxSize}" style="width:100%; height:100%;">
      <g class="stroke-ghost-layer" stroke="${ghostColor}" stroke-opacity="0.13" stroke-linecap="round" stroke-linejoin="round">${pathsHtml}</g>
      <g class="stroke-glow-layer" stroke="${glowColor}" stroke-linecap="round" stroke-linejoin="round">${pathsHtml}</g>
      <g class="stroke-paths-layer" stroke-linecap="round" stroke-linejoin="round">${pathsHtml}</g>
      <g class="stroke-guides-layer"></g>
      <g class="stroke-numbers-layer"></g>
      <g class="stroke-pen-tip" visibility="hidden">
        <circle r="${isModal ? 6 : 12}" fill="${activeColor}" fill-opacity="0.24" />
        <circle r="${isModal ? 3.5 : 6.8}" fill="${activeColor}" stroke="${penTipHalo}" stroke-width="${isModal ? 1.5 : 2.2}" />
      </g>
    </svg>
  `;

  const svgEl = container.querySelector('svg');
  const ghostGroup = svgEl.querySelector('.stroke-ghost-layer');
  const glowGroup = svgEl.querySelector('.stroke-glow-layer');
  const pathsGroup = svgEl.querySelector('.stroke-paths-layer');
  const guidesLayer = svgEl.querySelector('.stroke-guides-layer');
  const numbersGroup = svgEl.querySelector('.stroke-numbers-layer');
  const penTip = svgEl.querySelector('.stroke-pen-tip');

  const { tx, ty, scale } = getCenteredSvgTransform(pathsGroup, viewBoxSize);
  const transformStr = `translate(${tx.toFixed(2)}, ${ty.toFixed(2)}) scale(${scale.toFixed(4)})`;
  ghostGroup.setAttribute('transform', transformStr);
  glowGroup.setAttribute('transform', transformStr);
  pathsGroup.setAttribute('transform', transformStr);

  // Use local stroke widths + SVG attributes so stroke-dashoffset animates identically across Safari/iPadOS & Chrome
  const localBaseWidth = baseWidth / scale;
  const localActiveWidth = activeWidth / scale;
  const localGlowWidth = (activeWidth + (isModal ? 4 : 9)) / scale;
  ghostGroup.setAttribute('stroke-width', localBaseWidth.toFixed(3));
  glowGroup.setAttribute('stroke-width', localGlowWidth.toFixed(3));

  const pathEls = Array.from(pathsGroup.querySelectorAll('path'));
  const glowEls = Array.from(glowGroup.querySelectorAll('path'));
  const lengths = pathEls.map((el) => {
    try {
      return Math.max(1, el.getTotalLength());
    } catch (e) {
      return 1;
    }
  });

  const hidePath = (el, len) => {
    const dash = (len + 2).toFixed(2);
    el.setAttribute('stroke-dasharray', `${dash} ${dash}`);
    el.setAttribute('stroke-dashoffset', dash);
    el.setAttribute('visibility', 'hidden');
  };

  pathEls.forEach((el, i) => {
    el.setAttribute('stroke', baseColor);
    el.setAttribute('stroke-width', localBaseWidth.toFixed(3));
    hidePath(el, lengths[i]);
  });
  glowEls.forEach((el, i) => hidePath(el, lengths[i]));

  if (!isModal && showNumbers) {
    renderStrokeNumberBadges(numbersGroup, pathEls, tx, ty, scale, viewBoxSize, 0);
  }

  const animState = strokeAnimState[timerRefName];
  let strokeIdx = 0;

  function renderActiveEndpointGuides(pathEl) {
    if (!guidesLayer) return;
    const info = getStrokeGeometryInfo(pathEl, tx, ty, scale);
    if (!info) {
      guidesLayer.innerHTML = '';
      return;
    }
    const rStart = isModal ? 2.4 : 4.2;
    const rEnd = isModal ? 3.2 : 5.8;
    guidesLayer.innerHTML = `
      <circle cx="${info.start.x.toFixed(1)}" cy="${info.start.y.toFixed(1)}" r="${rStart}" fill="${activeColor}" />
      <circle cx="${info.end.x.toFixed(1)}" cy="${info.end.y.toFixed(1)}" r="${rEnd}" fill="none" stroke="${activeColor}" stroke-width="${isModal ? 1.2 : 1.8}" stroke-dasharray="2.5 2" opacity="0.85" />
    `;
  }

  function animateNextStroke() {
    if (strokeIdx >= pathEls.length) {
      if (penTip) penTip.setAttribute('visibility', 'hidden');
      if (guidesLayer) guidesLayer.innerHTML = '';
      pathEls.forEach((el) => {
        el.setAttribute('visibility', 'visible');
        el.setAttribute('stroke', baseColor);
        el.setAttribute('stroke-width', localBaseWidth.toFixed(3));
        el.setAttribute('stroke-dashoffset', '0');
      });
      glowEls.forEach((el) => el.setAttribute('visibility', 'hidden'));
      if (!isModal && showNumbers) {
        renderStrokeNumberBadges(numbersGroup, pathEls, tx, ty, scale, viewBoxSize, -1);
      }
      if (onComplete) onComplete();
      return;
    }

    const currentEl = pathEls[strokeIdx];
    const currentGlowEl = glowEls[strokeIdx];
    const totalLen = lengths[strokeIdx];
    const durationMs = isModal
      ? Math.max(400, Math.min(1200, 280 + totalLen * 9))
      : Math.max(520, Math.min(1600, 380 + totalLen * 11.5));
    const pauseAfterMs = isModal ? 160 : 220;

    if (!isModal && showNumbers) {
      renderStrokeNumberBadges(numbersGroup, pathEls, tx, ty, scale, viewBoxSize, strokeIdx);
    }
    renderActiveEndpointGuides(currentEl);

    const dash = totalLen + 2;
    currentEl.setAttribute('visibility', 'visible');
    currentEl.setAttribute('stroke', activeColor);
    currentEl.setAttribute('stroke-width', localActiveWidth.toFixed(3));
    currentEl.setAttribute('stroke-dashoffset', dash.toFixed(2));

    if (currentGlowEl) {
      currentGlowEl.setAttribute('visibility', 'visible');
      currentGlowEl.setAttribute('stroke-dashoffset', dash.toFixed(2));
    }

    let startTime = null;

    function frame(timestamp) {
      if (startTime === null) startTime = timestamp;
      const elapsed = timestamp - startTime;
      const rawProgress = Math.min(1, elapsed / durationMs);
      // Smooth sine ease-in-out for steady human handwriting motion
      const eased = 0.5 - Math.cos(Math.PI * rawProgress) / 2;
      const drawnLen = Math.max(0.5, totalLen * eased);
      const offsetVal = Math.max(0, dash - drawnLen).toFixed(2);

      currentEl.setAttribute('stroke-dashoffset', offsetVal);
      if (currentGlowEl) {
        currentGlowEl.setAttribute('stroke-dashoffset', offsetVal);
      }

      if (penTip) {
        try {
          const pt = currentEl.getPointAtLength(Math.min(totalLen, drawnLen));
          penTip.setAttribute('transform', `translate(${(tx + pt.x * scale).toFixed(2)}, ${(ty + pt.y * scale).toFixed(2)})`);
          penTip.setAttribute('visibility', 'visible');
        } catch (e) {}
      }

      if (rawProgress < 1) {
        animState.rafId = requestAnimationFrame(frame);
      } else {
        animState.rafId = null;
        currentEl.setAttribute('stroke-dashoffset', '0');
        currentEl.setAttribute('stroke', baseColor);
        currentEl.setAttribute('stroke-width', localBaseWidth.toFixed(3));
        if (currentGlowEl) currentGlowEl.setAttribute('visibility', 'hidden');
        if (penTip) penTip.setAttribute('visibility', 'hidden');

        strokeIdx++;
        animState.timerId = setTimeout(animateNextStroke, pauseAfterMs);
      }
    }

    animState.rafId = requestAnimationFrame(frame);
  }

  animateNextStroke();
}

function animateModalStrokes(strokePaths) {
  const strokeContainer = document.getElementById('modal-stroke-svg-container');
  if (!strokeContainer) return;

  cancelStrokeAnimation('modal');

  if (!strokePaths || strokePaths.length === 0) {
    strokeContainer.innerHTML =
      '<div class="no-stroke-data"><i class="fa-solid fa-circle-info"></i> No stroke paths</div>';
    return;
  }

  renderAnimatedStrokeSvg(strokeContainer, strokePaths, 140, 3.5, 5, 'modal');
}

function openModal(id) {
  const k = fullDataset.find((x) => x && x.id === id);
  if (!k) return;

  storage.incReview(id);
  currentPracticeKanji = k;
  currentPracticeIdx = fullDataset.findIndex((x) => x && x.id === id);

  const kunArr = Array.isArray(k.kunyomi) ? k.kunyomi.map(formatReadingWithRomaji) : [];
  const onArr = Array.isArray(k.onyomi) ? k.onyomi.map(formatReadingWithRomaji) : [];

  document.getElementById('modal-kanji-character').textContent = k.kanji || '';
  document.getElementById('modal-meaning').textContent = k.meaning || 'Meaning N/A';
  document.getElementById('modal-description').textContent = k.description || '';
  document.getElementById('modal-jlpt-badge').textContent = `JLPT ${k.jlpt || 'N1'}`;
  document.getElementById('modal-grade-badge').textContent = `Grade ${k.grade || 1}`;
  document.getElementById('modal-stroke-badge').textContent = `${k.strokeCount || 4} Strokes`;

  document.getElementById('modal-kunyomi').textContent = kunArr.join(', ') || 'N/A';
  document.getElementById('modal-onyomi').textContent = onArr.join(', ') || 'N/A';

  const modalAudioBtn = document.getElementById('modal-audio-btn');
  if (modalAudioBtn) {
    modalAudioBtn.onclick = () => speakJapanese(getPrimarySpokenText(k));
  }

  // Radicals / Components
  const radsContainer = document.getElementById('modal-radicals-list');
  const radicals = Array.isArray(k.radicals) && k.radicals.length > 0 ? k.radicals : [];
  if (radsContainer) {
    radsContainer.innerHTML =
      radicals.length > 0
        ? radicals
            .map(
              (r) =>
                `<span class="radical-chip"><i class="fa-solid fa-puzzle-piece"></i> ${escapeHtml(r)}</span>`
            )
            .join('')
        : '<span class="modal-empty-note">Root / Single Component Character</span>';
  }

  // Example Sentences & Compounds
  const sentenceContainer = document.getElementById('modal-vocabulary-list');
  const examples = Array.isArray(k.examples) && k.examples.length > 0 ? k.examples : [];
  if (sentenceContainer) {
    if (examples.length > 0) {
      sentenceContainer.innerHTML = examples
        .map((ex) => {
          const kana = ex.hiragana || '';
          const romaji = kanaToRomaji(kana);
          const readingDisplay = romaji ? `${kana} (${romaji})` : kana;
          const jpText = ex.japanese || k.kanji || '';
          return `
            <div class="sentence-card">
              <div class="sentence-card-body">
                <div class="sentence-jp">${escapeHtml(jpText)}</div>
                <div class="sentence-kana">${escapeHtml(readingDisplay)}</div>
                <div class="sentence-en">${escapeHtml(ex.english || k.meaning || '')}</div>
              </div>
              <button class="audio-btn" data-speak="${escapeHtml(jpText)}" title="Listen Sentence">
                <i class="fa-solid fa-volume-high"></i>
              </button>
            </div>
          `;
        })
        .join('');
    } else {
      sentenceContainer.innerHTML =
        '<div class="modal-vocab-empty">No example sentences recorded for this kanji.</div>';
    }
  }

  // Stroke Order Animation (unhide modal first so SVG getBBox measures accurately)
  document.getElementById('kanji-detail-modal').classList.remove('hidden');

  const strokePaths = k.strokePaths || [];
  animateModalStrokes(strokePaths);

  const replayBtn = document.getElementById('modal-play-stroke-btn');
  if (replayBtn) {
    replayBtn.onclick = (e) => {
      e.stopPropagation();
      animateModalStrokes(strokePaths);
    };
  }

  document.getElementById('modal-practice-direct-btn').onclick = () => {
    closeModal();
    updatePracticeKanji(k);
    switchTab('tab-practice');
  };
}

function closeModal() {
  cancelStrokeAnimation('modal');
  const modal = document.getElementById('kanji-detail-modal');
  if (modal) modal.classList.add('hidden');
}

// ==========================================================================
// 3D SPACED REPETITION (SRS) FLASHCARD ENGINE
// ==========================================================================

let srsDeck = [];
let srsCurrentIdx = 0;
let srsIsFlipped = false;
let srsSessionCount = 0;

function initSRSFlashcards() {
  const flipper = document.getElementById('flashcard-flipper');
  const flipBtn = document.getElementById('srs-flip-btn');
  const jlptSelect = document.getElementById('flashcard-jlpt-filter');
  const restartBtn = document.getElementById('srs-restart-session-btn');
  const moreBtn = document.getElementById('srs-practice-more-btn');

  if (flipper) flipper.onclick = toggleFlashcardFlip;
  if (flipBtn) flipBtn.onclick = toggleFlashcardFlip;

  if (jlptSelect) {
    jlptSelect.onchange = () => startSRSSession(jlptSelect.value);
  }
  if (restartBtn) {
    restartBtn.onclick = () => startSRSSession(jlptSelect ? jlptSelect.value : 'all');
  }
  if (moreBtn) {
    moreBtn.onclick = () => startSRSSession(jlptSelect ? jlptSelect.value : 'all', true);
  }

  ['again', 'hard', 'good', 'easy'].forEach((grade) => {
    const btn = document.getElementById(`srs-btn-${grade}`);
    if (btn) {
      btn.onclick = (e) => {
        e.stopPropagation();
        submitSRSGrade(grade);
      };
    }
  });

  startSRSSession('all');
}

function startSRSSession(level = 'all', forceAll = false) {
  srsDeck = forceAll
    ? level === 'all'
      ? [...fullDataset]
      : fullDataset.filter((k) => k && k.jlpt === level)
    : storage.getDueSRSCards(level);

  if (srsDeck.length === 0) {
    srsDeck =
      level === 'all' ? [...fullDataset] : fullDataset.filter((k) => k && k.jlpt === level);
  }

  srsDeck.sort(() => 0.5 - Math.random());
  srsCurrentIdx = 0;
  srsSessionCount = 0;
  srsIsFlipped = false;

  const flipper = document.getElementById('flashcard-flipper');
  if (flipper) flipper.classList.remove('flipped');

  document.getElementById('srs-complete-screen').classList.add('hidden');
  document.getElementById('flashcard-stage-box').classList.remove('hidden');
  document.getElementById('srs-reveal-bar').classList.remove('hidden');
  document.getElementById('srs-action-bar').classList.add('hidden');

  renderCurrentFlashcard();
}

function renderCurrentFlashcard() {
  const dueNumberEl = document.getElementById('srs-due-number');
  if (dueNumberEl) dueNumberEl.textContent = Math.max(0, srsDeck.length - srsCurrentIdx);

  if (srsCurrentIdx >= srsDeck.length) {
    finishSRSSession();
    return;
  }

  const card = srsDeck[srsCurrentIdx];
  if (!card) return;

  srsIsFlipped = false;
  const flipper = document.getElementById('flashcard-flipper');
  if (flipper) flipper.classList.remove('flipped');

  document.getElementById('srs-reveal-bar').classList.remove('hidden');
  document.getElementById('srs-action-bar').classList.add('hidden');

  // Front Face
  document.getElementById('fc-front-kanji').textContent = card.kanji || '';
  document.getElementById('fc-jlpt-badge').textContent = `JLPT ${card.jlpt || 'N1'}`;
  document.getElementById('fc-strokes-badge').textContent = `${card.strokeCount || 4} Strokes`;

  const frontAudio = document.getElementById('fc-front-audio-btn');
  if (frontAudio) {
    frontAudio.onclick = (e) => {
      e.stopPropagation();
      speakJapanese(getPrimarySpokenText(card));
    };
  }

  // Back Face
  document.getElementById('fc-back-kanji').textContent = card.kanji || '';
  document.getElementById('fc-back-meaning').textContent = card.meaning || 'Meaning N/A';

  const kun =
    card.kunyomi && card.kunyomi.length > 0 ? formatReadingWithRomaji(card.kunyomi[0]) : '-';
  const on =
    card.onyomi && card.onyomi.length > 0 ? formatReadingWithRomaji(card.onyomi[0]) : '-';
  document.getElementById('fc-back-onyomi').textContent = `On: ${on}`;
  document.getElementById('fc-back-kunyomi').textContent = `Kun: ${kun}`;

  const backAudio = document.getElementById('fc-back-audio-btn');
  if (backAudio) {
    backAudio.onclick = (e) => {
      e.stopPropagation();
      speakJapanese(getPrimarySpokenText(card));
    };
  }

  // Radicals on Back Face
  const radContainer = document.getElementById('fc-back-radicals');
  if (radContainer) {
    const rads = Array.isArray(card.radicals) ? card.radicals : [];
    radContainer.innerHTML = rads
      .map(
        (r) => `<span class="radical-chip"><i class="fa-solid fa-shapes"></i> ${escapeHtml(r)}</span>`
      )
      .join('');
  }

  // Top 2 Examples on Back Face
  const exContainer = document.getElementById('fc-back-examples');
  if (exContainer) {
    const examples = Array.isArray(card.examples) ? card.examples.slice(0, 2) : [];
    exContainer.innerHTML = examples
      .map(
        (ex) => `
      <div class="fc-example-card">
        <div>
          <span class="fc-ex-jp">${escapeHtml(ex.japanese || '')}</span>
          <span class="fc-ex-kana">${escapeHtml(ex.hiragana || '')}</span>
          <div class="fc-ex-en">${escapeHtml(ex.english || '')}</div>
        </div>
        <button class="audio-btn" data-speak="${escapeHtml(ex.japanese || '')}" title="Listen Compound">
          <i class="fa-solid fa-volume-high"></i>
        </button>
      </div>
    `
      )
      .join('');
  }
}

function toggleFlashcardFlip() {
  srsIsFlipped = !srsIsFlipped;
  const flipper = document.getElementById('flashcard-flipper');
  if (flipper) flipper.classList.toggle('flipped', srsIsFlipped);

  if (srsIsFlipped) {
    document.getElementById('srs-reveal-bar').classList.add('hidden');
    document.getElementById('srs-action-bar').classList.remove('hidden');

    const card = srsDeck[srsCurrentIdx];
    if (card) {
      speakJapanese(getPrimarySpokenText(card));
    }
  } else {
    document.getElementById('srs-reveal-bar').classList.remove('hidden');
    document.getElementById('srs-action-bar').classList.add('hidden');
  }
}

function submitSRSGrade(grade) {
  const card = srsDeck[srsCurrentIdx];
  if (!card) return;

  storage.recordSRS(card.id, grade);
  srsSessionCount++;
  srsCurrentIdx++;
  renderCurrentFlashcard();
}

function finishSRSSession() {
  document.getElementById('flashcard-stage-box').classList.add('hidden');
  document.getElementById('srs-reveal-bar').classList.add('hidden');
  document.getElementById('srs-action-bar').classList.add('hidden');
  document.getElementById('srs-complete-screen').classList.remove('hidden');

  document.getElementById('srs-session-reviewed-count').textContent = srsSessionCount;
  updateHeader();
}

// ==========================================================================
// PRACTICE CANVAS WITH SVG STROKE GUIDE & ANIMATION
// ==========================================================================

let isDrawing = false;
let canvas;
let ctx;
let currentStroke = [];
let strokesStack = [];

function initPrecisionCanvas() {
  canvas = document.getElementById('practice-canvas');
  if (!canvas) return;
  ctx = canvas.getContext('2d');

  canvas.addEventListener('pointerdown', handlePointerDown);
  canvas.addEventListener('pointermove', handlePointerMove);
  canvas.addEventListener('pointerup', handlePointerUp);
  canvas.addEventListener('pointercancel', handlePointerUp);

  const undoBtn = document.getElementById('canvas-undo-btn');
  if (undoBtn) undoBtn.onclick = undoStroke;

  const clearBtn = document.getElementById('canvas-clear-btn');
  if (clearBtn) clearBtn.onclick = clearCanvas;

  const masterBtn = document.getElementById('mark-mastered-btn');
  if (masterBtn) masterBtn.onclick = markCurrentReviewed;

  const guideBtn = document.getElementById('toggle-guide-btn');
  if (guideBtn) {
    guideBtn.onclick = () => {
      showGuide = !showGuide;
      guideBtn.classList.toggle('active', showGuide);
      guideBtn.querySelector('span').textContent = `Guide: ${showGuide ? 'ON' : 'OFF'}`;
      renderPracticeSvgGuide();
    };
  }

  const numBtn = document.getElementById('toggle-numbers-btn');
  if (numBtn) {
    numBtn.onclick = () => {
      showNumbers = !showNumbers;
      numBtn.classList.toggle('active', showNumbers);
      numBtn.querySelector('span').textContent = `Numbers: ${showNumbers ? 'ON' : 'OFF'}`;
      renderPracticeSvgGuide();
    };
  }

  const animBtn = document.getElementById('canvas-play-animation');
  if (animBtn) animBtn.onclick = playCanvasStrokeAnimation;

  const audioBtn = document.getElementById('practice-audio-btn');
  if (audioBtn) {
    audioBtn.onclick = () => {
      if (!currentPracticeKanji) return;
      speakJapanese(getPrimarySpokenText(currentPracticeKanji));
    };
  }
}

function updatePracticeKanji(k) {
  if (!k) return;
  currentPracticeKanji = k;
  const kunArr = Array.isArray(k.kunyomi) ? k.kunyomi.map(formatReadingWithRomaji) : [];
  const onArr = Array.isArray(k.onyomi) ? k.onyomi.map(formatReadingWithRomaji) : [];

  document.getElementById('practice-kanji-display').textContent = k.kanji || '';
  document.getElementById('practice-kanji-meaning').textContent = k.meaning || '';
  document.getElementById('practice-kanji-onyomi').textContent = onArr.join(', ') || 'N/A';
  document.getElementById('practice-kanji-kunyomi').textContent = kunArr.join(', ') || 'N/A';

  clearCanvas();
  renderPracticeSvgGuide();
}

function renderPracticeSvgGuide() {
  const guideLayer = document.getElementById('svg-stroke-guide');
  if (!guideLayer || !currentPracticeKanji) return;

  cancelStrokeAnimation('canvas');

  const strokePaths = currentPracticeKanji.strokePaths || [];
  if (!showGuide || strokePaths.length === 0) {
    guideLayer.style.opacity = strokePaths.length === 0 ? '0.18' : '0';
    if (strokePaths.length === 0 && showGuide) {
      guideLayer.innerHTML = `<div class="svg-fallback-kanji">${escapeHtml(currentPracticeKanji.kanji || '')}</div>`;
    } else {
      guideLayer.innerHTML = '';
    }
    return;
  }

  const isDark = document.body.classList.contains('dark-theme');
  const guideStrokeColor = isDark ? '#ddd6fe' : '#3b1d6e';
  guideLayer.style.opacity = isDark ? '0.28' : '0.24';

  const pathsHtml = strokePaths
    .map(
      (pathD) =>
        `<path d="${escapeHtml(pathD)}" vector-effect="non-scaling-stroke" stroke="${guideStrokeColor}" stroke-width="9" fill="none" />`
    )
    .join('');

  guideLayer.innerHTML = `
    <svg viewBox="0 0 520 520" style="width:100%; height:100%;">
      <g class="stroke-paths-layer" stroke-linecap="round" stroke-linejoin="round">${pathsHtml}</g>
      <g class="stroke-numbers-layer"></g>
    </svg>
  `;

  const svgEl = guideLayer.querySelector('svg');
  const pathsGroup = svgEl.querySelector('.stroke-paths-layer');
  const numbersGroup = svgEl.querySelector('.stroke-numbers-layer');
  const { tx, ty, scale } = getCenteredSvgTransform(pathsGroup, 520);

  pathsGroup.setAttribute('transform', `translate(${tx.toFixed(2)}, ${ty.toFixed(2)}) scale(${scale.toFixed(4)})`);

  if (showNumbers && numbersGroup) {
    const pathEls = Array.from(pathsGroup.querySelectorAll('path'));
    renderStrokeNumberBadges(numbersGroup, pathEls, tx, ty, scale, 520, -1);
  }
}

function playCanvasStrokeAnimation() {
  if (!currentPracticeKanji) return;
  const strokePaths = currentPracticeKanji.strokePaths || [];
  if (strokePaths.length === 0) {
    showToast('No stroke order paths available for this kanji.');
    return;
  }

  clearCanvas();
  const guideLayer = document.getElementById('svg-stroke-guide');
  if (!guideLayer) return;
  guideLayer.style.opacity = '1';

  renderAnimatedStrokeSvg(guideLayer, strokePaths, 520, 9, 12, 'canvas', () => {
    strokeAnimState.canvas.timerId = setTimeout(renderPracticeSvgGuide, 1000);
  });
}

function getCanvasPos(e) {
  const rect = canvas.getBoundingClientRect();
  const scaleX = canvas.width / rect.width;
  const scaleY = canvas.height / rect.height;
  const pressure = e.pressure && e.pressure > 0 ? e.pressure : 0.5;

  return {
    x: (e.clientX - rect.left) * scaleX,
    y: (e.clientY - rect.top) * scaleY,
    pressure
  };
}

function drawCanvasSegment(prev, curr) {
  const dynamicWidth = 14 * (0.4 + curr.pressure * 0.8);
  ctx.lineWidth = dynamicWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = document.body.classList.contains('dark-theme') ? '#e9d5ff' : '#09090b';

  ctx.beginPath();
  ctx.moveTo(prev.x, prev.y);
  ctx.lineTo(curr.x, curr.y);
  ctx.stroke();
}

function handlePointerDown(e) {
  e.preventDefault();
  canvas.setPointerCapture(e.pointerId);
  isDrawing = true;
  const pos = getCanvasPos(e);
  currentStroke = [pos];
  ctx.beginPath();
  ctx.moveTo(pos.x, pos.y);
}

function handlePointerMove(e) {
  if (!isDrawing) return;
  e.preventDefault();
  const pos = getCanvasPos(e);
  currentStroke.push(pos);

  const prev = currentStroke[currentStroke.length - 2];
  drawCanvasSegment(prev, pos);
}

function handlePointerUp() {
  if (!isDrawing) return;
  isDrawing = false;
  if (currentStroke.length > 0) {
    strokesStack.push([...currentStroke]);
    currentStroke = [];
  }
}

function undoStroke() {
  if (strokesStack.length > 0) {
    strokesStack.pop();
    redrawAllStrokes();
    showToast('Undo last stroke');
  }
}

function clearCanvas() {
  strokesStack = [];
  currentStroke = [];
  if (ctx && canvas) ctx.clearRect(0, 0, canvas.width, canvas.height);
}

function redrawAllStrokes() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  strokesStack.forEach((stroke) => {
    if (stroke.length < 2) return;
    for (let i = 1; i < stroke.length; i++) {
      drawCanvasSegment(stroke[i - 1], stroke[i]);
    }
  });
}

function markCurrentReviewed() {
  if (currentPracticeKanji) {
    const count = storage.incReview(currentPracticeKanji.id);
    showToast(`Marked "${currentPracticeKanji.kanji}" reviewed! Total: ${count}`);
    renderGridPage();
  }
}

// ==========================================================================
// QUIZ ENGINE WITH INFINITE TEST MODE & AUDIO
// ==========================================================================

let quizPool = [];
let quizDistractorPool = [];
let quizMode = 'meaning';
let isInfinite = false;
let quizIndex = 0;
let quizScore = 0;

function hasValidQuizMeaning(item) {
  if (!item || typeof item.meaning !== 'string') return false;
  const trimmed = item.meaning.trim();
  if (!trimmed || trimmed === 'Meaning N/A') return false;
  return !/^(Japanese|Classical)\s+Character\b/i.test(trimmed);
}

function hasValidQuizReading(item) {
  if (!item) return false;
  const hasKun = Array.isArray(item.kunyomi) && item.kunyomi.some((r) => Boolean(r && r.trim()));
  const hasOn = Array.isArray(item.onyomi) && item.onyomi.some((r) => Boolean(r && r.trim()));
  return hasKun || hasOn;
}

function isQuizEligible(item) {
  return hasValidQuizMeaning(item) && hasValidQuizReading(item);
}

function initQuizEngine() {
  setupChips('quiz-level-chips');
  setupChips('quiz-count-chips');
  setupChips('quiz-type-chips');

  document.getElementById('start-quiz-btn').onclick = startQuiz;
  document.getElementById('end-infinite-quiz-btn').onclick = finishQuizSession;

  document.getElementById('quiz-retry-btn').onclick = () => {
    document.getElementById('quiz-results-screen').classList.add('hidden');
    document.getElementById('quiz-start-screen').classList.remove('hidden');
  };

  document.getElementById('quiz-finish-btn').onclick = () => {
    document.getElementById('quiz-results-screen').classList.add('hidden');
    document.getElementById('quiz-start-screen').classList.remove('hidden');
    switchTab('tab-explorer');
  };

  document.getElementById('quiz-next-question-btn').onclick = () => {
    quizIndex++;
    if (!isInfinite && quizIndex >= quizPool.length) {
      finishQuizSession();
    } else {
      renderQuizStep();
    }
  };
}

function setupChips(containerId) {
  const container = document.getElementById(containerId);
  if (!container) return;
  container.querySelectorAll('.chip').forEach((chip) => {
    chip.onclick = () => {
      container.querySelectorAll('.chip').forEach((c) => c.classList.remove('active'));
      chip.classList.add('active');
    };
  });
}

function startQuiz() {
  if (fullDataset.length === 0) {
    showToast('Kanji dataset is not loaded yet.');
    return;
  }

  const level = document.querySelector('#quiz-level-chips .chip.active').getAttribute('data-level');
  const countVal = document.querySelector('#quiz-count-chips .chip.active').getAttribute('data-count');
  quizMode = document.querySelector('#quiz-type-chips .chip.active').getAttribute('data-type');

  isInfinite = countVal === 'infinite';
  const count = isInfinite ? 9999 : parseInt(countVal, 10);

  let pool = fullDataset.filter(isQuizEligible);
  if (level !== 'all') {
    pool = pool.filter((k) => k.jlpt === level);
  }
  if (pool.length < 4) {
    pool = fullDataset.filter(isQuizEligible);
  }

  quizDistractorPool = [...pool];
  pool.sort(() => 0.5 - Math.random());
  quizPool = isInfinite ? pool : pool.slice(0, Math.min(count, pool.length));

  quizIndex = 0;
  quizScore = 0;

  const endBtn = document.getElementById('end-infinite-quiz-btn');
  endBtn.classList.toggle('hidden', !isInfinite);

  document.getElementById('quiz-start-screen').classList.add('hidden');
  document.getElementById('quiz-results-screen').classList.add('hidden');
  document.getElementById('quiz-active-screen').classList.remove('hidden');

  renderQuizStep();
}

function renderQuizStep() {
  if (isInfinite && quizIndex >= quizPool.length) {
    quizPool.sort(() => 0.5 - Math.random());
    quizIndex = 0;
  }

  const target = quizPool[quizIndex];
  const isMeaning =
    quizMode === 'meaning' || (quizMode === 'mixed' && Math.random() < 0.5);

  const kunArr = Array.isArray(target.kunyomi) ? target.kunyomi : [];
  const onArr = Array.isArray(target.onyomi) ? target.onyomi : [];
  const rawKana = kunArr[0] || onArr[0] || 'N/A';
  const formattedKanaWithRomaji = formatReadingWithRomaji(rawKana);

  const promptLabel = isMeaning
    ? 'What is the English meaning of this Kanji?'
    : 'What is the Kana / Hiragana reading of this Kanji?';
  const correctAnswer = isMeaning ? target.meaning || 'Meaning N/A' : formattedKanaWithRomaji;
  const hint = isMeaning
    ? `Reading: ${formattedKanaWithRomaji}`
    : `Meaning: ${target.meaning || ''}`;

  const wrongSet = new Set();
  const distractorSource =
    quizDistractorPool.length >= 4 ? quizDistractorPool : fullDataset.filter(isQuizEligible);
  let attempts = 0;
  const maxAttempts = distractorSource.length * 4;

  while (wrongSet.size < 3 && distractorSource.length > 1 && attempts < maxAttempts) {
    attempts++;
    const rand = distractorSource[Math.floor(Math.random() * distractorSource.length)];
    if (rand && rand.id !== target.id && isQuizEligible(rand)) {
      const rKun = Array.isArray(rand.kunyomi) ? rand.kunyomi : [];
      const rOn = Array.isArray(rand.onyomi) ? rand.onyomi : [];
      const wrongVal = isMeaning
        ? rand.meaning.trim()
        : formatReadingWithRomaji(rKun[0] || rOn[0]);
      if (wrongVal && wrongVal !== correctAnswer) wrongSet.add(wrongVal);
    }
  }

  const options = [correctAnswer, ...Array.from(wrongSet)];
  options.sort(() => 0.5 - Math.random());

  document.getElementById('quiz-current-step').textContent = quizIndex + 1;
  document.getElementById('quiz-total-step').textContent = isInfinite ? '∞' : quizPool.length;
  document.getElementById('quiz-current-score').textContent = quizScore;

  document.getElementById('quiz-prompt-label').textContent = promptLabel;
  document.getElementById('quiz-kanji-prompt').textContent = target.kanji || '';
  document.getElementById('quiz-prompt-hint').textContent = hint;

  document.getElementById('quiz-feedback-box').classList.add('hidden');

  const container = document.getElementById('quiz-options-container');
  container.innerHTML = options
    .map((opt) => `<button class="quiz-option-card">${escapeHtml(opt)}</button>`)
    .join('');

  const buttons = container.querySelectorAll('.quiz-option-card');
  buttons.forEach((btn) => {
    btn.onclick = () => {
      buttons.forEach((b) => {
        b.style.pointerEvents = 'none';
      });
      const pick = btn.textContent;
      const isCorrect = pick === correctAnswer;
      const feedbackMsg = document.getElementById('quiz-feedback-msg');

      if (isCorrect) {
        btn.classList.add('correct');
        quizScore++;
        storage.incReview(target.id);
        feedbackMsg.textContent = '✨ Correct! Outstanding!';
        feedbackMsg.style.color = 'var(--accent-success)';
      } else {
        btn.classList.add('wrong');
        buttons.forEach((b) => {
          if (b.textContent === correctAnswer) b.classList.add('correct');
        });
        feedbackMsg.textContent = `❌ Incorrect. Correct answer: ${correctAnswer}`;
        feedbackMsg.style.color = 'var(--accent-danger)';
      }

      speakJapanese(rawKana || target.kanji);
      document.getElementById('quiz-feedback-box').classList.remove('hidden');
    };
  });
}

function finishQuizSession() {
  const totalAnswered =
    quizIndex +
    (document.getElementById('quiz-feedback-box').classList.contains('hidden') ? 0 : 1);
  const safeTotal = Math.max(1, totalAnswered);

  storage.recordQuiz(quizScore, safeTotal);

  document.getElementById('quiz-active-screen').classList.add('hidden');
  document.getElementById('quiz-results-screen').classList.remove('hidden');

  const percent = Math.round((quizScore / safeTotal) * 100);
  document.getElementById('quiz-result-title').textContent =
    percent >= 80 ? '🎉 Outstanding Performance!' : '💪 Good Practice!';
  document.getElementById('quiz-result-summary').textContent =
    `You scored ${quizScore} out of ${safeTotal} questions correctly (${percent}% accuracy).`;
}

// ==========================================================================
// DYNAMIC STATS & PROGRESS TRACKER
// ==========================================================================

function renderStatsTab() {
  const totalReviews = storage.getTotal();
  const uniqueCount = storage.getUniqueCount();
  const quizAcc =
    storage.quizStats.totalQuestions > 0
      ? Math.round((storage.quizStats.totalCorrect / storage.quizStats.totalQuestions) * 100)
      : 0;
  const srsMastered = storage.getMasteredSRSCount();

  document.getElementById('stats-total-reviews').textContent = totalReviews.toLocaleString();
  document.getElementById('stats-unique-kanji').textContent = uniqueCount.toLocaleString();
  document.getElementById('stats-quiz-accuracy').textContent = `${quizAcc}%`;
  document.getElementById('stats-srs-mastered').textContent = srsMastered.toLocaleString();

  const jlptLevels = ['N5', 'N4', 'N3', 'N2', 'N1'];
  const progressContainer = document.getElementById('jlpt-mastery-bars');
  progressContainer.innerHTML = jlptLevels
    .map((lvl) => {
      const totalInLvl = fullDataset.filter((k) => k && k.jlpt === lvl).length;
      const reviewedInLvl = fullDataset.filter(
        (k) => k && k.jlpt === lvl && storage.getReview(k.id) > 0
      ).length;
      const pct = totalInLvl > 0 ? Math.round((reviewedInLvl / totalInLvl) * 100) : 0;
      return `
        <div class="jlpt-progress-row">
          <div class="jlpt-progress-header">
            <span>JLPT ${lvl} Mastery</span>
            <span>${reviewedInLvl} / ${totalInLvl} Kanji Learned (${pct}%)</span>
          </div>
          <div class="jlpt-progress-track">
            <div class="jlpt-progress-fill" style="width:${pct}%;"></div>
          </div>
        </div>
      `;
    })
    .join('');

  const tableBody = document.getElementById('stats-table-body');
  const reviewedIds = Object.keys(storage.reviews);

  if (reviewedIds.length === 0) {
    tableBody.innerHTML =
      '<tr><td colspan="5" class="table-empty-cell">No Kanji reviewed yet. Explore the library or practice writing to track progress!</td></tr>';
    return;
  }

  const reviewedKanji = reviewedIds
    .map((id) => fullDataset.find((k) => k && k.id === id))
    .filter(Boolean);
  reviewedKanji.sort((a, b) => storage.getReview(b.id) - storage.getReview(a.id));

  tableBody.innerHTML = reviewedKanji
    .slice(0, 100)
    .map((k) => {
      const kun =
        Array.isArray(k.kunyomi) && k.kunyomi.length > 0
          ? formatReadingWithRomaji(k.kunyomi[0])
          : '-';
      const on =
        Array.isArray(k.onyomi) && k.onyomi.length > 0
          ? formatReadingWithRomaji(k.onyomi[0])
          : '-';
      return `
        <tr>
          <td class="table-kanji-cell">${escapeHtml(k.kanji || '')}</td>
          <td class="table-meaning-cell">${escapeHtml(k.meaning || '')}</td>
          <td><span class="text-kunyomi">${escapeHtml(kun)}</span> / <span class="text-onyomi">${escapeHtml(on)}</span></td>
          <td><span class="badge badge-jlpt">${escapeHtml(k.jlpt || 'N1')}</span></td>
          <td><strong class="text-gold"><i class="fa-solid fa-eye"></i> ${storage.getReview(k.id)}</strong></td>
        </tr>
      `;
    })
    .join('');
}

// ==========================================================================
// NAVIGATION & GLOBAL EVENT BINDINGS
// ==========================================================================

const TAB_METADATA = {
  'tab-quiz': {
    title: 'Interactive Quiz',
    subtitle: 'Test your knowledge of Kanji meanings, readings, and JLPT levels'
  },
  'tab-explorer': {
    title: 'Kanji Library',
    subtitle: 'Master Japanese Kanji with stroke order, audio readings, and personalized vocabulary'
  },
  'tab-practice': {
    title: 'Stroke Practice',
    subtitle: 'Practice writing with Apple Pencil, stroke guides, and animated stroke order'
  },
  'tab-flashcards': {
    title: 'SRS Flashcards',
    subtitle: 'Retain Kanji efficiently with spaced repetition review sessions'
  },
  'tab-stats': {
    title: 'Stats & Progress',
    subtitle: 'Track your JLPT mastery, review history, and quiz accuracy'
  }
};

function switchTab(tabId) {
  cancelStrokeAnimation('modal');
  cancelStrokeAnimation('canvas');
  document.querySelectorAll('.nav-btn').forEach((b) => b.classList.remove('active'));
  document.querySelectorAll('.tab-page').forEach((p) => p.classList.remove('active'));

  const activeNav = document.querySelector(`[data-tab="${tabId}"]`);
  if (activeNav) activeNav.classList.add('active');
  const activePage = document.getElementById(tabId);
  if (activePage) activePage.classList.add('active');

  const meta = TAB_METADATA[tabId];
  if (meta) {
    const titleEl = document.getElementById('page-title');
    const subEl = document.getElementById('page-subtitle');
    if (titleEl) titleEl.textContent = meta.title;
    if (subEl) subEl.textContent = meta.subtitle;
  }

  if (tabId === 'tab-stats') {
    renderStatsTab();
  } else if (tabId === 'tab-flashcards') {
    renderCurrentFlashcard();
  } else if (tabId === 'tab-practice') {
    renderPracticeSvgGuide();
  }
}

function setSidebarCollapsed(collapsed) {
  const appEl = document.getElementById('app');
  const toggleBtn = document.getElementById('sidebar-toggle-btn');
  if (!appEl) return;

  appEl.classList.toggle('sidebar-hidden', collapsed);
  localStorage.setItem('lkj_sidebar_hidden', collapsed ? '1' : '0');

  if (toggleBtn) {
    toggleBtn.setAttribute('aria-expanded', String(!collapsed));
    toggleBtn.title = collapsed ? 'Show Sidebar' : 'Hide Sidebar';
    toggleBtn.innerHTML = `<i class="fa-solid fa-${collapsed ? 'bars' : 'angles-left'}"></i>`;
  }
}

function bindStaticEvents() {
  // Delegated card click in Kanji grid
  const grid = document.getElementById('kanji-grid');
  if (grid) {
    grid.addEventListener('click', (e) => {
      const card = e.target.closest('.kanji-card');
      if (card && card.dataset.kanjiId) {
        openModal(card.dataset.kanjiId);
      }
    });
  }

  // Delegated audio clicks inside Modal and Flashcard examples
  const vocabList = document.getElementById('modal-vocabulary-list');
  if (vocabList) {
    vocabList.addEventListener('click', (e) => {
      const btn = e.target.closest('.audio-btn[data-speak]');
      if (btn) speakJapanese(btn.dataset.speak);
    });
  }

  const fcExamples = document.getElementById('fc-back-examples');
  if (fcExamples) {
    fcExamples.addEventListener('click', (e) => {
      const btn = e.target.closest('.audio-btn[data-speak]');
      if (btn) {
        e.stopPropagation();
        speakJapanese(btn.dataset.speak);
      }
    });
  }

  // Practice Nav Controls
  const prevPractice = document.getElementById('practice-prev-btn');
  if (prevPractice) {
    prevPractice.onclick = () => {
      if (fullDataset.length === 0) return;
      currentPracticeIdx = (currentPracticeIdx - 1 + fullDataset.length) % fullDataset.length;
      updatePracticeKanji(fullDataset[currentPracticeIdx]);
    };
  }

  const nextPractice = document.getElementById('practice-next-btn');
  if (nextPractice) {
    nextPractice.onclick = () => {
      if (fullDataset.length === 0) return;
      currentPracticeIdx = (currentPracticeIdx + 1) % fullDataset.length;
      updatePracticeKanji(fullDataset[currentPracticeIdx]);
    };
  }

  // Search, Filter & Pagination
  const searchInput = document.getElementById('kanji-search-input');
  if (searchInput) searchInput.oninput = applyFilters;

  const jlptFilter = document.getElementById('jlpt-filter');
  if (jlptFilter) jlptFilter.onchange = applyFilters;

  const prevPageBtn = document.getElementById('prev-page-btn');
  if (prevPageBtn) {
    prevPageBtn.onclick = () => {
      if (currentPage > 1) {
        currentPage--;
        renderGridPage();
      }
    };
  }

  const nextPageBtn = document.getElementById('next-page-btn');
  if (nextPageBtn) {
    nextPageBtn.onclick = () => {
      if (currentPage < Math.ceil(filteredItems.length / PAGE_SIZE)) {
        currentPage++;
        renderGridPage();
      }
    };
  }

  // Modal Close
  const modalCloseBtn = document.getElementById('modal-close-btn');
  if (modalCloseBtn) modalCloseBtn.onclick = closeModal;

  const modalBackdrop = document.getElementById('kanji-detail-modal');
  if (modalBackdrop) {
    modalBackdrop.addEventListener('click', (e) => {
      if (e.target === modalBackdrop) closeModal();
    });
  }

  // Navigation Tabs
  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.onclick = () => switchTab(btn.getAttribute('data-tab'));
  });

  // Sidebar Toggle
  const sidebarToggleBtn = document.getElementById('sidebar-toggle-btn');
  if (sidebarToggleBtn) {
    const savedCollapsed = localStorage.getItem('lkj_sidebar_hidden') === '1';
    setSidebarCollapsed(savedCollapsed);
    sidebarToggleBtn.onclick = () => {
      const appEl = document.getElementById('app');
      const isHidden = appEl && appEl.classList.contains('sidebar-hidden');
      setSidebarCollapsed(!isHidden);
    };
  }

  // Theme Toggle
  const themeToggle = document.getElementById('theme-toggle');
  if (themeToggle) {
    themeToggle.onclick = () => {
      document.body.classList.toggle('light-theme');
      document.body.classList.toggle('dark-theme');
      const isDark = document.body.classList.contains('dark-theme');
      themeToggle.innerHTML = `<i class="fa-solid fa-${isDark ? 'sun' : 'moon'}"></i>`;
      const metaTheme = document.querySelector('meta[name="theme-color"]');
      if (metaTheme) metaTheme.setAttribute('content', isDark ? '#09090b' : '#ffffff');
      redrawAllStrokes();
      renderPracticeSvgGuide();
    };
  }
}

document.addEventListener('DOMContentLoaded', initApp);
