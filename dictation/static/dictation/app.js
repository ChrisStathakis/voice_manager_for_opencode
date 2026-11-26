// DictationDesk on Django + real Chrome.
// Top dropdown picks the session; everything below follows that session.
const field = document.getElementById('draft');
const toggle = document.getElementById('toggle');
const copy = document.getElementById('copy');
const send = document.getElementById('send');
const statusLine = document.getElementById('status');
const partial = document.getElementById('partial');
const lang = document.getElementById('lang');
const sessionSel = document.getElementById('session');
const refreshSessions = document.getElementById('refreshSessions');
const sessionHint = document.getElementById('sessionHint');
const sessionStatus = document.getElementById('sessionStatus');
const agentSel = document.getElementById('agent');
const modelSel = document.getElementById('model');
const configHint = document.getElementById('configHint');
const reply = document.getElementById('reply');
const replyMeta = document.getElementById('replyMeta');
const replyHint = document.getElementById('replyHint');
const readReply = document.getElementById('readReply');
const copyReply = document.getElementById('copyReply');
const stopWait = document.getElementById('stopWait');
const autoRead = document.getElementById('autoRead');
const manual = document.getElementById('manual');
const prepared = document.getElementById('prepared');
const clearText = document.getElementById('clearText');
const words = document.getElementById('words');
const themeToggle = document.getElementById('themeToggle');
const app = document.getElementById('app');

let baselineMsgID = '';
let shownReplyID = '';
let waitingReply = false;
let lastLocalConfigAt = 0;

function setTheme(t) {
  document.documentElement.setAttribute('data-bs-theme', t);
  try { localStorage.setItem('dictation-theme', t); } catch (_) {}
}
themeToggle.onclick = () => {
  const cur = document.documentElement.getAttribute('data-bs-theme');
  setTheme(cur === 'dark' ? 'light' : 'dark');
};

const Recognizer = window.SpeechRecognition || window.webkitSpeechRecognition;
let wanted = false, session = null, restart = null, emptyRuns = 0;

try { field.value = localStorage.getItem('dictationDeskReview') || ''; } catch (_) {}
try {
  const savedLang = localStorage.getItem('dictation-lang');
  if (savedLang) lang.value = savedLang;
  autoRead.checked = localStorage.getItem('dictation-autoread') === '1';
} catch (_) {}
updateWords();

function save() { try { localStorage.setItem('dictationDeskReview', field.value); } catch (_) {} }
function updateWords() {
  const n = field.value.trim() ? field.value.trim().split(/\s+/).length : 0;
  words.textContent = n + (n === 1 ? ' word' : ' words');
}
function setStatus(msg, listening) {
  statusLine.textContent = msg;
  app.classList.toggle('listening', !!listening);
}

field.oninput = () => { save(); updateWords(); manual.hidden = true; };
lang.onchange = () => { try { localStorage.setItem('dictation-lang', lang.value); } catch (_) {} };
autoRead.onchange = () => {
  try { localStorage.setItem('dictation-autoread', autoRead.checked ? '1' : '0'); } catch (_) {}
};

clearText.onclick = () => {
  field.value = '';
  partial.textContent = '';
  prepared.value = '';
  manual.hidden = true;
  save(); updateWords();
  setStatus('Transcript cleared.', false);
};

function append(text) {
  if (!text.trim()) return;
  field.value += (field.value && !/\s$/.test(field.value) ? ' ' : '') + text.trim();
  field.scrollTop = field.scrollHeight;
  save(); updateWords();
}

function idle(message) {
  wanted = false; clearTimeout(restart);
  toggle.disabled = false; toggle.textContent = '\u25CF Start listening';
  field.readOnly = false; copy.disabled = false; send.disabled = false; clearText.disabled = false;
  setStatus(message, false);
  document.title = 'DictationDesk';
}

