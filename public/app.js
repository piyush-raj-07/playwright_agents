/* ─────────────────────────────────────────────────────────────
   AI Playwright Agent – Frontend JavaScript
   ───────────────────────────────────────────────────────────── */

// ── State ────────────────────────────────────────────────────
let socket = null;
let currentCode = '';
let logCount = 0;
let taskCount = 0;
let isRunning = false;
let currentAttempt = 0;
let startTime = null;

// ── Socket Initialization ─────────────────────────────────────
function initSocket() {
  socket = io();

  socket.on('connect', () => {
    setConnectionState('connected', '● Connected');
  });

  socket.on('disconnect', () => {
    setConnectionState('disconnected', '○ Disconnected');
  });

  socket.on('connect_error', () => {
    setConnectionState('disconnected', '⚠ Connection Error');
  });

  socket.on('status', (data) => {
    handleStatus(data);
  });

  socket.on('code', (data) => {
    handleCode(data);
  });

  socket.on('log', (data) => {
    addLog(data);
  });

  socket.on('complete', (data) => {
    handleComplete(data);
  });

  socket.on('error', (data) => {
    addLog({ type: 'error', message: data.message });
    setRunning(false);
  });
}

// ── Connection State ──────────────────────────────────────────
function setConnectionState(state, text) {
  const indicator = document.getElementById('connection-indicator');
  const connText = document.getElementById('connection-text');
  indicator.className = `connection-indicator ${state}`;
  connText.textContent = text;
}

// ── Status Handler ────────────────────────────────────────────
const PHASE_PROGRESS = {
  analyzing: 20,
  generated: 45,
  executing: 65,
  refining: 80,
  success: 100,
  failed: 100,
  error: 100
};

function handleStatus(data) {
  const { phase, message, attempt } = data;

  // Update current message
  document.getElementById('message-text').textContent = message;

  // Update progress
  const pct = PHASE_PROGRESS[phase] || 0;
  setProgress(pct, message);

  // Update phase indicators
  updatePhases(phase);

  // Show attempt tracker
  if (attempt && attempt > 1) {
    document.getElementById('attempt-display').style.display = 'block';
    updateAttemptDots(attempt - 1, phase);
  }
}

function setProgress(pct, label) {
  document.getElementById('progress-fill').style.width = `${pct}%`;
  document.getElementById('progress-pct').textContent = `${pct}%`;
  document.getElementById('progress-label').textContent = label || '';
}

function updatePhases(activePhase) {
  const phases = ['analyzing', 'generated', 'executing', 'refining'];
  const phaseOrder = ['analyzing', 'generated', 'executing', 'refining'];
  const activeIdx = phaseOrder.indexOf(activePhase);

  phaseOrder.forEach((phase, idx) => {
    const el = document.getElementById(`phase-${phase}`);
    const statusEl = document.getElementById(`phase-${phase}-status`);
    if (!el) return;

    el.classList.remove('active', 'done', 'failed');

    if (phase === activePhase) {
      el.classList.add('active');
      statusEl.innerHTML = '<span class="spinning">⟳</span>';
    } else if (idx < activeIdx) {
      el.classList.add('done');
      statusEl.textContent = '✓';
    } else {
      statusEl.textContent = '';
    }
  });

  // Handle special cases
  if (activePhase === 'success') {
    phaseOrder.forEach(phase => {
      const el = document.getElementById(`phase-${phase}`);
      const statusEl = document.getElementById(`phase-${phase}-status`);
      if (el) { el.classList.add('done'); statusEl.textContent = '✓'; }
    });
  }

  if (activePhase === 'failed' || activePhase === 'error') {
    const execEl = document.getElementById('phase-executing');
    const execStatus = document.getElementById('phase-executing-status');
    if (execEl) { execEl.classList.add('failed'); execStatus.textContent = '✗'; }
  }
}

function updateAttemptDots(attempt, phase) {
  for (let i = 1; i <= 3; i++) {
    const dot = document.getElementById(`dot-${i}`);
    if (!dot) continue;
    dot.classList.remove('active', 'success', 'failed');
    if (i < attempt) {
      dot.classList.add('failed');
    } else if (i === attempt) {
      dot.classList.add('active');
    }
  }
}

// ── Code Handler ───────────────────────────────────────────────
function handleCode(data) {
  const { code, iteration } = data;
  currentCode = code;

  // Show code badge on tab
  const codeBadge = document.getElementById('code-badge');
  codeBadge.style.display = 'inline';

  // Update version
  document.getElementById('code-version').textContent = `v${iteration}`;

  // Render code
  const codeContent = document.getElementById('code-content');
  const codeBlock = document.getElementById('code-block');
  const codeEmpty = document.getElementById('code-empty');

  codeContent.innerHTML = syntaxHighlight(code);
  codeBlock.style.display = 'block';
  codeEmpty.style.display = 'none';
}

