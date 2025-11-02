const elMessages = document.getElementById('messages');
const elComposer = document.getElementById('composer');
const elInput = document.getElementById('input');
const elSend = document.getElementById('send');

const state = {
  messages: [],
  typing: false,
  onSend: null
};

function uid() {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

function createAvatar(role) {
  const a = document.createElement('div');
  a.className = 'avatar';
  a.textContent = role === 'user' ? 'You' : 'AI';
  return a;
}

function createBubble(content) {
  const b = document.createElement('div');
  b.className = 'bubble';
  b.textContent = content;
  return b;
}

function createMeta(text) {
  const m = document.createElement('div');
  m.className = 'meta';
  m.textContent = text;
  return m;
}

function renderMessage(msg) {
  const row = document.createElement('div');
  row.className = `msg ${msg.role}` + (msg.pending ? ' pending' : '');
  row.dataset.id = msg.id;

  const avatar = createAvatar(msg.role);
  const bubble = createBubble(msg.content);
  row.appendChild(avatar);
  row.appendChild(bubble);

  if (msg.meta) row.appendChild(createMeta(msg.meta));

  elMessages.appendChild(row);
  elMessages.scrollTop = elMessages.scrollHeight;
}

function addMessage(role, content, meta, pending) {
  const message = { id: uid(), role, content, meta: meta || '', pending: !!pending };
  state.messages.push(message);
  renderMessage(message);
  return message.id;
}

function setMessageContent(id, content, meta, pending) {
  const row = elMessages.querySelector(`[data-id="${id}"]`);
  if (!row) return;
  const bubble = row.querySelector('.bubble');
  bubble.textContent = content;
  const metaEl = row.querySelector('.meta');
  if (meta) {
    if (metaEl) metaEl.textContent = meta; else row.appendChild(createMeta(meta));
  }
  row.classList.toggle('pending', !!pending);
}

function setTyping(typing) {
  state.typing = typing;
  let row = elMessages.querySelector('.msg.assistant.typing-row');
  if (typing && !row) {
    row = document.createElement('div');
    row.className = 'msg assistant typing-row';
    const avatar = createAvatar('assistant');
    const bubble = document.createElement('div');
    bubble.className = 'bubble';
    const dots = document.createElement('span');
    dots.className = 'typing';
    dots.innerHTML = '<span class="dot"></span><span class="dot"></span><span class="dot"></span>';
    bubble.appendChild(dots);
    row.appendChild(avatar);
    row.appendChild(bubble);
    elMessages.appendChild(row);
    elMessages.scrollTop = elMessages.scrollHeight;
  }
  if (!typing && row) {
    row.remove();
  }
}

elComposer.addEventListener('submit', (e) => {
  e.preventDefault();
  const text = elInput.value.trim();
  if (!text) return;

  elSend.disabled = true;
  addMessage('user', text);
  elInput.value = '';
  elInput.style.height = 'auto';

  const placeholderId = addMessage('assistant', 'Waiting for response…', 'Pending', true);

  if (typeof state.onSend === 'function') {
    try { state.onSend({ text, placeholderId }); } catch {}
  }

  setTimeout(() => { elSend.disabled = false; }, 100);
});

elInput.addEventListener('input', () => {
  elInput.style.height = 'auto';
  elInput.style.height = Math.min(elInput.scrollHeight, 180) + 'px';
});

window.Chat = {
  sendUserMessage(text) {
    const t = (text || '').trim();
    if (!t) return null;
    addMessage('user', t);
    const id = addMessage('assistant', 'Waiting for response…', 'Pending', true);
    return id;
  },
  setAssistantResponse(id, text) {
    setMessageContent(id, text || '', '');
    setMessageContent(id, text || '', '', false);
  },
  addAssistantMessage(text) {
    return addMessage('assistant', text || '');
  },
  setTyping,
  clear() {
    state.messages = [];
    elMessages.innerHTML = '';
  },
  onSend(handler) {
    state.onSend = handler;
  }
};

// Default AI integration (Gemini) if an API key is present.
// This keeps your ability to override via Chat.onSend.
(function initGeminiIntegration() {
  const API_KEY = window.GEMINI_API_KEY;
  let MODEL = window.GEMINI_MODEL || 'gemini-1.5-flash-001';
  if (!API_KEY) return;

  const baseUrls = [
    'https://generativelanguage.googleapis.com/v1',
    'https://generativelanguage.googleapis.com/v1beta'
  ];

  async function listModels() {
    for (const base of baseUrls) {
      try {
        const res = await fetch(`${base}/models`, {
          headers: { 'x-goog-api-key': API_KEY }
        });
        if (!res.ok) continue;
        const data = await res.json();
        const models = (data.models || []).filter(m => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'));
        if (models.length) return models;
      } catch {}
    }
    return [];
  }

  function stripPrefix(name) {
    return (name || '').replace(/^models\//, '');
  }

  async function resolveModel() {
    const preferred = [
      'gemini-1.5-flash-001',
      'gemini-1.5-flash-latest',
      'gemini-1.5-flash',
      'gemini-1.0-pro-001',
      'gemini-1.0-pro'
    ];
    const available = await listModels();
    const names = available.map(m => stripPrefix(m.name));
    for (const p of preferred) {
      if (names.includes(p)) return p;
    }
    return names[0] || MODEL;
  }

  window.Chat.onSend(async ({ text, placeholderId }) => {
    window.Chat.setTyping(true);
    try {
      // Ensure we have a valid model
      MODEL = await resolveModel();
      const endpoints = baseUrls.map(base => `${base}/models/${MODEL}:generateContent`);

      const body = {
        contents: [{ role: 'user', parts: [{ text }]}]
      };
      let data = null;
      let lastErr = null;
      for (let i = 0; i < endpoints.length; i++) {
        try {
          const res = await fetch(endpoints[i], {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': API_KEY
            },
            body: JSON.stringify(body)
          });
          if (!res.ok) {
            const details = await res.text().catch(() => '');
            throw new Error(`HTTP ${res.status}: ${details}`);
          }
          data = await res.json();
          break; // success
        } catch (err) {
          lastErr = err;
        }
      }
      if (!data) throw lastErr || new Error('No response');
      let reply = '';
      try {
        const cand = (data.candidates && data.candidates[0]) || {};
        const parts = (cand.content && cand.content.parts) || [];
        reply = parts.map(p => p.text || '').join('\n').trim();
      } catch {}
      if (!reply) reply = 'No response received.';
      window.Chat.setAssistantResponse(placeholderId, reply);
    } catch (err) {
      window.Chat.setAssistantResponse(placeholderId, `Error: ${err.message}`);
    } finally {
      window.Chat.setTyping(false);
    }
  });
})();