function startSession() {
  if (!wanted) return;
  let r;
  try { r = new Recognizer(); } catch (e) { idle('Could not start recognition: ' + e.message); return; }
  session = r;
  let pending = '', failure = '', heard = false;
  const seen = new Set();
  r.lang = lang.value; r.continuous = true; r.interimResults = true;
  r.onstart = () => { if (wanted) { setStatus('Listening (' + lang.value + '). You can switch to another window now.', true); document.title = 'Listening | DictationDesk'; } };
  r.onresult = event => {
    pending = '';
    for (let i = 0; i < event.results.length; i++) {
      const result = event.results[i];
      if (result.isFinal) {
        if (!seen.has(i)) { append(result[0].transcript); seen.add(i); heard = true; }
      } else pending += result[0].transcript + ' ';
    }
    partial.textContent = pending;
  };
  r.onerror = event => {
    if (event.error === 'no-speech') return;
    wanted = false;
    if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
      failure = 'Microphone blocked (' + event.error + '). Allow microphone for this site (lock icon in the address bar).';
    } else if (event.error === 'network') {
      failure = 'Speech service unreachable (' + event.error + '). Check your connection.';
    } else {
      failure = 'Recognition stopped (' + event.error + '). Check microphone access and your connection, then try again.';
    }
    setStatus(failure, false);
  };
  r.onend = () => {
    if (pending.trim()) { append(pending); heard = true; }
    partial.textContent = ''; session = null;
    if (!wanted) { idle(failure || 'Stopped.'); return; }
    emptyRuns = heard ? 0 : emptyRuns + 1;
    if (emptyRuns >= 3) { idle('Listening ended several times without words. Click Start to try again.'); return; }
    setStatus('Reconnecting microphone\u2026', true);
    restart = setTimeout(startSession, 250);
  };
  try { r.start(); } catch (e) { session = null; idle('Could not start: ' + e.message); }
}

toggle.onclick = () => {
  if (wanted) {
    wanted = false; clearTimeout(restart);
    if (session) { toggle.disabled = true; setStatus('Finishing the last phrase\u2026', true); session.stop(); }
    else idle('Stopped.');
  } else {
    // Always start from a clean transcript.
    field.value = '';
    partial.textContent = '';
    prepared.value = '';
    manual.hidden = true;
    save(); updateWords();
    wanted = true; emptyRuns = 0;
    toggle.textContent = '\u25A0 Stop listening';
    copy.disabled = true; send.disabled = true; clearText.disabled = true; field.readOnly = true;
    setStatus('Starting microphone\u2026', true);
    startSession();
  }
};

copy.onclick = async () => {
  if (!field.value.trim()) { setStatus('Add a transcript first.', false); return; }
  try {
    await navigator.clipboard.writeText(field.value);
    setStatus('Transcript copied to clipboard.', false);
  } catch (_) {
    prepared.value = field.value;
    manual.hidden = false;
    prepared.focus(); prepared.select();
    setStatus('Press Ctrl+C to copy the transcript.', false);
  }
};

// ---------------- helpers ----------------
function modelKey(m) { return (m.providerID || '') + '||' + (m.id || ''); }
function baseName(p) { return (p || '').split(/[\\/]/).pop() || p || ''; }
function ago(ms) {
  if (!ms) return '';
  const s = Math.max(0, Math.round((Date.now() - ms) / 1000));
  if (s < 60) return s + 's ago';
  const m = Math.round(s / 60);
  if (m < 60) return m + 'm ago';
  const h = Math.round(m / 60);
  if (h < 48) return h + 'h ago';
  return Math.round(h / 24) + 'd ago';
}
function readConfigMemory() {
  try { return JSON.parse(localStorage.getItem('dictation-config') || '{}'); } catch (_) { return {}; }
}
function rememberConfig(sid, patch) {
  if (!sid) return;
  const all = readConfigMemory();
  all[sid] = Object.assign(all[sid] || {}, patch);
  try { localStorage.setItem('dictation-config', JSON.stringify(all)); } catch (_) {}
}

const STATUS_LABEL = { working: 'working', idle: 'idle', permission: 'needs permission', input: 'needs input' };
function setSessionStatus(status) {
  sessionStatus.className = 'badge badge-' + (status || 'idle');
  sessionStatus.textContent = STATUS_LABEL[status] || status || 'idle';
}

