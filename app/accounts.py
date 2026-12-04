import secrets
import re
import hashlib
from datetime import datetime, timedelta
from flask import Blueprint, request, jsonify
from werkzeug.security import generate_password_hash, check_password_hash
from sqlalchemy.exc import IntegrityError
from app import db
from app.models import Account, AccountSession, Institution, PasswordResetToken
from app.ratelimit import check_rate_limit

accounts_bp = Blueprint('accounts_bp', __name__)

EMAIL_RE = re.compile(r'^[^@\s]+@[^@\s]+\.[^@\s]+$')
SESSION_DAYS = 30

def _get_account(token):
    if not token:
        return None
    cutoff = datetime.utcnow() - timedelta(days=SESSION_DAYS)
    s = AccountSession.query.filter(
        AccountSession.token == token,
        AccountSession.created_at >= cutoff
    ).first()
    return s.account if s else None

def account_to_dict(a):
    return {'id': a.id, 'name': a.name, 'email': a.email,
            'bio': a.bio, 'institution_id': a.institution_id,
            'institution_name': a.institution.name if a.institution else None,
            'created_at': a.created_at.isoformat()}

@accounts_bp.route('/api/accounts/register', methods=['POST'])
@check_rate_limit(3, 3600)
def register():
    d = request.get_json(silent=True)
    if not isinstance(d, dict):
        return jsonify({'error': 'A JSON object is required.'}), 400
    name = d.get('name')
    email = d.get('email')
    password = d.get('password')
    if not isinstance(email, str) or not isinstance(password, str):
        return jsonify({'error': 'Email and password must be text.'}), 400
    email = email.strip().lower()
    # Make name optional, default to email prefix
    if not name or not isinstance(name, str) or not name.strip():
        name = email.split('@')[0] if '@' in email else 'User'
    else:
        name = name.strip()
    if len(name) < 2 or len(name) > 100:
        return jsonify({'error': 'Name must be 2-100 characters'}), 400
    if len(email) > 200 or not EMAIL_RE.match(email):
        return jsonify({'error': 'Invalid email address'}), 400
    if len(password) < 8 or len(password) > 128:
        return jsonify({'error': 'Password must be at least 8 characters'}), 400
    if Account.query.filter_by(email=email).first():
        return jsonify({'error': 'Email already registered'}), 409
    account = Account(
        name=name,
        email=email,
        password_hash=generate_password_hash(password)
    )
    token = secrets.token_urlsafe(32)
    db.session.add(account)
    try:
        db.session.flush()
        db.session.add(AccountSession(account_id=account.id, token=token))
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        return jsonify({'error': 'Email already registered'}), 409
    return jsonify({'token': token, 'account': account_to_dict(account)}), 201

@accounts_bp.route('/api/accounts/login', methods=['POST'])
@check_rate_limit(10, 900)
def login():
    d = request.get_json(silent=True)
    if not isinstance(d, dict):
        return jsonify({'error': 'A JSON object is required.'}), 400
    email = d.get('email')
    password = d.get('password')
    if not isinstance(email, str) or not isinstance(password, str):
        return jsonify({'error': 'Email and password must be text.'}), 400
    email = email.strip().lower()
    account = Account.query.filter_by(email=email, active=True).first()
    if not account or not check_password_hash(account.password_hash, password):
        return jsonify({'error': 'Invalid email or password'}), 401
    token = secrets.token_urlsafe(32)
    session = AccountSession(account_id=account.id, token=token)
    db.session.add(session)
    db.session.commit()
    return jsonify({'token': token, 'account': account_to_dict(account)})

@accounts_bp.route('/api/accounts/me', methods=['GET'])
def get_me():
    account = _get_account(request.headers.get('X-Account-Token'))
    if not account or not account.active:
        return jsonify({'error': 'Unauthorized'}), 401
    return jsonify(account_to_dict(account))

