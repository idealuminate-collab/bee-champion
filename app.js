import { BUILTIN_WORDS, TIER_META } from './data/words.js';

const STORAGE_KEY = 'beechamp_2027_state_v1';

const BADGES = [
  { id: 'first-flight', icon: '🐣', name: 'First Flight', desc: 'Complete your first spelling round' },
  { id: 'streak-5', icon: '🔥', name: '5-in-a-Row', desc: 'Get a streak of 5 correct words' },
  { id: 'streak-10', icon: '⚡', name: 'Hot Streak 10', desc: 'Get a streak of 10 correct words' },
  { id: 'etymologist', icon: '🌍', name: 'Word Detective', desc: 'Check origins 5 times while learning' },
  { id: 'perfect-round', icon: '💯', name: 'Perfect Stage', desc: 'Score 100% in a round of 10+ words' },
  { id: 'three-bee', icon: '🐝', name: 'Three Bee Ace', desc: 'Spell 10 Three Bee words correctly' },
  { id: 'champion-ace', icon: '🏆', name: 'Vault Challenger', desc: 'Spell 5 Championship words correctly' },
  { id: 'century', icon: '👑', name: 'Century Speller', desc: 'Spell 100 words correctly overall' }
];

const RANKS = [
  { minXp: 0, title: 'Seedling Speller' },
  { minXp: 100, title: 'Honey Harvester' },
  { minXp: 300, title: 'Hive Captain' },
  { minXp: 650, title: 'School Finalist' },
  { minXp: 1200, title: 'Regional Star' },
  { minXp: 2000, title: '2027 Bee Champion' }
];

const defaultProgress = () => ({
  xp: 0,
  bestStreak: 0,
  totalCorrect: 0,
  threeBeeCorrect: 0,
  champCorrect: 0,
  originChecks: 0,
  roundsCompleted: 0,
  sfxEnabled: true,
  unlockedBadges: [],
  trickyWords: [],
  masteredWords: [],
  customWords: []
});

function loadProgress() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultProgress();
    return { ...defaultProgress(), ...JSON.parse(raw) };
  } catch {
    return defaultProgress();
  }
}

let progress = loadProgress();

function saveProgress() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // Ignore storage quota issues gracefully
  }
}

// ---------- State ----------
const state = {
  selectedMode: 'classic',
  selectedTier: 'all',
  roundWords: [],
  currentIndex: 0,
  results: [],
  roundStreak: 0,
  roundBestStreak: 0,
  roundXp: 0,
  answeredCurrent: false,
  cluesUsedThisWord: new Set(),
  lightningTimerId: null,
  lightningSecondsLeft: 60,
  voices: [],
  selectedVoiceUri: ''
};

// ---------- Audio & Speech ----------
let audioCtx = null;

function playSfx(type) {
  if (!progress.sfxEnabled) return;
  try {
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      audioCtx = new Ctx();
    }
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const now = audioCtx.currentTime;

    const playTone = (freq, start, dur, wave = 'sine', gainVal = 0.14) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = wave;
      osc.frequency.setValueAtTime(freq, now + start);
      gain.gain.setValueAtTime(gainVal, now + start);
      gain.gain.exponentialRampToValueAtTime(0.001, now + start + dur);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now + start);
      osc.stop(now + start + dur);
    };

    if (type === 'correct') {
      playTone(523.25, 0, 0.14, 'triangle', 0.16);
      playTone(659.25, 0.08, 0.16, 'triangle', 0.16);
      playTone(783.99, 0.16, 0.24, 'triangle', 0.18);
    } else if (type === 'miss') {
      playTone(310, 0, 0.16, 'sine', 0.12);
      playTone(235, 0.12, 0.22, 'sine', 0.12);
    } else if (type === 'finish') {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
        playTone(f, idx * 0.09, 0.26, 'triangle', 0.15);
      });
    }
  } catch {
    // Web Audio not available
  }
}

function initVoices() {
  const voiceSelect = document.getElementById('voice-select');
  const fallbackNote = document.getElementById('speech-fallback-note');

  if (!('speechSynthesis' in window)) {
    voiceSelect.innerHTML = '<option value="">Browser speech unavailable</option>';
    fallbackNote.classList.remove('hidden');
    return;
  }

  const populate = () => {
    const allVoices = window.speechSynthesis.getVoices() || [];
    const english = allVoices.filter(v => v.lang && v.lang.toLowerCase().startsWith('en'));
    state.voices = english.length ? english : allVoices;

    if (!state.voices.length) {
      voiceSelect.innerHTML = '<option value="">Default System Voice</option>';
      return;
    }

    voiceSelect.innerHTML = '';
    state.voices.forEach((v, idx) => {
      const opt = document.createElement('option');
      opt.value = v.voiceURI;
      opt.textContent = `${v.name} (${v.lang})`;
      if (!state.selectedVoiceUri && (v.default || idx === 0 || /en-US/i.test(v.lang))) {
        if (/en-US/i.test(v.lang) && !state.selectedVoiceUri) {
          state.selectedVoiceUri = v.voiceURI;
        }
      }
      voiceSelect.appendChild(opt);
    });
    if (state.selectedVoiceUri) {
      voiceSelect.value = state.selectedVoiceUri;
    }
  };

  populate();
  window.speechSynthesis.onvoiceschanged = populate;
}