// ---------------- dynamic agents / models ----------------
function fillAgentOptions(agents, keep) {
  agentSel.innerHTML = '';
  for (const a of agents) {
    const opt = document.createElement('option');
    opt.value = a.id;
    opt.textContent = a.name;
    if (a.description) opt.title = a.description;
    agentSel.appendChild(opt);
  }
  if (keep && ![...agentSel.options].some(o => o.value === keep)) {
    const opt = document.createElement('option');
    opt.value = keep;
    opt.textContent = keep + ' (current)';
    agentSel.appendChild(opt);
  }
  if (keep) agentSel.value = keep;
}

function fillModelOptions(models, keep) {
  modelSel.innerHTML = '';
  const groups = {};
  for (const m of models) {
    const key = m.providerID || 'other';
    (groups[key] = groups[key] || []).push(m);
  }
  for (const key of Object.keys(groups).sort()) {
    const g = document.createElement('optgroup');
    g.label = key + (groups[key].some(m => m.free) ? ' (free)' : '');
    for (const m of groups[key]) {
      const opt = document.createElement('option');
      opt.value = modelKey(m);
      opt.textContent = m.name + (m.free ? ' \u00b7 free' : '');
      g.appendChild(opt);
    }
    modelSel.appendChild(g);
  }
  // The session's real model always has to be selectable, even when it is not
  // in the fetched list (custom/local model, just switched elsewhere, etc).
  if (keep && ![...modelSel.options].some(o => o.value === keep)) {
    const opt = document.createElement('option');
    opt.value = keep;
    opt.textContent = String(keep).split('||')[1] + ' (current)';
    modelSel.appendChild(opt);
  }
  if (keep) modelSel.value = keep;
}

async function loadAgentsAndModels(sid, current) {
  agentSel.disabled = true; modelSel.disabled = true;
  const q = sid ? '?sessionID=' + encodeURIComponent(sid) : '';
  try {
    const [ar, mr] = await Promise.all([fetch('/api/agents' + q), fetch('/api/models' + q)]);
    const ad = await ar.json();
    const md = await mr.json();
    if (ad.ok) fillAgentOptions(ad.agents, current.agent);
    if (md.ok) fillModelOptions(md.models, current.modelKey);
    const dir = ad.directory || md.directory || '';
    if (dir) sessionHint.textContent = 'Project: ' + baseName(dir) + '.';
  } catch (_) {
    // keep whatever is in the lists
  } finally {
    agentSel.disabled = false; modelSel.disabled = false;
  }
}

// ---------------- per-session refresh ----------------
async function refreshSession(full) {
  const sid = sessionSel.value;
  if (!sid) return;
  try {
    const r = await fetch('/api/session-info?sessionID=' + encodeURIComponent(sid));
    const data = await r.json();
    if (!data.ok) throw new Error(data.error || 'unknown error');

    setSessionStatus(data.status);
    baselineMsgID = data.lastMessageID || '';

    const mem = readConfigMemory()[sid] || {};
    const wantAgent = data.agent || mem.agent || null;
    const wantModel = data.model && data.model.id ? modelKey(data.model) : (mem.model || null);

    if (full) {
      await loadAgentsAndModels(sid, { agent: wantAgent, modelKey: wantModel });
      configHint.textContent = 'This session: agent ' + (data.agent || '?') +
        (data.model && data.model.id ? ' \u00b7 model ' + data.model.id : '') +
        (data.directory ? ' \u00b7 ' + baseName(data.directory) : '');
    } else if (Date.now() - lastLocalConfigAt > 12000) {
      // Only follow the server when the user is not mid-change. Otherwise the
      // poll would snap the dropdowns back to the previous agent/model before
      // OpenCode has stored the new one (looked like "changes by itself").
      if (wantAgent && agentSel.value !== wantAgent &&
          [...agentSel.options].some(o => o.value === wantAgent)) {
        agentSel.value = wantAgent;
      }
      if (wantModel && modelSel.value !== wantModel &&
          [...modelSel.options].some(o => o.value === wantModel)) {
        modelSel.value = wantModel;
      }
    }

    // Show the last reply of this session unless we are already waiting for a new one.
    if (!waitingReply && data.lastMessageID && data.lastMessageID !== shownReplyID) {
      shownReplyID = data.lastMessageID;
      reply.value = data.lastReply || (data.lastReplyState === 'pending' ? '' : '(no text)');
      replyMeta.textContent = data.lastReplyTime ? '\u00b7 ' + ago(data.lastReplyTime) : '';
      if (data.lastReplyState === 'pending') {
        replyHint.textContent = 'The agent is writing the last answer\u2026';
      } else if (data.lastReplyState === 'error') {
        replyHint.textContent = 'Last answer ended with an error.';
      } else {
        replyHint.textContent = 'Last answer of this session.';
      }
    }
  } catch (e) {
    configHint.textContent = 'Could not read session: ' + e.message;
    setSessionStatus('idle');
  }
}

