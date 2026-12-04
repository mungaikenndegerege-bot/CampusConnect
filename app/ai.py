import os
import json
import re
import requests
from flask import Blueprint, request, jsonify
from app.ratelimit import check_rate_limit

ai_bp = Blueprint('ai_bp', __name__)

GEMINI_URL = (
    'https://generativelanguage.googleapis.com/v1beta/models/'
    'gemini-1.5-flash:generateContent'
)

SYSTEM_PROMPT = (
    'You are a helpful study assistant for Kenyan university and college students on CampusConnect. '
    'Help with academic questions, explain concepts, assist with assignments, and provide study tips. '
    'Be concise, friendly and encouraging. Focus on Kenyan curriculum and context where relevant. '
    'Never generate harmful, explicit or inappropriate content.'
)


def _call_gemini(contents, timeout=15):
    """Call the Gemini API. Returns response text or raises an exception."""
    api_key = os.environ.get('GEMINI_API_KEY', '')
    if not api_key:
        return None, 'missing_key'
    resp = requests.post(
        GEMINI_URL,
        params={'key': api_key},
        json={'contents': contents},
        timeout=timeout,
    )
    resp.raise_for_status()
    data = resp.json()
    text = data['candidates'][0]['content']['parts'][0]['text']
    return text, None


@ai_bp.route('/api/ai/chat', methods=['POST'])
@check_rate_limit(10, 3600)
def ai_chat():
    api_key = os.environ.get('GEMINI_API_KEY', '')
    if not api_key:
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
    history = raw_history[-10:]

    # Build contents array: system prompt as first user turn, then history, then current message
    contents = [
        {'role': 'user', 'parts': [{'text': SYSTEM_PROMPT}]},
        {'role': 'model', 'parts': [{'text': 'Understood! I am ready to help Kenyan students with their studies.'}]},
    ]
    for entry in history:
        role = entry.get('role', 'user')
        content_text = str(entry.get('content', ''))
        gemini_role = 'model' if role == 'assistant' else 'user'
        contents.append({'role': gemini_role, 'parts': [{'text': content_text}]})
    contents.append({'role': 'user', 'parts': [{'text': message}]})

    try:
        text, err = _call_gemini(contents, timeout=15)
        if err:
            return jsonify({
                'reply': 'AI assistant is not configured yet. Please contact the admin.',
                'error': True,
            })
        return jsonify({'reply': text, 'error': False})
    except Exception:
        return jsonify({
            'reply': 'Sorry, I could not process your request right now. Please try again later.',
            'error': True,
        })


@ai_bp.route('/api/ai/polish', methods=['POST'])
@check_rate_limit(5, 3600)
def ai_polish():
    api_key = os.environ.get('GEMINI_API_KEY', '')
    body = request.get_json(silent=True) or {}
    text = str(body.get('text', '')).strip()

    if not api_key:
        return jsonify({'improved': text, 'error': True})

    if not text:
        return jsonify({'improved': text, 'error': True})

    prompt = (
        'You are a writing assistant for a student community platform. '
        'Improve this student post to make it clearer, more engaging and well-structured. '
        'Keep the original meaning and voice. Return ONLY the improved text, no explanations. '
        f'Original post: {text}'
    )
    contents = [{'role': 'user', 'parts': [{'text': prompt}]}]

    try:
        improved, err = _call_gemini(contents, timeout=15)
        if err or not improved:
            return jsonify({'improved': text, 'error': True})
        return jsonify({'improved': improved, 'error': False})
    except Exception:
        return jsonify({'improved': text, 'error': True})


@ai_bp.route('/api/ai/moderate', methods=['POST'])
def ai_moderate():
    """Internal moderation endpoint. Never blocks a post on AI failure."""
    api_key = os.environ.get('GEMINI_API_KEY', '')
    if not api_key:
        return jsonify({'safe': True, 'reason': None})

    body = request.get_json(silent=True) or {}
    text = str(body.get('text', ''))
    title = str(body.get('title', ''))

    prompt = (
        'You are a content moderator for a Kenyan student community. '
        'Analyze this post and respond with ONLY a JSON object with two fields: '
        'safe (boolean) and reason (string, max 20 words, only if not safe). '
        f'Post title: {title}. Post body: {text}'
    )
    contents = [{'role': 'user', 'parts': [{'text': prompt}]}]

    try:
        raw, err = _call_gemini(contents, timeout=8)
        if err or not raw:
            return jsonify({'safe': True, 'reason': None})
        match = re.search(r'\{.*\}', raw, re.DOTALL)
        if not match:
            return jsonify({'safe': True, 'reason': None})
        verdict = json.loads(match.group())
        return jsonify({
            'safe': bool(verdict.get('safe', True)),
            'reason': verdict.get('reason') or None,
        })
    except Exception:
        return jsonify({'safe': True, 'reason': None})
