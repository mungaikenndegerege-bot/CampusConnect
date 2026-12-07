import os
import json
import re
import requests
from flask import Blueprint, request, jsonify
from app.ratelimit import check_rate_limit

ai_bp = Blueprint('ai_bp', __name__)

OPENAI_URL = 'https://api.openai.com/v1/chat/completions'
OPENAI_MODEL = 'gpt-4o-mini'   # cheap, fast, excellent quality

SYSTEM_PROMPT = (
    'You are a helpful study assistant for Kenyan university and college students '
    'on CampusConnect. Help with academic questions, explain concepts, assist with '
    'assignments, and provide study tips. Be concise, friendly and encouraging. '
    'Focus on Kenyan curriculum and context where relevant. '
    'Never generate harmful, explicit or inappropriate content.'
)


def _get_key():
    """Return the OpenAI API key from environment, or None."""
    return os.environ.get('OPENAI_API_KEY', '').strip() or None


def _call_openai(messages, timeout=15, max_tokens=800):
    """Call OpenAI Chat Completions. Returns (text, error_str)."""
    key = _get_key()
    if not key:
        return None, 'missing_key'
    resp = requests.post(
        OPENAI_URL,
        headers={
            'Authorization': f'Bearer {key}',
            'Content-Type': 'application/json',
        },
        json={
            'model': OPENAI_MODEL,
            'messages': messages,
            'max_tokens': max_tokens,
            'temperature': 0.7,
        },
        timeout=timeout,
    )
    resp.raise_for_status()
    return resp.json()['choices'][0]['message']['content'], None


# ── CHAT ────────────────────────────────────────────────────────────────

@ai_bp.route('/api/ai/chat', methods=['POST'])
@check_rate_limit(10, 3600)
def ai_chat():
    if not _get_key():
        return jsonify({
            'reply': 'AI assistant is not configured yet. Please contact the admin.',
            'error': True,
        })

    body = request.get_json(silent=True) or {}
    message = str(body.get('message', '')).strip()
    if not message:
        return jsonify({'reply': 'Please send a message.', 'error': True})

    raw_history = body.get('history', [])
    if not isinstance(raw_history, list):
        raw_history = []

    # Build OpenAI messages array
    messages = [{'role': 'system', 'content': SYSTEM_PROMPT}]
    for entry in raw_history[-10:]:
        role = entry.get('role', 'user')
        if role not in ('user', 'assistant'):
            role = 'user'
        messages.append({'role': role, 'content': str(entry.get('content', ''))})
    messages.append({'role': 'user', 'content': message})

    try:
        text, err = _call_openai(messages, timeout=20, max_tokens=800)
        if err:
            return jsonify({
                'reply': 'AI assistant is not configured yet. Please contact the admin.',
                'error': True,
            })
        return jsonify({'reply': text, 'error': False})
    except Exception as e:
        # Check if it's a credits/billing error
        err_str = str(e).lower()
        if '429' in err_str or 'credit' in err_str or 'billing' in err_str or 'quota' in err_str:
            return jsonify({
                'reply': 'The AI assistant is temporarily unavailable. Please try again later.',
                'error': True,
            })
        return jsonify({
            'reply': 'Sorry, I could not process your request right now. Please try again later.',
            'error': True,
        })


# ── POLISH ───────────────────────────────────────────────────────────────

@ai_bp.route('/api/ai/polish', methods=['POST'])
@check_rate_limit(5, 3600)
def ai_polish():
    body = request.get_json(silent=True) or {}
    text = str(body.get('text', '')).strip()

    if not _get_key() or not text:
        return jsonify({'improved': text, 'error': True})

    messages = [
        {'role': 'system', 'content': (
            'You are a writing assistant for a student community platform. '
            'Improve the given student post to make it clearer, more engaging '
            'and well-structured. Keep the original meaning and voice. '
            'Return ONLY the improved text, no explanations, no preamble.'
        )},
        {'role': 'user', 'content': text},
    ]

    try:
        improved, err = _call_openai(messages, timeout=15, max_tokens=600)
        if err or not improved:
            return jsonify({'improved': text, 'error': True})
        return jsonify({'improved': improved.strip(), 'error': False})
    except Exception:
        return jsonify({'improved': text, 'error': True})


# ── MODERATE ─────────────────────────────────────────────────────────────

@ai_bp.route('/api/ai/moderate', methods=['POST'])
def ai_moderate():
    """Internal moderation. NEVER blocks a post on AI failure."""
    if not _get_key():
        return jsonify({'safe': True, 'reason': None})

    body = request.get_json(silent=True) or {}
    text  = str(body.get('text',  ''))[:2000]
    title = str(body.get('title', ''))[:200]

    messages = [
        {'role': 'system', 'content': (
            'You are a content moderator for a Kenyan student community platform. '
            'Respond with ONLY a valid JSON object — no markdown, no code fences — '
            'with exactly two fields: "safe" (boolean) and "reason" '
            '(string of max 20 words explaining why if not safe, otherwise null).'
        )},
        {'role': 'user', 'content': f'Title: {title}\nBody: {text}'},
    ]

    try:
        raw, err = _call_openai(messages, timeout=8, max_tokens=80)
        if err or not raw:
            return jsonify({'safe': True, 'reason': None})
        match = re.search(r'\{.*?\}', raw, re.DOTALL)
        if not match:
            return jsonify({'safe': True, 'reason': None})
        verdict = json.loads(match.group())
        return jsonify({
            'safe': bool(verdict.get('safe', True)),
            'reason': verdict.get('reason') or None,
        })
    except Exception:
        return jsonify({'safe': True, 'reason': None})
