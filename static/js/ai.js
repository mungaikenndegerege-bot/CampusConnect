'use strict';
const aiHistory = [];

function initAI() {
  const toggleBtn = document.getElementById('ai-toggle-btn');
  const closeBtn = document.getElementById('ai-close-btn');
  const panel = document.getElementById('ai-chat-panel');
  const input = document.getElementById('ai-input');
  const sendBtn = document.getElementById('ai-send-btn');

  if (!toggleBtn) return;

  toggleBtn.addEventListener('click', () => {
    const open = panel.style.display !== 'none';
    panel.style.display = open ? 'none' : 'flex';
    if (!open) input.focus();
  });
  closeBtn.addEventListener('click', () => { panel.style.display = 'none'; });
  sendBtn.addEventListener('click', sendAIMessage);
  input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendAIMessage(); } });
}

async function sendAIMessage() {
  const input = document.getElementById('ai-input');
  const msg = input.value.trim();
  if (!msg) return;
  input.value = '';
  appendAIMessage('user', msg);
  aiHistory.push({role: 'user', content: msg});
  const typingId = appendAITyping();
  try {
    const res = await fetch('/api/ai/chat', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({message: msg, history: aiHistory.slice(-8)})
    });
    const data = await res.json();
    removeTyping(typingId);
    const reply = data.reply || 'Sorry, I could not respond.';
    appendAIMessage('assistant', reply);
    aiHistory.push({role: 'assistant', content: reply});
  } catch(e) {
    removeTyping(typingId);
    appendAIMessage('assistant', 'Connection error. Please try again.');
  }
}

function appendAIMessage(role, text) {
  const msgs = document.getElementById('ai-messages');
  const div = document.createElement('div');
  div.className = `ai-message ai-${role}`;
  const p = document.createElement('p');
  p.textContent = text;
  div.appendChild(p);
  msgs.appendChild(div);
  msgs.scrollTop = msgs.scrollHeight;
}

function appendAITyping() {
  const msgs = document.getElementById('ai-messages');
  const div = document.createElement('div');
  div.className = 'ai-message ai-assistant ai-typing';
  div.innerHTML = '<span class="typing-dot"></span><span class="typing-dot"></span><span class="typing-dot"></span>';
  const id = 'typing-' + Date.now();
  div.id = id;
  msgs.appendChild(div);
  msgs.scrollTop = msgs.scrollHeight;
  return id;
}

function removeTyping(id) {
  const el = document.getElementById(id);
  if (el) el.remove();
}

document.addEventListener('DOMContentLoaded', initAI);