@accounts_bp.route('/api/accounts/me', methods=['PUT'])
def update_me():
    account = _get_account(request.headers.get('X-Account-Token'))
    if not account or not account.active:
        return jsonify({'error': 'Unauthorized'}), 401
    d = request.get_json(silent=True)
    if not isinstance(d, dict):
        return jsonify({'error': 'A JSON object is required.'}), 400
    if 'name' in d:
        name = d['name'].strip() if isinstance(d['name'], str) else ''
        if len(name) < 2 or len(name) > 100:
            return jsonify({'error': 'Name must be 2-100 characters'}), 400
        account.name = name
    if 'bio' in d:
        if not isinstance(d['bio'], str) or len(d['bio']) > 2000:
            return jsonify({'error': 'Bio must be text of at most 2000 characters'}), 400
        account.bio = d['bio']
    if 'institution_id' in d:
        try:
            institution_id = int(d['institution_id']) if d['institution_id'] is not None else None
        except (TypeError, ValueError):
            return jsonify({'error': 'institution_id must be an integer or null'}), 400
        if institution_id is not None and not Institution.query.filter_by(
                id=institution_id, active=True).first():
            return jsonify({'error': 'Institution not found'}), 404
        account.institution_id = institution_id
    db.session.commit()
    return jsonify(account_to_dict(account))

@accounts_bp.route('/api/accounts/logout', methods=['POST'])
def logout():
    token = request.headers.get('X-Account-Token')
    if token:
        AccountSession.query.filter_by(token=token).delete()
        db.session.commit()
    return jsonify({'ok': True})


@accounts_bp.route('/api/accounts/search', methods=['GET'])
def search_accounts():
    token = request.headers.get('X-Account-Token')
    account = _get_account(token)
    if not account or not account.active:
        return jsonify({'error': 'Unauthorized'}), 401
    q = request.args.get('q', '').strip()
    if not q or len(q) > 100:
        return jsonify([])
    pattern = f'%{q}%'
    results = Account.query.filter(
        Account.active.is_(True),
        Account.id != account.id,
        db.or_(
            Account.name.ilike(pattern),
            Account.email.ilike(pattern),
        )
    ).limit(10).all()
    return jsonify([
        {
            'id': a.id,
            'name': a.name,
            'bio': a.bio,
            'institution_name': a.institution.name if a.institution else None,
        }
        for a in results
    ])


@accounts_bp.route('/api/accounts/reset-request', methods=['POST'])
@check_rate_limit(3, 3600)
def reset_request():
    d = request.get_json(silent=True)
    if not isinstance(d, dict):
        return jsonify({'error': 'A JSON object is required.'}), 400
    email = d.get('email', '').strip().lower()
    if not email:
        return jsonify({'error': 'Email is required.'}), 400
    account = Account.query.filter_by(email=email, active=True).first()
    if not account:
        # Don't reveal whether the account exists
        return jsonify({'message': 'If that email is registered, a reset token has been generated. Copy this token and keep it safe.', 'token': None}), 200
    plain_token = secrets.token_urlsafe(32)
    reset = PasswordResetToken(
        account_id=account.id,
        token=plain_token,
    )
    db.session.add(reset)
    db.session.commit()
    return jsonify({
        'token': plain_token,
        'message': 'Copy this token and keep it safe. It expires in 1 hour.',
    }), 200


@accounts_bp.route('/api/accounts/reset-confirm', methods=['POST'])
def reset_confirm():
    d = request.get_json(silent=True)
    if not isinstance(d, dict):
        return jsonify({'error': 'A JSON object is required.'}), 400
    email = d.get('email', '').strip().lower()
    token_val = d.get('token', '').strip()
    new_password = d.get('new_password', '')
    if not email or not token_val or not new_password:
        return jsonify({'error': 'email, token, and new_password are required.'}), 400
    if len(new_password) < 8 or len(new_password) > 128:
        return jsonify({'error': 'Password must be 8-128 characters.'}), 400
    account = Account.query.filter_by(email=email, active=True).first()
    if not account:
        return jsonify({'error': 'Invalid email or token.'}), 400
    cutoff = datetime.utcnow() - timedelta(hours=1)
    reset = PasswordResetToken.query.filter(
        PasswordResetToken.account_id == account.id,
        PasswordResetToken.token == token_val,
        PasswordResetToken.used.is_(False),
        PasswordResetToken.created_at >= cutoff,
    ).first()
    if not reset:
        return jsonify({'error': 'Invalid or expired token.'}), 400
    account.password_hash = generate_password_hash(new_password)
    reset.used = True
    db.session.commit()
    return jsonify({'ok': True, 'message': 'Password has been reset. You can now log in.'})