async function syncSessionList() {
  try {
    const r = await fetch('/api/sessions');
    const data = await r.json();
    if (!data.ok) throw new Error(data.error || 'HTTP ' + r.status);
    const keep = sessionSel.value;
    sessionSel.innerHTML = '';
    for (const s of data.sessions) {
      const opt = document.createElement('option');
      opt.value = s.id;
      opt.textContent = s.title + (s.directory ? ' \u2014 ' + baseName(s.directory) : '');
      sessionSel.appendChild(opt);
    }
    let want = keep;
    if (!want) { try { want = localStorage.getItem('dictation-session') || ''; } catch (_) {} }
    if (want && [...sessionSel.options].some(o => o.value === want)) sessionSel.value = want;
    sessionHint.textContent = 'Newest ' + data.sessions.length + ' sessions.';
    return true;
  } catch (e) {
    sessionHint.textContent = 'Could not load sessions: ' + e.message + '. Is the OpenCode service running?';
    return false;
  }
}

async function applyConfig() {
  const sid = sessionSel.value;
  if (!sid) { configHint.textContent = 'Pick a session first.'; return; }
  const payload = { sessionID: sid };
  if (agentSel.value) payload.agent = agentSel.value;
  const mk = modelSel.value;
  if (mk) {
    const parts = mk.split('||');
    payload.model = { providerID: parts[0], id: parts[1] };
  }
  agentSel.disabled = true; modelSel.disabled = true;
  configHint.textContent = 'Applying\u2026';
  lastLocalConfigAt = Date.now();
  try {
    const r = await fetch('/api/session-config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await r.json();
    if (!data.ok) throw new Error(data.error || 'HTTP ' + r.status);
    rememberConfig(sid, { agent: agentSel.value, model: mk });
    configHint.textContent = 'Applied: ' + (data.applied.join(', ') || 'nothing changed');
    lastLocalConfigAt = Date.now();
  } catch (e) {
    configHint.textContent = 'Could not apply: ' + e.message;
    lastLocalConfigAt = 0;
  } finally {
    agentSel.disabled = false; modelSel.disabled = false;
  }
}

sessionSel.onchange = () => {
  try { localStorage.setItem('dictation-session', sessionSel.value); } catch (_) {}
  stopPolling();
  waitingReply = false;
  shownReplyID = '';
  reply.value = '';
  replyMeta.textContent = '';
  replyHint.textContent = 'Send a prompt, then this panel fills in with the answer.';
  refreshSession(true);
};
refreshSessions.onclick = async () => {
  if (await syncSessionList()) refreshSession(true);
};
agentSel.onchange = applyConfig;
modelSel.onchange = applyConfig;

// ---------------- reply polling ----------------
let pollTimer = null, waitStart = 0;

function stopPolling() {
  if (pollTimer) clearTimeout(pollTimer);
  pollTimer = null;
  stopWait.disabled = true;
}

function speak(text) {
  try {
    if (!text || !window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = /[\u0370-\u03FF]/.test(text) ? 'el-GR' : 'en-US';
    u.rate = 1;
    window.speechSynthesis.speak(u);
  } catch (_) {}
}

async function pollReply() {
  const sid = sessionSel.value;
  if (!sid) { stopPolling(); return; }
  const elapsed = Math.round((Date.now() - waitStart) / 1000);
  if (elapsed > 300) {
    stopPolling();
    waitingReply = false;
    replyHint.textContent = 'Gave up after 5 minutes. The agent may still be working in OpenCode.';
    return;
  }
  try {
    const r = await fetch('/api/reply?sessionID=' + encodeURIComponent(sid) +
      '&after=' + encodeURIComponent(baselineMsgID));
    const data = await r.json();
    if (!data.ok) throw new Error(data.error || 'HTTP ' + r.status);
    if (data.state === 'pending') {
      replyHint.textContent = 'Waiting for the agent\u2026 ' + elapsed + 's';
      pollTimer = setTimeout(pollReply, 1500);
      return;
    }
    baselineMsgID = data.messageID || baselineMsgID;
    shownReplyID = data.messageID || shownReplyID;
    stopPolling();
    waitingReply = false;
    replyMeta.textContent = '\u00b7 just now';
    if (data.state === 'error') {
      reply.value = data.text || '';
      replyHint.textContent = 'Agent stopped with error: ' + data.error;
      if (data.text && autoRead.checked) speak(data.text);
      return;
    }
    reply.value = data.text || '(empty reply)';
    replyHint.textContent = 'Reply received after ' + elapsed + 's.';
    if (autoRead.checked) speak(reply.value);
  } catch (e) {
    stopPolling();
    waitingReply = false;
    replyHint.textContent = 'Could not read reply: ' + e.message;
  }
}

function startPolling() {
  stopPolling();
  waitingReply = true;
  waitStart = Date.now();
  stopWait.disabled = false;
  replyHint.textContent = 'Waiting for the agent\u20260s';
  pollTimer = setTimeout(pollReply, 800);
}

stopWait.onclick = () => {
  stopPolling();
  waitingReply = false;
  replyHint.textContent = 'Stopped waiting. The agent may still be working in OpenCode.';
};

readReply.onclick = () => {
  if (!reply.value.trim()) { replyHint.textContent = 'No reply to read yet.'; return; }
  speak(reply.value);
};

copyReply.onclick = async () => {
  if (!reply.value.trim()) { replyHint.textContent = 'No reply to copy yet.'; return; }
  try {
    await navigator.clipboard.writeText(reply.value);
    replyHint.textContent = 'Reply copied.';
  } catch (_) {
    replyHint.textContent = 'Clipboard unavailable.';
  }
};

// ---------------- send ----------------
send.onclick = async () => {
  if (!field.value.trim()) { setStatus('Add a transcript first.', false); return; }
  const sid = sessionSel.value;
  if (!sid) { setStatus('Pick an OpenCode session first.', false); return; }
  send.disabled = true;
  setStatus('Sending to OpenCode session\u2026', false);
  try {
    try {
      const info = await fetch('/api/session-info?sessionID=' + encodeURIComponent(sid));
      const d = await info.json();
      if (d.ok) baselineMsgID = d.lastMessageID || baselineMsgID;
    } catch (_) {}
    const r = await fetch('/api/opencode', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionID: sid, text: field.value }),
    });
    const data = await r.json();
    if (!data.ok) throw new Error(data.error || 'HTTP ' + r.status);
    setStatus('Sent. Waiting for the reply\u2026', false);
    startPolling();
  } catch (e) {
    setStatus('Send failed: ' + e.message, false);
  } finally {
    send.disabled = false;
  }
};

if (!Recognizer) {
  toggle.disabled = true;
  setStatus('This browser does not expose speech recognition. Try Chrome or Edge, or paste a transcript here.', false);
}

// ---------------- boot ----------------
(async function boot() {
  if (await syncSessionList()) await refreshSession(true);
})();

// Keep the selected session's status fresh (cheap: one Django request).
setInterval(() => {
  if (!document.hidden) refreshSession(false);
}, 3000);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) refreshSession(false);
});