// ── Complete Handler ──────────────────────────────────────────
function handleComplete(data) {
  const { success, logs, attempts, error, code } = data;
  const elapsed = startTime ? Math.round((Date.now() - startTime) / 1000) : 0;
  taskCount++;
  document.getElementById('task-counter').textContent = `${taskCount} task${taskCount !== 1 ? 's' : ''} executed`;

  // Hide active state
  document.getElementById('active-state').style.display = 'none';
  document.getElementById('idle-state').style.display = 'none';

  // Show result state
  const resultState = document.getElementById('result-state');
  const resultIcon = document.getElementById('result-icon');
  const resultTitle = document.getElementById('result-title');
  const resultMessage = document.getElementById('result-message');
  const resultStats = document.getElementById('result-stats');

  resultState.style.display = 'flex';

  if (success) {
    resultIcon.textContent = '🎉';
    resultTitle.className = 'result-title success-text';
    resultTitle.textContent = 'Task Completed!';
    resultMessage.textContent = 'The automation ran successfully. Check the logs for details.';
  } else {
    resultIcon.textContent = '😔';
    resultTitle.className = 'result-title error-text';
    resultTitle.textContent = 'Task Failed';
    resultMessage.textContent = error || 'The automation could not complete after multiple attempts.';
  }

  // Stats
  resultStats.innerHTML = `
    <div class="stat-item">
      <span class="stat-value">${elapsed}s</span>
      <span class="stat-label">Duration</span>
    </div>
    <div class="stat-item">
      <span class="stat-value">${attempts || 1}</span>
      <span class="stat-label">Attempt${(attempts || 1) !== 1 ? 's' : ''}</span>
    </div>
    <div class="stat-item">
      <span class="stat-value">${logCount}</span>
      <span class="stat-label">Log Lines</span>
    </div>
  `;

  setRunning(false);

  // Switch to status tab to show result
  switchTab('status');
}

// ── Log Handler ────────────────────────────────────────────────
function addLog(data) {
  const { type, message } = data;
  logCount++;

  // Update log count badge
  document.getElementById('log-count').textContent = logCount;

  const logsContainer = document.getElementById('logs-container');
  const logsEmpty = document.getElementById('logs-empty');

  logsEmpty.style.display = 'none';
  logsContainer.style.display = 'flex';

  const entry = document.createElement('div');
  entry.className = `log-entry ${type}`;

  const time = new Date().toLocaleTimeString('en-US', { 
    hour12: false, 
    hour: '2-digit', 
    minute: '2-digit', 
    second: '2-digit' 
  });

  entry.innerHTML = `
    <span class="log-time">${time}</span>
    <span class="log-msg">${escapeHtml(message)}</span>
  `;

  logsContainer.appendChild(entry);
  logsContainer.scrollTop = logsContainer.scrollHeight;
}

// ── UI Actions ─────────────────────────────────────────────────
function runTask() {
  if (isRunning) return;

  const promptInput = document.getElementById('prompt-input');
  const prompt = promptInput.value.trim();

  if (!prompt) {
    promptInput.focus();
    promptInput.style.borderColor = 'rgba(251, 113, 133, 0.6)';
    setTimeout(() => { promptInput.style.borderColor = ''; }, 2000);
    return;
  }

  if (!socket?.connected) {
    alert('Not connected to server. Please refresh the page.');
    return;
  }

  // Reset state
  currentCode = '';
  logCount = 0;
  currentAttempt = 1;
  startTime = Date.now();
  document.getElementById('log-count').textContent = '0';
  document.getElementById('code-badge').style.display = 'none';

  // Reset UI
  document.getElementById('logs-container').innerHTML = '';
  document.getElementById('logs-container').style.display = 'none';
  document.getElementById('logs-empty').style.display = 'flex';
  document.getElementById('code-block').style.display = 'none';
  document.getElementById('code-empty').style.display = 'flex';
  document.getElementById('code-content').textContent = '';
  document.getElementById('code-version').textContent = 'v1';
  document.getElementById('attempt-display').style.display = 'none';

  // Reset phase dots
  for (let i = 1; i <= 3; i++) {
    const dot = document.getElementById(`dot-${i}`);
    if (dot) dot.classList.remove('active', 'success', 'failed');
  }

  // Reset phases
  ['analyzing', 'generated', 'executing', 'refining'].forEach(phase => {
    const el = document.getElementById(`phase-${phase}`);
    const statusEl = document.getElementById(`phase-${phase}-status`);
    if (el) { el.classList.remove('active', 'done', 'failed'); statusEl.textContent = ''; }
  });

  setRunning(true);

  // Show active state
  document.getElementById('idle-state').style.display = 'none';
  document.getElementById('result-state').style.display = 'none';
  document.getElementById('active-state').style.display = 'flex';

  // Switch to status tab
  switchTab('status');

  // Send task
  socket.emit('run_task', { prompt });
}

function clearAll() {
  if (isRunning) return;
  document.getElementById('prompt-input').value = '';
  document.getElementById('logs-container').innerHTML = '';
  document.getElementById('logs-container').style.display = 'none';
  document.getElementById('logs-empty').style.display = 'flex';
  document.getElementById('code-block').style.display = 'none';
  document.getElementById('code-empty').style.display = 'flex';
  document.getElementById('code-content').textContent = '';
  document.getElementById('log-count').textContent = '0';
  document.getElementById('code-badge').style.display = 'none';
  logCount = 0;
  currentCode = '';

  document.getElementById('active-state').style.display = 'none';
  document.getElementById('result-state').style.display = 'none';
  document.getElementById('idle-state').style.display = 'flex';
}