function speakText(text, rateOverride = null) {
  const avatar = document.getElementById('bee-speaker-avatar');
  const waves = document.getElementById('sound-waves');
  const fallbackNote = document.getElementById('speech-fallback-note');

  if (!('speechSynthesis' in window)) {
    fallbackNote.classList.remove('hidden');
    return;
  }

  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    const rateInput = document.getElementById('speech-rate');
    utter.rate = rateOverride ?? parseFloat(rateInput?.value || '0.92');
    utter.pitch = 1.0;

    const voice = state.voices.find(v => v.voiceURI === state.selectedVoiceUri);
    if (voice) utter.voice = voice;

    utter.onstart = () => {
      avatar?.classList.add('speaking');
      waves?.classList.add('speaking');
    };
    utter.onend = () => {
      avatar?.classList.remove('speaking');
      waves?.classList.remove('speaking');
    };
    utter.onerror = () => {
      avatar?.classList.remove('speaking');
      waves?.classList.remove('speaking');
    };

    window.speechSynthesis.speak(utter);
  } catch {
    fallbackNote.classList.remove('hidden');
  }
}

// ---------- Pool Helpers ----------
function getAllWords() {
  return [...BUILTIN_WORDS, ...progress.customWords];
}

function getPoolWords(tierKey) {
  const all = getAllWords();
  if (tierKey === 'all') return all;
  if (tierKey === 'custom') return progress.customWords;
  if (tierKey === 'new-2027') return all.filter(w => w.new2027);
  return all.filter(w => w.tier === tierKey);
}

function shuffleArray(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function maskWordInSentence(sentence, word) {
  if (!sentence) return 'No example sentence provided for this word.';
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`\\b${escaped}\\b`, 'gi');
  return sentence.replace(regex, '_____');
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ---------- HUD & Setup Rendering ----------
function getRankForXp(xp) {
  let current = RANKS[0].title;
  for (const r of RANKS) {
    if (xp >= r.minXp) current = r.title;
  }
  return current;
}

function renderHud() {
  document.getElementById('hud-rank').textContent = getRankForXp(progress.xp);
  document.getElementById('hud-xp').textContent = `${progress.xp} XP`;
  document.getElementById('hud-streak').textContent = `${progress.bestStreak} Best`;
  document.getElementById('tricky-count-label').textContent = progress.trickyWords.length;

  const sfxBtn = document.getElementById('sfx-toggle');
  sfxBtn.textContent = progress.sfxEnabled ? '🔊 SFX On' : '🔇 SFX Off';

  const customBadge = document.getElementById('nav-custom-count');
  if (progress.customWords.length > 0) {
    customBadge.textContent = progress.customWords.length;
    customBadge.classList.remove('hidden');
  } else {
    customBadge.classList.add('hidden');
  }
}

function renderTierGrid() {
  const grid = document.getElementById('tier-grid');
  const allWords = getAllWords();

  const cards = [
    {
      id: 'all',
      emoji: '🌟',
      title: 'All 2027 Levels',
      desc: 'Mixed practice across every difficulty tier.',
      count: allWords.length
    },
    ...Object.values(TIER_META).map(t => ({
      id: t.id,
      emoji: t.badge,
      title: t.label,
      desc: t.subtitle,
      count: getPoolWords(t.id).length
    })),
    {
      id: 'new-2027',
      emoji: '✨',
      title: 'New for 2027',
      desc: 'Brand-new additions in 2027 Words of the Champions.',
      count: getPoolWords('new-2027').length
    }
  ];

  if (progress.customWords.length > 0) {
    cards.push({
      id: 'custom',
      emoji: '📥',
      title: 'My Imported 2027 List',
      desc: 'Words added from your school list.',
      count: progress.customWords.length
    });
  } else if (state.selectedTier === 'custom') {
    state.selectedTier = 'all';
  }

  grid.innerHTML = '';
  cards.forEach(c => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `choice-card${state.selectedTier === c.id ? ' selected' : ''}`;
    btn.dataset.tier = c.id;
    btn.innerHTML = `
      <span class="choice-emoji">${c.emoji}</span>
      <span class="choice-title">${escapeHtml(c.title)}</span>
      <span class="choice-desc">${escapeHtml(c.desc)}</span>
      <span class="tier-count">${c.count} words</span>
    `;
    btn.addEventListener('click', () => {
      state.selectedTier = c.id;
      renderTierGrid();
    });
    grid.appendChild(btn);
  });
}

function renderBadges() {
  const grid = document.getElementById('badges-grid');
  grid.innerHTML = '';
  BADGES.forEach(b => {
    const unlocked = progress.unlockedBadges.includes(b.id);
    const el = document.createElement('div');
    el.className = `badge-item${unlocked ? ' unlocked' : ''}`;
    el.innerHTML = `
      <span class="badge-icon">${b.icon}</span>
      <div>
        <div class="badge-name">${escapeHtml(b.name)}</div>
        <div class="badge-desc">${escapeHtml(b.desc)}</div>
      </div>
    `;
    grid.appendChild(el);
  });
}

// ---------- Quiz Engine ----------
function showQuizPanel(panelId) {
  ['quiz-setup', 'quiz-active', 'quiz-summary'].forEach(id => {
    document.getElementById(id).classList.toggle('hidden', id !== panelId);
  });
}

function startQuiz(overrideTier = null, overrideMode = null) {
  if (overrideTier) state.selectedTier = overrideTier;
  if (overrideMode) state.selectedMode = overrideMode;

  let pool = [];
  if (state.selectedMode === 'tricky') {
    const trickySet = new Set(progress.trickyWords.map(w => w.toLowerCase()));
    pool = getAllWords().filter(w => trickySet.has(w.word.toLowerCase()));
    if (!pool.length) {
      alert('Your Tricky Words Jar is empty right now! Miss or practice words in Bee Stage to build it.');
      return;
    }
  } else {
    pool = getPoolWords(state.selectedTier);
  }

  if (!pool.length) {
    alert('No words found in this pool yet. Choose another tier or import words first!');
    return;
  }

  const lengthVal = document.getElementById('round-length').value;
  let shuffled = shuffleArray(pool);
  if (state.selectedMode !== 'lightning' && lengthVal !== 'all') {
    const limit = parseInt(lengthVal, 10) || 10;
    shuffled = shuffled.slice(0, Math.min(limit, shuffled.length));
  }

  state.roundWords = shuffled;
  state.currentIndex = 0;
  state.results = [];
  state.roundStreak = 0;
  state.roundBestStreak = 0;
  state.roundXp = 0;
  state.answeredCurrent = false;

  stopLightningTimer();
  const timerEl = document.getElementById('stage-timer');
  if (state.selectedMode === 'lightning') {
    state.lightningSecondsLeft = 60;
    timerEl.classList.remove('hidden', 'urgent');
    timerEl.textContent = `⏱️ 60s`;
    state.lightningTimerId = setInterval(() => {
      state.lightningSecondsLeft -= 1;
      timerEl.textContent = `⏱️ ${state.lightningSecondsLeft}s`;
      if (state.lightningSecondsLeft <= 10) timerEl.classList.add('urgent');
      if (state.lightningSecondsLeft <= 0) {
        stopLightningTimer();
        finishQuiz();
      }
    }, 1000);
  } else {
    timerEl.classList.add('hidden');
  }

  showQuizPanel('quiz-active');
  loadCurrentWord();
}

function stopLightningTimer() {
  if (state.lightningTimerId) {
    clearInterval(state.lightningTimerId);
    state.lightningTimerId = null;
  }
}

function loadCurrentWord() {
  if (state.currentIndex >= state.roundWords.length) {
    finishQuiz();
    return;
  }

  const item = state.roundWords[state.currentIndex];
  state.answeredCurrent = false;
  state.cluesUsedThisWord = new Set();

  const tierInfo = TIER_META[item.tier] || TIER_META['two-bee'];
  document.getElementById('stage-tier-badge').textContent = `${tierInfo.badge} ${tierInfo.label}`;

  const srcBadge = document.getElementById('stage-source-badge');
  if (item.new2027) {
    srcBadge.textContent = '✨ New for 2027';
    srcBadge.classList.remove('hidden');
  } else if (item.sourceTag === 'wotc-2027') {
    srcBadge.textContent = '2027 Words of the Champions';
    srcBadge.classList.remove('hidden');
  } else if (item.sourceTag === '2027-sample') {
    srcBadge.textContent = '2027 Official Sample';
    srcBadge.classList.remove('hidden');
  } else if (item.sourceTag === 'custom') {
    srcBadge.textContent = 'My 2027 List';
    srcBadge.classList.remove('hidden');
  } else {
    srcBadge.classList.add('hidden');
  }

  const total = state.roundWords.length;
  const num = state.currentIndex + 1;
  document.getElementById('stage-progress-text').textContent =
    state.selectedMode === 'lightning' ? `Word #${num}` : `Word ${num} of ${total}`;
  document.getElementById('stage-progress-bar').style.width =
    state.selectedMode === 'lightning'
      ? `${Math.round(((60 - state.lightningSecondsLeft) / 60) * 100)}%`
      : `${Math.round((num / total) * 100)}%`;

  document.getElementById('stage-streak').textContent = `🔥 ${state.roundStreak}`;

  // Reset UI elements
  document.getElementById('clue-drawer').classList.add('hidden');
  document.getElementById('clue-drawer').innerHTML = '';
  document.querySelectorAll('.btn-clue').forEach(b => b.classList.remove('used'));

  const fb = document.getElementById('feedback-box');
  fb.classList.add('hidden');
  fb.classList.remove('correct', 'incorrect');

  const input = document.getElementById('spell-input');
  input.value = '';
  input.disabled = false;
  document.getElementById('submit-spell-btn').disabled = false;

  renderLetterTiles('');
  renderKeyboardToggle();

  if (document.getElementById('opt-autospeak').checked) {
    setTimeout(() => speakText(item.word), 160);
  }
  input.focus();
}

function renderLetterTiles(typed) {
  const box = document.getElementById('letter-tiles-preview');
  const enabled = document.getElementById('opt-letterboxes').checked;
  if (!enabled || state.currentIndex >= state.roundWords.length) {
    box.classList.add('hidden');
    return;
  }
  box.classList.remove('hidden');
  const targetLen = state.roundWords[state.currentIndex].word.length;
  const clean = typed.trim();
  const slotCount = Math.max(targetLen, clean.length);

  box.innerHTML = '';
  for (let i = 0; i < slotCount; i++) {
    const slot = document.createElement('span');
    const ch = clean[i] || '';
    const isOverflow = i >= targetLen;
    slot.className = `tile-slot${ch ? ' filled' : ''}${isOverflow ? ' overflow' : ''}`;
    slot.textContent = ch;
    box.appendChild(slot);
  }
}