function runAgain() {
  document.getElementById('result-state').style.display = 'none';
  document.getElementById('idle-state').style.display = 'flex';
}

function clearLogs() {
  document.getElementById('logs-container').innerHTML = '';
  document.getElementById('logs-container').style.display = 'none';
  document.getElementById('logs-empty').style.display = 'flex';
  logCount = 0;
  document.getElementById('log-count').textContent = '0';
}

function loadExample(card) {
  if (isRunning) return;
  const prompt = card.getAttribute('data-prompt');
  document.getElementById('prompt-input').value = prompt;
  document.getElementById('prompt-input').focus();

  // Visual feedback
  card.style.transform = 'translateX(8px)';
  card.style.borderColor = 'rgba(167,139,250,0.5)';
  setTimeout(() => {
    card.style.transform = '';
    card.style.borderColor = '';
  }, 300);
}

function setRunning(running) {
  isRunning = running;
  const runBtn = document.getElementById('run-btn');
  const clearBtn = document.getElementById('clear-btn');

  if (running) {
    runBtn.disabled = true;
    runBtn.innerHTML = `
      <span class="btn-icon spin-icon">⟳</span>
      <span class="btn-text">Running...</span>
      <div class="btn-shimmer"></div>
    `;
    clearBtn.disabled = true;
    clearBtn.style.opacity = '0.4';
  } else {
    runBtn.disabled = false;
    runBtn.innerHTML = `
      <span class="btn-icon">▶</span>
      <span class="btn-text">Run Automation</span>
      <div class="btn-shimmer"></div>
    `;
    clearBtn.disabled = false;
    clearBtn.style.opacity = '';
  }
}

// ── Tab Switching ─────────────────────────────────────────────
function switchTab(tabName) {
  document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
  document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));

  document.getElementById(`tab-${tabName}`)?.classList.add('active');
  document.getElementById(`content-${tabName}`)?.classList.add('active');

  if (tabName === 'code') {
    document.getElementById('code-badge').style.display = 'none';
  }
}

// ── Copy & Download ───────────────────────────────────────────
function copyCode() {
  if (!currentCode) return;
  navigator.clipboard.writeText(currentCode).then(() => {
    const btn = document.getElementById('copy-btn');
    btn.textContent = '✓ Copied!';
    btn.style.color = 'var(--emerald-400)';
    setTimeout(() => {
      btn.textContent = '📋 Copy';
      btn.style.color = '';
    }, 2000);
  });
}

function downloadCode() {
  if (!currentCode) return;
  const blob = new Blob([currentCode], { type: 'text/javascript' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `playwright_script_${Date.now()}.js`;
  a.click();
  URL.revokeObjectURL(url);
}

// ── Syntax Highlighting ───────────────────────────────────────
function syntaxHighlight(code) {
  const escaped = escapeHtml(code);
  return escaped
    // Comments
    .replace(/(\/\/[^\n]*)/g, '<span class="token-comment">$1</span>')
    // Strings
    .replace(/('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`)/g, '<span class="token-string">$1</span>')
    // Keywords
    .replace(/\b(const|let|var|async|await|function|return|if|else|try|catch|finally|new|require|true|false|null|undefined|throw|for|of|in)\b/g, '<span class="token-keyword">$1</span>')
    // Numbers
    .replace(/\b(\d+)\b/g, '<span class="token-number">$1</span>')
    // Functions
    .replace(/\b([a-zA-Z_$][a-zA-Z0-9_$]*)\s*\(/g, '<span class="token-function">$1</span>(');
}

function escapeHtml(text) {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// ── Add CSS for spinning icon ────────────────────────────────
const style = document.createElement('style');
style.textContent = `
  .spin-icon {
    display: inline-block;
    animation: spin 1s linear infinite;
  }
  @keyframes spin {
    from { transform: rotate(0deg); }
    to { transform: rotate(360deg); }
  }
  .spinning {
    display: inline-block;
    animation: spin 1s linear infinite;
    margin-right: 4px;
  }
`;
document.head.appendChild(style);

// ── Keyboard Shortcuts ────────────────────────────────────────
document.addEventListener('keydown', (e) => {
  // Ctrl+Enter to run
  if (e.ctrlKey && e.key === 'Enter') {
    e.preventDefault();
    runTask();
  }
  // Ctrl+L to clear logs
  if (e.ctrlKey && e.key === 'l') {
    e.preventDefault();
    clearLogs();
  }
});

// ── Textarea auto-resize + hint ───────────────────────────────
const promptInput = document.getElementById('prompt-input');
promptInput.addEventListener('keydown', (e) => {
  if (e.ctrlKey && e.key === 'Enter') {
    runTask();
  }
});

// ── Init ──────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  initSocket();
});