function renderKeyboardToggle() {
  const kb = document.getElementById('onscreen-keyboard');
  const enabled = document.getElementById('opt-keyboard').checked;
  kb.classList.toggle('hidden', !enabled);
}

function buildOnScreenKeyboard() {
  const kb = document.getElementById('onscreen-keyboard');
  const rows = [
    ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
    ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l'],
    ['z', 'x', 'c', 'v', 'b', 'n', 'm', '-', '⌫', 'Clear']
  ];
  kb.innerHTML = '';
  rows.forEach(r => {
    const rowEl = document.createElement('div');
    rowEl.className = 'kb-row';
    r.forEach(key => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `kb-key${key.length > 1 ? ' wide' : ''}`;
      btn.textContent = key;
      btn.addEventListener('click', () => {
        const input = document.getElementById('spell-input');
        if (input.disabled) return;
        if (key === '⌫') {
          input.value = input.value.slice(0, -1);
        } else if (key === 'Clear') {
          input.value = '';
        } else {
          input.value += key;
        }
        renderLetterTiles(input.value);
        input.focus();
      });
      rowEl.appendChild(btn);
    });
    kb.appendChild(rowEl);
  });
}

const dictCache = new Map();

async function fetchDictionaryEntry(word) {
  const key = word.toLowerCase();
  if (dictCache.has(key)) return dictCache.get(key);
  try {
    const res = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`);
    if (!res.ok) {
      dictCache.set(key, null);
      return null;
    }
    const data = await res.json();
    const first = Array.isArray(data) ? data[0] : null;
    const meaning = first?.meanings?.[0];
    const defObj = meaning?.definitions?.[0];
    const info = first
      ? {
          pos: meaning?.partOfSpeech || 'word',
          definition: defObj?.definition || '',
          sentence: defObj?.example || ''
        }
      : null;
    dictCache.set(key, info);
    return info;
  } catch {
    dictCache.set(key, null);
    return null;
  }
}

async function showClue(kind) {
  const item = state.roundWords[state.currentIndex];
  if (!item) return;

  const drawer = document.getElementById('clue-drawer');
  drawer.classList.remove('hidden');
  state.cluesUsedThisWord.add(kind);

  document.querySelectorAll('.btn-clue').forEach(btn => {
    if (btn.dataset.clue === kind) btn.classList.add('used');
  });

  if (kind === 'definition') {
    if (item.definition) {
      drawer.innerHTML = `<strong>📖 Definition:</strong> ${escapeHtml(item.definition)}`;
      speakText(item.definition);
    } else {
      drawer.innerHTML = `<strong>📖 Definition:</strong> Looking up dictionary entry for this 2027 word...`;
      const fetched = await fetchDictionaryEntry(item.word);
      if (state.roundWords[state.currentIndex]?.word !== item.word) return;
      if (fetched?.definition) {
        item.definition = fetched.definition;
        if (!item.pos && fetched.pos) item.pos = fetched.pos;
        if (!item.sentence && fetched.sentence) item.sentence = fetched.sentence;
        drawer.innerHTML = `<strong>📖 Definition:</strong> ${escapeHtml(fetched.definition)}`;
        speakText(fetched.definition);
      } else {
        drawer.innerHTML = `<strong>📖 Definition:</strong> Not printed in the booklet for this word (${item.word.length} letters${item.variants?.length ? `; also accepted: ${escapeHtml(item.variants.join(', '))}` : ''}).`;
      }
    }
  } else if (kind === 'sentence') {
    if (item.sentence) {
      const masked = maskWordInSentence(item.sentence, item.word);
      drawer.innerHTML = `<strong>💬 Example Sentence:</strong> "${escapeHtml(masked)}"`;
      speakText(item.sentence);
    } else {
      drawer.innerHTML = `<strong>💬 Example Sentence:</strong> Checking dictionary for an example sentence...`;
      const fetched = await fetchDictionaryEntry(item.word);
      if (state.roundWords[state.currentIndex]?.word !== item.word) return;
      if (fetched?.sentence) {
        item.sentence = fetched.sentence;
        const masked = maskWordInSentence(fetched.sentence, item.word);
        drawer.innerHTML = `<strong>💬 Example Sentence:</strong> "${escapeHtml(masked)}"`;
        speakText(fetched.sentence);
      } else {
        const fallback = `Please spell the word ${item.word}.`;
        drawer.innerHTML = `<strong>💬 Pronouncer Prompt:</strong> "Please spell the word _____." (${item.word.length} letters)`;
        speakText(fallback);
      }
    }
  } else if (kind === 'origin') {
    if (!item.pos && !item.origin) {
      const fetched = await fetchDictionaryEntry(item.word);
      if (fetched?.pos) item.pos = fetched.pos;
    }
    if (state.roundWords[state.currentIndex]?.word !== item.word) return;
    drawer.innerHTML = `<strong>🌍 Origin &amp; Part of Speech:</strong> <em>${escapeHtml(item.pos || 'word')}</em> · Origin: <strong>${escapeHtml(item.origin || '2027 Words of the Champions')}</strong>`;
    if (!state.cluesUsedThisWord.has('origin-counted')) {
      state.cluesUsedThisWord.add('origin-counted');
      progress.originChecks += 1;
      saveProgress();
    }
  } else if (kind === 'tip') {
    const varHint = item.variants?.length ? ` Alternate spelling also accepted: ${item.variants.join(', ')}.` : '';
    drawer.innerHTML = `<strong>💡 Spelling Tip:</strong> ${escapeHtml(item.tip || `Listen closely to each syllable (${item.word.length} letters).${varHint}`)}`;
  }
}

function buildLetterDiff(attempt, correct) {
  const maxLen = Math.max(attempt.length, correct.length);
  const typedHtml = [];
  const rightHtml = [];

  for (let i = 0; i < maxLen; i++) {
    const a = attempt[i] || '';
    const c = correct[i] || '';
    if (a && a.toLowerCase() === c.toLowerCase()) {
      typedHtml.push(`<span class="diff-char ok">${escapeHtml(a)}</span>`);
    } else if (a) {
      typedHtml.push(`<span class="diff-char bad">${escapeHtml(a)}</span>`);
    } else {
      typedHtml.push(`<span class="diff-char bad">·</span>`);
    }

    if (c) {
      const highlight = a.toLowerCase() !== c.toLowerCase() ? 'target' : 'ok';
      rightHtml.push(`<span class="diff-char ${highlight}">${escapeHtml(c)}</span>`);
    }
  }

  return `
    <div class="diff-row">
      <span class="diff-label">You typed:</span>
      <div>${typedHtml.join('')}</div>
    </div>
    <div class="diff-row">
      <span class="diff-label">Correct:</span>
      <div>${rightHtml.join('')}</div>
    </div>
  `;
}

function handleSpellSubmit(e) {
  e.preventDefault();
  if (state.answeredCurrent) {
    nextWord();
    return;
  }

  const input = document.getElementById('spell-input');
  const attempt = input.value.trim();
  if (!attempt) {
    input.focus();
    return;
  }

  const item = state.roundWords[state.currentIndex];
  const acceptedVariants = (item.variants || []).map(v => v.toLowerCase());
  const usedVariant = acceptedVariants.includes(attempt.toLowerCase());
  const isCorrect = attempt.toLowerCase() === item.word.toLowerCase() || usedVariant;

  state.answeredCurrent = true;
  input.disabled = true;
  document.getElementById('submit-spell-btn').disabled = true;

  const fb = document.getElementById('feedback-box');
  const iconEl = document.getElementById('feedback-icon');
  const titleEl = document.getElementById('feedback-title');
  const subEl = document.getElementById('feedback-subtitle');
  const diffEl = document.getElementById('letter-diff');
  const extraEl = document.getElementById('feedback-extra');

  fb.classList.remove('hidden', 'correct', 'incorrect');

  let xpGained = 0;
  if (isCorrect) {
    playSfx('correct');
    state.roundStreak += 1;
    state.roundBestStreak = Math.max(state.roundBestStreak, state.roundStreak);
    const tierBonus = item.tier === 'championship' ? 25 : item.tier === 'three-bee' ? 18 : item.tier === 'two-bee' ? 14 : 10;
    xpGained = tierBonus + Math.min(state.roundStreak * 2, 16);
    state.roundXp += xpGained;

    progress.xp += xpGained;
    progress.totalCorrect += 1;
    progress.bestStreak = Math.max(progress.bestStreak, state.roundStreak);
    if (item.tier === 'three-bee') progress.threeBeeCorrect += 1;
    if (item.tier === 'championship') progress.champCorrect += 1;

    // Remove from trickyWords if spelled cleanly in Tricky mode or without tips
    progress.trickyWords = progress.trickyWords.filter(w => w.toLowerCase() !== item.word.toLowerCase());

    fb.classList.add('correct');
    iconEl.textContent = state.roundStreak >= 3 ? '🌟' : '🎉';
    titleEl.textContent = state.roundStreak >= 3 ? `Awesome ${state.roundStreak}-word streak!` : 'Spot on!';
    subEl.textContent = usedVariant
      ? `"${attempt}" is an accepted alternate spelling of "${item.word}"! (+${xpGained} XP)`
      : `"${item.word}" is spelled right! (+${xpGained} XP)`;
    diffEl.classList.add('hidden');
  } else {
    playSfx('miss');
    state.roundStreak = 0;

    if (!progress.trickyWords.some(w => w.toLowerCase() === item.word.toLowerCase())) {
      progress.trickyWords.push(item.word);
    }

    fb.classList.add('incorrect');
    iconEl.textContent = '🐝';
    titleEl.textContent = `Almost! The correct spelling is "${item.word}"`;
    subEl.textContent = 'Added to your Tricky Words Jar so you can nail it next time.';
    diffEl.innerHTML = buildLetterDiff(attempt, item.word);
    diffEl.classList.remove('hidden');
  }

  extraEl.innerHTML = item.tip ? `<strong>Remember:</strong> ${escapeHtml(item.tip)}` : '';

  state.results.push({
    word: item.word,
    tier: item.tier,
    attempt,
    correct: isCorrect
  });

  document.getElementById('stage-streak').textContent = `🔥 ${state.roundStreak}`;
  document.getElementById('next-word-btn').textContent =
    state.currentIndex + 1 >= state.roundWords.length ? 'See Results 🏆' : 'Next Word →';

  saveProgress();
  renderHud();
  document.getElementById('next-word-btn').focus();
}

function nextWord() {
  state.currentIndex += 1;
  if (state.currentIndex >= state.roundWords.length) {
    finishQuiz();
  } else {
    loadCurrentWord();
  }
}

function checkAndUnlockBadges(correctCount, totalCount) {
  const newlyUnlocked = [];
  const grant = id => {
    if (!progress.unlockedBadges.includes(id)) {
      progress.unlockedBadges.push(id);
      const badgeObj = BADGES.find(b => b.id === id);
      if (badgeObj) newlyUnlocked.push(badgeObj);
    }
  };

  if (progress.roundsCompleted >= 1) grant('first-flight');
  if (progress.bestStreak >= 5) grant('streak-5');
  if (progress.bestStreak >= 10) grant('streak-10');
  if (progress.originChecks >= 5) grant('etymologist');
  if (totalCount >= 10 && correctCount === totalCount) grant('perfect-round');
  if (progress.threeBeeCorrect >= 10) grant('three-bee');
  if (progress.champCorrect >= 5) grant('champion-ace');
  if (progress.totalCorrect >= 100) grant('century');

  return newlyUnlocked;
}

function finishQuiz() {
  stopLightningTimer();
  window.speechSynthesis?.cancel?.();

  const total = state.results.length;
  const correctCount = state.results.filter(r => r.correct).length;
  const accuracy = total ? Math.round((correctCount / total) * 100) : 0;

  if (total > 0) {
    progress.roundsCompleted += 1;
  }
  const newBadges = checkAndUnlockBadges(correctCount, total);
  saveProgress();
  renderHud();
  renderBadges();
  playSfx('finish');

  document.getElementById('summary-trophy').textContent =
    accuracy >= 90 ? '🏆' : accuracy >= 70 ? '🥇' : '🐝';
  document.getElementById('summary-heading').textContent =
    accuracy === 100 && total > 0 ? 'Unstoppable Spelling Champion!' :
    accuracy >= 80 ? 'Fantastic Bee Performance!' :
    'Great Practice Round!';
  document.getElementById('summary-subheading').textContent =
    total === 0 ? 'Time ran out before a word was submitted — try another quick sprint!' :
    `You spelled ${correctCount} out of ${total} words correctly.`;

  document.getElementById('sum-score').textContent = `${correctCount}/${total}`;
  document.getElementById('sum-accuracy').textContent = `${accuracy}%`;
  document.getElementById('sum-xp').textContent = `+${state.roundXp}`;
  document.getElementById('sum-streak').textContent = `${state.roundBestStreak}`;

  const badgesBanner = document.getElementById('summary-new-badges');
  if (newBadges.length) {
    badgesBanner.innerHTML = `🎉 <strong>New Trophy Unlocked:</strong> ${newBadges.map(b => `${b.icon} ${escapeHtml(b.name)}`).join(' · ')}`;
    badgesBanner.classList.remove('hidden');
  } else {
    badgesBanner.classList.add('hidden');
  }

  const listEl = document.getElementById('summary-list');
  listEl.innerHTML = '';
  state.results.forEach(r => {
    const row = document.createElement('div');
    row.className = `review-item ${r.correct ? 'ok' : 'miss'}`;
    row.innerHTML = `
      <div>
        <strong>${r.correct ? '✅' : '❌'} ${escapeHtml(r.word)}</strong>
        ${!r.correct ? `<span class="muted"> · typed "${escapeHtml(r.attempt)}"</span>` : ''}
      </div>
      <button class="btn btn-soft btn-sm" type="button">🔊 Hear</button>
    `;
    row.querySelector('button').addEventListener('click', () => speakText(r.word));
    listEl.appendChild(row);
  });

  const missedAny = state.results.some(r => !r.correct);
  document.getElementById('drill-missed-btn').classList.toggle('hidden', !missedAny || progress.trickyWords.length === 0);

  showQuizPanel('quiz-summary');
}

// ---------- Study Deck ----------
function renderStudyDeck() {
  const query = document.getElementById('study-search').value.trim().toLowerCase();
  const tierFilter = document.getElementById('study-tier-filter').value;

  const words = getPoolWords(tierFilter).filter(w => {
    if (!query) return true;
    return (
      w.word.toLowerCase().includes(query) ||
      (w.definition || '').toLowerCase().includes(query) ||
      (w.origin || '').toLowerCase().includes(query)
    );
  });

  document.getElementById('study-count-bar').textContent =
    `Showing ${words.length} word${words.length === 1 ? '' : 's'}`;

  const grid = document.getElementById('study-grid');
  grid.innerHTML = '';

  if (!words.length) {
    grid.innerHTML = '<p class="empty-msg">No words match your current filter.</p>';
    return;
  }

  const masteredSet = new Set(progress.masteredWords.map(w => w.toLowerCase()));
  words.slice(0, 150).forEach(w => {
    const tierInfo = TIER_META[w.tier] || TIER_META['two-bee'];
    const isMastered = masteredSet.has(w.word.toLowerCase());
    const card = document.createElement('article');
    card.className = `study-card${isMastered ? ' mastered' : ''}`;
    card.innerHTML = `
      <div class="study-card-top">
        <span class="study-word">${escapeHtml(w.word)}</span>
        <span class="tier-tag">${tierInfo.badge} ${tierInfo.label}</span>
      </div>
      <div class="study-meta">${escapeHtml(w.pos || 'word')} · ${escapeHtml(w.origin || (w.new2027 ? '✨ New for 2027' : '2027 List'))}${w.variants?.length ? ` · OR ${escapeHtml(w.variants.join(', '))}` : ''}</div>
      <p class="study-def">${escapeHtml(w.definition || (w.sourceTag === 'wotc-2027' ? 'Official 2027 Words of the Champions entry.' : 'Custom imported word.'))}</p>
      ${w.tip ? `<p class="study-tip">💡 ${escapeHtml(w.tip)}</p>` : ''}
      <div class="study-actions">
        <button class="btn btn-soft btn-sm hear-btn" type="button">🔊 Hear</button>
        <button class="btn btn-soft btn-sm master-btn" type="button">${isMastered ? '✅ Mastered' : '☆ Mark Mastered'}</button>
      </div>
    `;
    card.querySelector('.hear-btn').addEventListener('click', () => speakText(w.word));
    card.querySelector('.master-btn').addEventListener('click', () => {
      const lower = w.word.toLowerCase();
      if (progress.masteredWords.some(m => m.toLowerCase() === lower)) {
        progress.masteredWords = progress.masteredWords.filter(m => m.toLowerCase() !== lower);
      } else {
        progress.masteredWords.push(w.word);
      }
      saveProgress();
      renderStudyDeck();
    });
    grid.appendChild(card);
  });
}

// ---------- Custom 2027 List Importer ----------
function parseImportedText(raw, defaultTier) {
  const lines = raw.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const parsed = [];

  for (const line of lines) {
    // CSV with optional definition, sentence, origin
    if (line.includes(',') && !line.split(',').every(part => /^[a-zA-Z\-'\s]+$/.test(part.trim()) && part.trim().split(/\s+/).length === 1)) {
      const parts = line.split(',').map(p => p.trim());
      const word = parts[0].replace(/^["']|["']$/g, '');
      if (/^[a-zA-Z][a-zA-Z\-']*$/.test(word)) {
        parsed.push({
          word,
          tier: defaultTier,
          pos: 'word',
          origin: parts[3] || 'Imported 2027 List',
          definition: parts[1] || 'Imported from your 2027 spelling study list.',
          sentence: parts[2] || `Please spell the word ${word}.`,
          tip: `Custom list word (${word.length} letters).`,
          sourceTag: 'custom'
        });
      }
    } else {
      // Plain words separated by commas, semicolons, or whitespace
      const tokens = line.split(/[,;\t]+/).map(t => t.trim()).filter(Boolean);
      for (const tok of tokens) {
        const cleaned = tok.replace(/^\d+[.)]\s*/, '').trim();
        if (/^[a-zA-Z][a-zA-Z\-']*$/.test(cleaned)) {
          parsed.push({
            word: cleaned,
            tier: defaultTier,
            pos: 'word',
            origin: 'Imported 2027 List',
            definition: 'Imported from your 2027 spelling study list.',
            sentence: `The spelling bee word is ${cleaned}.`,
            tip: `Custom list word (${cleaned.length} letters).`,
            sourceTag: 'custom'
          });
        }
      }
    }
  }
  return parsed;
}

function renderCustomManager() {
  const count = progress.customWords.length;
  document.getElementById('custom-total-count').textContent = count;
  document.getElementById('quiz-custom-now-btn').disabled = count === 0;
  document.getElementById('export-custom-btn').disabled = count === 0;
  document.getElementById('clear-custom-btn').disabled = count === 0;

  const listEl = document.getElementById('custom-word-list');
  if (!count) {
    listEl.innerHTML = '<p class="empty-msg">No custom words imported yet. Paste words on the left to build your school list!</p>';
    return;
  }

  listEl.innerHTML = '';
  progress.customWords.forEach((w, idx) => {
    const tierInfo = TIER_META[w.tier] || TIER_META['two-bee'];
    const row = document.createElement('div');
    row.className = 'custom-word-row';
    row.innerHTML = `
      <div>
        <strong>${escapeHtml(w.word)}</strong>
        <span class="muted"> · ${tierInfo.label}</span>
      </div>
      <div style="display:flex; gap:6px;">
        <button class="btn btn-soft btn-sm speak-c" type="button">🔊</button>
        <button class="btn btn-danger-soft btn-sm del-c" type="button">✕</button>
      </div>
    `;
    row.querySelector('.speak-c').addEventListener('click', () => speakText(w.word));
    row.querySelector('.del-c').addEventListener('click', () => {
      progress.customWords.splice(idx, 1);
      saveProgress();
      renderCustomManager();
      renderTierGrid();
      renderHud();
    });
    listEl.appendChild(row);
  });
}

function addImportedWords(rawText) {
  const defaultTier = document.getElementById('import-tier').value;
  const items = parseImportedText(rawText, defaultTier);
  const statusEl = document.getElementById('import-status');

  if (!items.length) {
    statusEl.style.color = 'var(--coral)';
    statusEl.textContent = 'No valid English words detected. Enter one word per line or comma-separated.';
    return;
  }

  const existing = new Set(progress.customWords.map(w => w.word.toLowerCase()));
  let added = 0;
  for (const item of items) {
    if (!existing.has(item.word.toLowerCase())) {
      existing.add(item.word.toLowerCase());
      progress.customWords.push(item);
      added += 1;
    }
  }

  saveProgress();
  renderCustomManager();
  renderTierGrid();
  renderHud();

  statusEl.style.color = 'var(--green)';
  statusEl.textContent = `Added ${added} new word${added === 1 ? '' : 's'}! (${items.length - added} duplicates skipped)`;
  document.getElementById('import-textarea').value = '';
}

// ---------- Navigation & Events ----------
function switchView(viewName) {
  document.querySelectorAll('.nav-tab').forEach(t => {
    t.classList.toggle('active', t.dataset.view === viewName);
  });
  document.querySelectorAll('.view').forEach(v => {
    const active = v.id === `view-${viewName}`;
    v.classList.toggle('active', active);
    v.classList.toggle('hidden', !active);
  });

  if (viewName === 'study') renderStudyDeck();
  if (viewName === 'import') renderCustomManager();
}

function initApp() {
  initVoices();
  renderHud();
  renderTierGrid();
  renderBadges();
  buildOnScreenKeyboard();

  // Top nav
  document.querySelectorAll('.nav-tab').forEach(tab => {
    tab.addEventListener('click', () => switchView(tab.dataset.view));
  });

  // SFX Toggle
  document.getElementById('sfx-toggle').addEventListener('click', () => {
    progress.sfxEnabled = !progress.sfxEnabled;
    saveProgress();
    renderHud();
  });

  // Voice select
  document.getElementById('voice-select').addEventListener('change', e => {
    state.selectedVoiceUri = e.target.value;
  });

  // Mode selector
  document.querySelectorAll('.mode-grid .choice-card').forEach(card => {
    card.addEventListener('click', () => {
      state.selectedMode = card.dataset.mode;
      document.querySelectorAll('.mode-grid .choice-card').forEach(c => {
        c.classList.toggle('selected', c === card);
      });
      document.getElementById('round-length-group').classList.toggle('hidden', state.selectedMode === 'lightning');
    });
  });

  // Quiz setup & controls
  document.getElementById('start-quiz-btn').addEventListener('click', () => startQuiz());
  document.getElementById('quit-quiz-btn').addEventListener('click', () => {
    stopLightningTimer();
    window.speechSynthesis?.cancel?.();
    renderTierGrid();
    renderHud();
    showQuizPanel('quiz-setup');
  });

  document.getElementById('btn-hear-word').addEventListener('click', () => {
    const item = state.roundWords[state.currentIndex];
    if (item) speakText(item.word);
  });

  document.getElementById('btn-hear-slow').addEventListener('click', () => {
    const item = state.roundWords[state.currentIndex];
    if (item) speakText(item.word, 0.62);
  });

  document.querySelectorAll('.btn-clue').forEach(btn => {
    btn.addEventListener('click', () => showClue(btn.dataset.clue));
  });

  const spellInput = document.getElementById('spell-input');
  spellInput.addEventListener('input', () => renderLetterTiles(spellInput.value));
  document.getElementById('opt-letterboxes').addEventListener('change', () => renderLetterTiles(spellInput.value));
  document.getElementById('opt-keyboard').addEventListener('change', renderKeyboardToggle);

  document.getElementById('spell-form').addEventListener('submit', handleSpellSubmit);
  document.getElementById('next-word-btn').addEventListener('click', nextWord);

  // Summary actions
  document.getElementById('play-again-btn').addEventListener('click', () => startQuiz());
  document.getElementById('drill-missed-btn').addEventListener('click', () => startQuiz('all', 'tricky'));
  document.getElementById('back-setup-btn').addEventListener('click', () => {
    renderTierGrid();
    showQuizPanel('quiz-setup');
  });

  // Study deck filters
  document.getElementById('study-search').addEventListener('input', renderStudyDeck);
  document.getElementById('study-tier-filter').addEventListener('change', renderStudyDeck);

  // Importer
  document.getElementById('import-add-btn').addEventListener('click', () => {
    addImportedWords(document.getElementById('import-textarea').value);
  });

  document.getElementById('import-file').addEventListener('change', e => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      document.getElementById('import-textarea').value = String(reader.result || '');
      addImportedWords(String(reader.result || ''));
    };
    reader.readAsText(file);
    e.target.value = '';
  });

  document.getElementById('quiz-custom-now-btn').addEventListener('click', () => {
    switchView('quiz');
    startQuiz('custom', 'classic');
  });

  document.getElementById('export-custom-btn').addEventListener('click', () => {
    const lines = progress.customWords.map(w =>
      [w.word, w.definition, w.sentence, w.origin].map(v => `"${String(v || '').replace(/"/g, '""')}"`).join(',')
    );
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'my-2027-spelling-bee-words.csv';
    a.click();
    URL.revokeObjectURL(url);
  });

  document.getElementById('clear-custom-btn').addEventListener('click', () => {
    if (!confirm('Remove all custom imported words?')) return;
    progress.customWords = [];
    saveProgress();
    renderCustomManager();
    renderTierGrid();
    renderHud();
  });
}

document.addEventListener('DOMContentLoaded', initApp);
