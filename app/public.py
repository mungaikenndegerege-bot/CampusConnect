import hashlib
import os
import uuid as _uuid_mod
from flask import Blueprint, request, jsonify, current_app, send_from_directory, redirect
from werkzeug.utils import secure_filename
from datetime import datetime, timezone
from app import db
from app.models import (
    Post, Comment, MarketplaceItem, LostFoundItem, Announcement, Ad, Report,
    AdminSession, Institution, InstitutionCategory, InstitutionPost, FeaturePost,
    RoommateListing, LearningResource,
)
from app.ratelimit import check_rate_limit

public_bp = Blueprint('public_bp', __name__)

def allowed_file(filename):
    return '.' in filename and filename.rsplit('.', 1)[1].lower() in current_app.config['ALLOWED_EXTENSIONS']


@public_bp.route('/api/dashboard')
def get_dashboard():
    """Aggregated homepage dashboard data."""
    try:
        from app.models import Event, Opportunity
        # Recent community posts
        posts = Post.query.filter_by(deleted=False)\
            .order_by(Post.created_at.desc()).limit(5).all()
        # Recent marketplace
        market = MarketplaceItem.query.filter_by(deleted=False, sold=False)\
            .order_by(MarketplaceItem.created_at.desc()).limit(4).all()
        # Upcoming events
        events = []
        try:
            events = Event.query.filter_by(active=True)\
                .order_by(Event.starts_at.asc()).limit(3).all()
        except Exception:
            pass
        # Latest opportunities
        opps = []
        try:
            opps = Opportunity.query.filter_by(active=True)\
                .order_by(Opportunity.created_at.desc()).limit(3).all()
        except Exception:
            pass
        # Announcements (pinned first)
        anns = Announcement.query\
            .order_by(Announcement.pinned.desc(), Announcement.created_at.desc())\
            .limit(3).all()
        # Institution spotlight
        institutions = Institution.query.filter_by(active=True)\
            .order_by(Institution.name).limit(6).all()
        # Stats
        stats = {
            'total_posts': Post.query.filter_by(deleted=False).count(),
            'total_marketplace': MarketplaceItem.query.filter_by(deleted=False, sold=False).count(),
            'total_institutions': Institution.query.filter_by(active=True).count(),
        }

        def post_dict(p):
            return {'id': p.id, 'title': p.title, 'body': (p.body or '')[:160],
                    'poster_name': p.poster_name, 'topic': p.topic,
                    'created_at': p.created_at.isoformat(), 'section': 'community'}

        def market_dict(m):
            return {'id': m.id, 'title': m.title, 'description': (m.description or '')[:120],
                    'price': m.price, 'category': m.category,
                    'image_path': m.image_path, 'poster_name': m.poster_name,
                    'created_at': m.created_at.isoformat(), 'section': 'marketplace'}

        def event_dict(e):
            return {'id': e.id, 'title': e.title,
                    'description': (e.description or '')[:120],
                    'venue': e.venue, 'poster_name': e.poster_name,
                    'starts_at': e.starts_at.isoformat() if e.starts_at else None,
                    'poster_path': e.poster_path, 'section': 'events'}

        def opp_dict(o):
            return {'id': o.id, 'title': o.title,
                    'organization': o.organization,
                    'opportunity_type': o.opportunity_type,
                    'location': o.location,
                    'closes_at': o.closes_at.isoformat() if o.closes_at else None,
                    'section': 'opportunities'}

        def ann_dict(a):
            return {'id': a.id, 'title': a.title, 'body': (a.body or '')[:200],
                    'pinned': a.pinned, 'created_at': a.created_at.isoformat()}

        def inst_dict(i):
            return {'id': i.id, 'name': i.name,
                    'abbreviation': i.abbreviation,
                    'county': i.county,
                    'category': i.category.name if i.category else '',
                    'member_count': i.community.member_count if i.community else 0}

        return jsonify({
            'posts': [post_dict(p) for p in posts],
            'marketplace': [market_dict(m) for m in market],
            'events': [event_dict(e) for e in events],
            'opportunities': [opp_dict(o) for o in opps],
            'announcements': [ann_dict(a) for a in anns],
            'institutions': [inst_dict(i) for i in institutions],
            'stats': stats
        })
    except Exception as e:
        current_app.logger.error(f'Dashboard error: {e}')
        return jsonify({'posts': [], 'marketplace': [], 'events': [],
                        'opportunities': [], 'announcements': [],
                        'institutions': [], 'stats': {}})

def save_upload(file):
    if file and allowed_file(file.filename):
        filename = secure_filename(file.filename)
        import uuid
        ext = filename.rsplit('.', 1)[1].lower()
        filename = uuid.uuid4().hex + '.' + ext
        file.save(os.path.join(current_app.config['UPLOAD_FOLDER'], filename))
        return filename
    return None

def post_to_dict(p):
    return {'id': p.id, 'poster_name': p.poster_name, 'poster_contact': p.poster_contact,
            'title': p.title, 'body': p.body, 'topic': p.topic,
            'created_at': p.created_at.isoformat(), 'section': 'community',
            'comment_count': len(p.comments) if p.comments else 0,
            'impressions': p.impressions if p.impressions is not None else 0,
            'file_url': f'/api/uploads/{p.file_path}' if p.file_path else None,
            'file_type': p.file_type}

def market_to_dict(m):
    extra_images = []
    if hasattr(m, 'additional_images') and m.additional_images:
        extra_images = [img.image_path for img in sorted(m.additional_images, key=lambda x: x.sort_order)]
    return {'id': m.id, 'poster_name': m.poster_name, 'poster_contact': m.poster_contact,
            'title': m.title, 'description': m.description, 'price': m.price,
            'category': m.category, 'image_path': m.image_path,
            'additional_images': extra_images,
            'created_at': m.created_at.isoformat(), 'sold': m.sold, 'section': 'marketplace'}

def lf_to_dict(l):
    return {'id': l.id, 'poster_name': l.poster_name, 'poster_contact': l.poster_contact,
            'item_type': l.item_type, 'title': l.title, 'description': l.description,
            'location': l.location, 'created_at': l.created_at.isoformat(),
            'resolved': l.resolved, 'section': 'lostandfound'}

def ann_to_dict(a):
    return {'id': a.id, 'title': a.title, 'body': a.body,
            'created_at': a.created_at.isoformat(), 'pinned': a.pinned, 'section': 'announcement'}

def ad_to_dict(a):
    return {'id': a.id, 'title': a.title, 'body': a.body, 'image_path': a.image_path,
            'link_url': a.link_url, 'active': a.active, 'click_count': a.click_count,
            'created_at': a.created_at.isoformat(), 'type': 'ad'}

@public_bp.route('/api/feed')
def get_feed():
    posts = [post_to_dict(p) for p in Post.query.filter_by(deleted=False).order_by(Post.created_at.desc()).limit(20).all()]
    market = [market_to_dict(m) for m in MarketplaceItem.query.filter_by(deleted=False).order_by(MarketplaceItem.created_at.desc()).limit(20).all()]
    lf = [lf_to_dict(l) for l in LostFoundItem.query.filter_by(deleted=False).order_by(LostFoundItem.created_at.desc()).limit(20).all()]
    anns = [ann_to_dict(a) for a in Announcement.query.order_by(Announcement.created_at.desc()).limit(10).all()]
    combined = sorted(posts + market + lf + anns, key=lambda x: x['created_at'], reverse=True)[:50]
    return jsonify(combined)


@public_bp.route('/api/search')
def search():
    term = request.args.get('q', '').strip()
    if not term or len(term) > 100:
        return jsonify({'error': 'Enter a search term of 1-100 characters.'}), 400

    escaped_term = term.replace('%', '\\%').replace('_', '\\_')
    pattern = f'%{escaped_term}%'
    results = []

    def add_results(query, section, title_getter, body_getter, meta_getter=lambda item: ''):
        for item in query.limit(8).all():
            result = {
                'id': item.id,
                'section': section,
                'title': title_getter(item),
                'body': body_getter(item)[:220],
                'meta': meta_getter(item)
            }
            if section == 'features':
                result['kind'] = item.kind
            results.append(result)

    add_results(
        Post.query.filter(
            Post.deleted.is_(False),
            db.or_(Post.title.ilike(pattern, escape='\\'),
                   Post.body.ilike(pattern, escape='\\'),
                   Post.topic.ilike(pattern, escape='\\'))
        ).order_by(Post.created_at.desc()),
        'community', lambda item: item.title, lambda item: item.body,
        lambda item: f'Community · {item.topic or "General"}'
    )
    add_results(
        MarketplaceItem.query.filter(
            MarketplaceItem.deleted.is_(False),
            MarketplaceItem.sold.is_(False),
            db.or_(MarketplaceItem.title.ilike(pattern, escape='\\'),
                   MarketplaceItem.description.ilike(pattern, escape='\\'),
                   MarketplaceItem.category.ilike(pattern, escape='\\'))
        ).order_by(MarketplaceItem.created_at.desc()),
        'marketplace', lambda item: item.title, lambda item: item.description,
        lambda item: f'Marketplace · {item.category or "Other"}'
    )
    add_results(
        LostFoundItem.query.filter(
            LostFoundItem.deleted.is_(False),
            LostFoundItem.resolved.is_(False),
            db.or_(LostFoundItem.title.ilike(pattern, escape='\\'),
                   LostFoundItem.description.ilike(pattern, escape='\\'),
                   LostFoundItem.location.ilike(pattern, escape='\\'))
        ).order_by(LostFoundItem.created_at.desc()),
        'lostandfound', lambda item: item.title, lambda item: item.description,
        lambda item: f'{item.item_type.title()} · {item.location}'
    )
    add_results(
        Announcement.query.filter(
            db.or_(Announcement.title.ilike(pattern, escape='\\'),
                   Announcement.body.ilike(pattern, escape='\\'))
        ).order_by(Announcement.pinned.desc(), Announcement.created_at.desc()),
        'announcement', lambda item: item.title, lambda item: item.body,
        lambda item: 'Campus news'
    )
    add_results(
        Institution.query.join(
            InstitutionCategory, isouter=True
        ).filter(
            Institution.active.is_(True),
            db.or_(Institution.name.ilike(pattern, escape='\\'),
                   Institution.abbreviation.ilike(pattern, escape='\\'),
                   Institution.county.ilike(pattern, escape='\\'),
                   Institution.town.ilike(pattern, escape='\\'),
                   InstitutionCategory.name.ilike(pattern, escape='\\'))
        ).order_by(Institution.name),
        'institution', lambda item: item.name,
        lambda item: ' · '.join(value for value in (item.abbreviation, item.town, item.county) if value),
        lambda item: item.category.name if item.category else 'Institution'
    )

    # Institution community posts
    try:
        institution_posts = InstitutionPost.query.join(
            Institution, InstitutionPost.institution_id == Institution.id
        ).filter(
            InstitutionPost.deleted.is_(False),
            Institution.active.is_(True),
            db.or_(InstitutionPost.title.ilike(pattern, escape='\\'),
                   InstitutionPost.body.ilike(pattern, escape='\\'))
        ).order_by(InstitutionPost.created_at.desc()).limit(8).all()
        for post in institution_posts:
            results.append({
                'id': post.institution_id,
                'section': 'institution',
                'title': post.title,
                'body': post.body[:220],
                'meta': f'{post.institution.name} · Community discussion'
            })
    except Exception:
        pass

    # Feature posts (optional module)
    try:
        add_results(
            FeaturePost.query.filter(
                FeaturePost.active.is_(True),
                FeaturePost.kind != 'confessions',
                db.or_(FeaturePost.title.ilike(pattern, escape='\\'),
                       FeaturePost.body.ilike(pattern, escape='\\'),
                       FeaturePost.location.ilike(pattern, escape='\\'),
                       FeaturePost.category.ilike(pattern, escape='\\'))
            ).order_by(FeaturePost.created_at.desc()),
            'features', lambda item: item.title,
            lambda item: item.body,
            lambda item: item.kind.replace('_', ' ').title()
        )
    except Exception:
        pass

    return jsonify({'results': results[:48], 'query': term})


@public_bp.route('/api/posts', methods=['GET'])
def get_posts():
    page = request.args.get('page', 1, type=int)
    per_page = 10
    q = Post.query.filter_by(deleted=False).order_by(Post.created_at.desc())
    total = q.count()
    items = q.offset((page-1)*per_page).limit(per_page).all()
    return jsonify({'items': [post_to_dict(p) for p in items], 'total': total, 'page': page, 'pages': (total+per_page-1)//per_page})

@public_bp.route('/api/posts', methods=['POST'])
@check_rate_limit(5, 3600)
def create_post():
    import uuid as _uuid
    file_path = None
    file_type = None
    if request.files and 'attachment' in request.files:
        f = request.files['attachment']
        if f and f.filename:
            ext = f.filename.rsplit('.', 1)[-1].lower() if '.' in f.filename else ''
            image_exts = {'jpg', 'jpeg', 'png', 'webp', 'gif'}
            file_exts = {'pdf', 'doc', 'docx'}
            f.seek(0, 2)
            size = f.tell()
            f.seek(0)
            if ext in image_exts and size <= 5 * 1024 * 1024:
                filename = _uuid.uuid4().hex + '.' + ext
                f.save(os.path.join(current_app.config['UPLOAD_FOLDER'], filename))
                file_path = filename
                file_type = 'image'
            elif ext in file_exts and size <= 10 * 1024 * 1024:
                filename = _uuid.uuid4().hex + '.' + ext
                f.save(os.path.join(current_app.config['UPLOAD_FOLDER'], filename))
                file_path = filename
                file_type = 'file'
        d = request.form
    else:
        d = request.get_json() or {}
    if not d.get('poster_name') or not d.get('title') or not d.get('body'):
        return jsonify({'error': 'Missing required fields'}), 400
    title = d['title']
    body_text = d['body']

    # AI moderation check (non-blocking — never prevent posting on AI failure)
    flagged = False
    flag_reason = None
    try:
        import requests as _req, os as _os
        _gemini_key = _os.environ.get('GEMINI_API_KEY', '')
        if _gemini_key:
            _mod_resp = _req.post(
                f'https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key={_gemini_key}',
                json={'contents': [{'role': 'user', 'parts': [{'text': (
                    'You are a content moderator for a Kenyan student community. '
                    'Analyze this post and respond with ONLY a JSON object: '
                    '{"safe": true/false, "reason": "short reason if unsafe or null"}. '
                    f'Title: {title}. Body: {body_text}'
                )}]}]},
                timeout=8,
            )
            if _mod_resp.status_code == 200:
                import json as _json, re as _re
                _raw = _mod_resp.json()['candidates'][0]['content']['parts'][0]['text']
                _match = _re.search(r'\{.*\}', _raw, _re.DOTALL)
                if _match:
                    _verdict = _json.loads(_match.group())
                    if not _verdict.get('safe', True):
                        flagged = True
                        flag_reason = _verdict.get('reason', 'AI flagged')
    except Exception:
        pass  # Never block posting due to AI failure

    p = Post(poster_name=d['poster_name'], poster_contact=d.get('poster_contact', ''),
             title=title, body=body_text, topic=d.get('topic', 'General'),
             file_path=file_path, file_type=file_type,
             flagged=flagged, flag_reason=flag_reason)
    db.session.add(p)
    db.session.commit()
    return jsonify(post_to_dict(p)), 201

@public_bp.route('/api/posts/<int:pid>/comments', methods=['GET'])
def get_comments(pid):
    post = Post.query.get_or_404(pid)
    return jsonify([{'id': c.id, 'poster_name': c.poster_name, 'body': c.body, 'created_at': c.created_at.isoformat()} for c in post.comments])

@public_bp.route('/api/posts/<int:pid>/impression', methods=['POST'])
def record_impression(pid):
    """Bump impression counter for a post. Fire-and-forget from client."""
    p = Post.query.filter_by(id=pid, deleted=False).first()
    if p:
        try:
            p.impressions = (p.impressions or 0) + 1
            db.session.commit()
        except Exception:
            db.session.rollback()
    return jsonify({'ok': True})

@public_bp.route('/api/trending')
def get_trending():
    """Return up to 6 posts with the most impressions from the last 7 days."""
    from datetime import timedelta
    cutoff = datetime.utcnow() - timedelta(days=7)
    posts = (Post.query
             .filter(Post.deleted == False, Post.created_at >= cutoff)
             .order_by(Post.impressions.desc(), Post.created_at.desc())
             .limit(6)
             .all())
    # Fall back to recent posts if nobody has impressions yet
    if not posts or all((p.impressions or 0) == 0 for p in posts):
        posts = (Post.query
                 .filter_by(deleted=False)
                 .order_by(Post.created_at.desc())
                 .limit(6)
                 .all())
    return jsonify([{
        'id': p.id,
        'title': p.title,
        'topic': p.topic or 'General',
        'poster_name': p.poster_name,
        'impressions': p.impressions or 0,
        'comment_count': len(p.comments) if p.comments else 0,
        'created_at': p.created_at.isoformat(),
    } for p in posts])

@public_bp.route('/api/posts/<int:pid>/comments', methods=['POST'])
def add_comment(pid):
    Post.query.get_or_404(pid)
    d = request.get_json()
    if not d or not d.get('poster_name') or not d.get('body'):
        return jsonify({'error': 'Missing fields'}), 400
    c = Comment(post_id=pid, poster_name=d['poster_name'], body=d['body'])
    db.session.add(c); db.session.commit()
    return jsonify({'id': c.id}), 201

@public_bp.route('/api/marketplace', methods=['GET'])
def get_marketplace():
    page = request.args.get('page', 1, type=int)
    per_page = 10
    q = MarketplaceItem.query.filter_by(deleted=False, sold=False).order_by(MarketplaceItem.created_at.desc())
    total = q.count()
    items = q.offset((page-1)*per_page).limit(per_page).all()
    return jsonify({'items': [market_to_dict(m) for m in items], 'total': total, 'page': page, 'pages': (total+per_page-1)//per_page})

@public_bp.route('/api/marketplace', methods=['POST'])
@check_rate_limit(3, 3600)
def create_marketplace():
    from app.models import MarketplaceImage
    image_path = None
    if 'image' in request.files:
        image_path = save_upload(request.files['image'])
    d = request.form if request.form else request.get_json() or {}
    if not d.get('poster_name') or not d.get('title') or not d.get('description') or not d.get('poster_contact'):
        return jsonify({'error': 'Missing required fields'}), 400
    m = MarketplaceItem(poster_name=d['poster_name'], poster_contact=d['poster_contact'],
                        title=d['title'], description=d['description'],
                        price=d.get('price',''), category=d.get('category','Other'),
                        image_path=image_path)
    db.session.add(m)
    db.session.flush()
    # Handle additional images image2, image3, image4
    for slot_idx, slot_name in enumerate(['image2', 'image3', 'image4'], start=1):
        extra_file = request.files.get(slot_name)
        if extra_file and extra_file.filename:
            extra_path = save_upload(extra_file)
            if extra_path:
                extra_img = MarketplaceImage(item_id=m.id, image_path=extra_path, sort_order=slot_idx)
                db.session.add(extra_img)
    db.session.commit()
    return jsonify(market_to_dict(m)), 201

@public_bp.route('/api/lostandfound', methods=['GET'])
def get_lostandfound():
    page = request.args.get('page', 1, type=int)
    per_page = 10
    q = LostFoundItem.query.filter_by(deleted=False, resolved=False).order_by(LostFoundItem.created_at.desc())
    total = q.count()
    items = q.offset((page-1)*per_page).limit(per_page).all()
    return jsonify({'items': [lf_to_dict(l) for l in items], 'total': total, 'page': page, 'pages': (total+per_page-1)//per_page})

@public_bp.route('/api/lostandfound', methods=['POST'])
@check_rate_limit(5, 3600)
def create_lostandfound():
    d = request.get_json()
    if not d or not d.get('poster_name') or not d.get('title') or not d.get('description') or not d.get('location') or not d.get('poster_contact') or not d.get('item_type'):
        return jsonify({'error': 'Missing required fields'}), 400
    l = LostFoundItem(poster_name=d['poster_name'], poster_contact=d['poster_contact'],
                      item_type=d['item_type'], title=d['title'], description=d['description'],
                      location=d['location'])
    db.session.add(l); db.session.commit()
    return jsonify(lf_to_dict(l)), 201

@public_bp.route('/api/posts/<int:pid>', methods=['PUT'])
def update_post(pid):
    post = Post.query.get_or_404(pid)
    d = request.get_json()
    if not d or not d.get('poster_name'):
        return jsonify({'error': 'Missing poster_name'}), 400
    if post.poster_name.strip().lower() != d['poster_name'].strip().lower():
        return jsonify({'error': 'Name does not match the original poster'}), 403
    post.title = d.get('title', post.title)
    post.body = d.get('body', post.body)
    post.topic = d.get('topic', post.topic)
    db.session.commit()
    return jsonify(post_to_dict(post))

@public_bp.route('/api/marketplace/<int:mid>', methods=['PUT'])
def update_marketplace(mid):
    item = MarketplaceItem.query.get_or_404(mid)
    d = request.get_json()
    if not d or not d.get('poster_name'):
        return jsonify({'error': 'Missing poster_name'}), 400
    if item.poster_name.strip().lower() != d['poster_name'].strip().lower():
        return jsonify({'error': 'Name does not match the original poster'}), 403
    item.title = d.get('title', item.title)
    item.description = d.get('description', item.description)
    item.price = d.get('price', item.price)
    item.category = d.get('category', item.category)
    db.session.commit()
    return jsonify(market_to_dict(item))

@public_bp.route('/api/lostandfound/<int:lid>', methods=['PUT'])
def update_lostandfound(lid):
    item = LostFoundItem.query.get_or_404(lid)
    d = request.get_json()
    if not d or not d.get('poster_name'):
        return jsonify({'error': 'Missing poster_name'}), 400
    if item.poster_name.strip().lower() != d['poster_name'].strip().lower():
        return jsonify({'error': 'Name does not match the original poster'}), 403
    item.title = d.get('title', item.title)
    item.description = d.get('description', item.description)
    item.location = d.get('location', item.location)
    item.item_type = d.get('item_type', item.item_type)
    db.session.commit()
    return jsonify(lf_to_dict(item))

@public_bp.route('/api/announcements', methods=['POST'])
def create_announcement():
    from datetime import timedelta
    token = request.headers.get('X-Admin-Token', '')
    if not token or not token.startswith('v2_'):
        return jsonify({'error': 'Only admins can post announcements.'}), 403
    cutoff = datetime.utcnow() - timedelta(hours=24)
    session = AdminSession.query.filter_by(token=token).filter(
        AdminSession.created_at >= cutoff
    ).first()
    if not session:
        return jsonify({'error': 'Only admins can post announcements.'}), 403
    d = request.get_json() or {}
    if not d.get('title') or not d.get('body'):
        return jsonify({'error': 'title and body are required'}), 400
    a = Announcement(title=d['title'], body=d['body'], pinned=bool(d.get('pinned', False)))
    db.session.add(a)
    db.session.commit()
    return jsonify(ann_to_dict(a)), 201

@public_bp.route('/api/announcements')
def get_announcements():
    items = Announcement.query.order_by(Announcement.pinned.desc(), Announcement.created_at.desc()).all()
    return jsonify([ann_to_dict(a) for a in items])

@public_bp.route('/api/ads/active')
def get_active_ads():
    from datetime import date as _date
    from app.models import Advertisement, AdCampaign
    today = _date.today()
    # Legacy Ad records — unchanged
    legacy = []
    for a in Ad.query.filter_by(active=True).order_by(Ad.created_at.desc()).all():
        d = ad_to_dict(a)
        d['ad_type'] = 'legacy'
        legacy.append(d)
    # Campaign Advertisement records
    active_adverts = (
        Advertisement.query
        .join(AdCampaign, Advertisement.campaign_id == AdCampaign.id)
        .filter(
            Advertisement.status == 'active',
            AdCampaign.start_date <= today,
            AdCampaign.end_date >= today
        )
        .all()
    )
    campaign_ads = []
    for a in active_adverts:
        campaign_ads.append({
            'id': a.id,
            'title': a.title,
            'body': a.body or '',
            'image_path': a.image_path,
            'link_url': a.link_url or '',
            'active': True,
            'click_count': 0,
            'created_at': a.created_at.isoformat(),
            'type': 'ad',
            'ad_type': 'campaign',
        })
    return jsonify(legacy + campaign_ads)

@public_bp.route('/api/ads/<int:aid>/click', methods=['POST'])
def click_ad(aid):
    ad = Ad.query.get_or_404(aid)
    ad.click_count += 1
    db.session.commit()
    return jsonify({'ok': True})

@public_bp.route('/api/uploads/<filename>')
def serve_upload(filename):
    return send_from_directory(
        current_app.config['UPLOAD_FOLDER'],
        filename,
        as_attachment=request.args.get('download') == '1',
    )

@public_bp.route('/api/report', methods=['POST'])
@check_rate_limit(10, 3600)
def create_report():
    d = request.get_json()
    if not d or not d.get('content_type') or not d.get('content_id') or not d.get('reason'):
        return jsonify({'error': 'Missing fields'}), 400
    if d['content_type'] not in ('post', 'marketplace', 'lostandfound'):
        return jsonify({'error': 'Invalid content_type'}), 400
    report = Report(
        content_type=d['content_type'],
        content_id=int(d['content_id']),
        reason=d['reason'],
        reporter_ip=request.remote_addr
    )
    db.session.add(report)
    db.session.commit()
    return jsonify({'ok': True}), 201


# ---------------------------------------------------------------------------
# Roommate Finder
# ---------------------------------------------------------------------------

def _roommate_owner_token():
    """Generate a short owner token and return (plain, hashed)."""
    import secrets as _secrets
    plain = _secrets.token_urlsafe(24)
    hashed = hashlib.sha256(plain.encode()).hexdigest()
    return plain, hashed


@public_bp.route('/api/roommates', methods=['GET'])
def list_roommates():
    page = request.args.get('page', 1, type=int)
    per_page = 12
    q = RoommateListing.query.filter_by(active=True)
    location = request.args.get('location', '').strip()
    gender_pref = request.args.get('gender_preference', '').strip()
    if location:
        q = q.filter(RoommateListing.location.ilike(f'%{location}%'))
    if gender_pref and gender_pref != 'Any':
        q = q.filter(RoommateListing.gender_preference == gender_pref)
    total = q.count()
    items = q.order_by(RoommateListing.created_at.desc()).offset((page - 1) * per_page).limit(per_page).all()
    return jsonify({
        'items': [i.to_dict() for i in items],
        'total': total,
        'page': page,
        'pages': (total + per_page - 1) // per_page,
    })


@public_bp.route('/api/roommates', methods=['POST'])
@check_rate_limit(3, 3600)
def create_roommate():
    d = request.get_json(silent=True) or {}
    required = ('poster_name', 'poster_contact', 'location', 'description')
    for field in required:
        if not d.get(field):
            return jsonify({'error': f'{field} is required.'}), 400
    plain_token, hashed_token = _roommate_owner_token()
    listing = RoommateListing(
        poster_name=str(d['poster_name'])[:100],
        poster_contact=str(d['poster_contact'])[:100],
        institution=str(d.get('institution', ''))[:200] or None,
        location=str(d['location'])[:200],
        budget_min=int(d.get('budget_min') or 0),
        budget_max=int(d.get('budget_max') or 0),
        description=str(d['description']),
        gender_preference=str(d.get('gender_preference', 'Any'))[:20],
        move_in_date=str(d.get('move_in_date', ''))[:50] or None,
        owner_token_hash=hashed_token,
    )
    db.session.add(listing)
    db.session.commit()
    result = listing.to_dict()
    result['owner_token'] = plain_token
    return jsonify(result), 201


@public_bp.route('/api/roommates/<int:rid>', methods=['PUT'])
def update_roommate(rid):
    listing = RoommateListing.query.get_or_404(rid)
    token = request.headers.get('X-Owner-Token', '')
    hashed = hashlib.sha256(token.encode()).hexdigest() if token else ''
    if not token or listing.owner_token_hash != hashed:
        return jsonify({'error': 'Forbidden'}), 403
    d = request.get_json(silent=True) or {}
    if 'location' in d:
        listing.location = str(d['location'])[:200]
    if 'description' in d:
        listing.description = str(d['description'])
    if 'budget_min' in d:
        listing.budget_min = int(d['budget_min'] or 0)
    if 'budget_max' in d:
        listing.budget_max = int(d['budget_max'] or 0)
    if 'gender_preference' in d:
        listing.gender_preference = str(d['gender_preference'])[:20]
    if 'move_in_date' in d:
        listing.move_in_date = str(d['move_in_date'])[:50] or None
    if 'active' in d:
        listing.active = bool(d['active'])
    db.session.commit()
    return jsonify(listing.to_dict())


@public_bp.route('/api/roommates/<int:rid>', methods=['DELETE'])
def delete_roommate(rid):
    listing = RoommateListing.query.get_or_404(rid)
    token = request.headers.get('X-Owner-Token', '')
    hashed = hashlib.sha256(token.encode()).hexdigest() if token else ''
    if not token or listing.owner_token_hash != hashed:
        return jsonify({'error': 'Forbidden'}), 403
    listing.active = False
    db.session.commit()
    return jsonify({'ok': True})


# ---------------------------------------------------------------------------
# Learning Hub
# ---------------------------------------------------------------------------

LEARN_ALLOWED_EXTS = {'pdf', 'doc', 'docx', 'jpg', 'jpeg', 'png'}
LEARN_MAX_SIZE = 20 * 1024 * 1024  # 20 MB
VALID_RESOURCE_TYPES = {'notes', 'past_paper', 'textbook', 'other'}


def _learn_owner_token():
    import secrets as _secrets
    plain = _secrets.token_urlsafe(24)
    hashed = hashlib.sha256(plain.encode()).hexdigest()
    return plain, hashed


@public_bp.route('/api/learn', methods=['GET'])
def list_learn():
    page = request.args.get('page', 1, type=int)
    per_page = 12
    q = LearningResource.query.filter_by(active=True)
    subject = request.args.get('subject', '').strip()
    resource_type = request.args.get('resource_type', '').strip()
    search = request.args.get('q', '').strip()
    if subject:
        q = q.filter(LearningResource.subject.ilike(f'%{subject}%'))
    if resource_type and resource_type in VALID_RESOURCE_TYPES:
        q = q.filter(LearningResource.resource_type == resource_type)
    if search:
        pattern = f'%{search}%'
        q = q.filter(db.or_(
            LearningResource.title.ilike(pattern),
            LearningResource.description.ilike(pattern),
            LearningResource.subject.ilike(pattern),
        ))
    total = q.count()
    items = q.order_by(LearningResource.created_at.desc()).offset((page - 1) * per_page).limit(per_page).all()
    return jsonify({
        'items': [i.to_dict() for i in items],
        'total': total,
        'page': page,
        'pages': (total + per_page - 1) // per_page,
    })


@public_bp.route('/api/learn', methods=['POST'])
@check_rate_limit(5, 3600)
def upload_learn():
    if 'file' not in request.files or not request.files['file'].filename:
        return jsonify({'error': 'A file is required.'}), 400
    f = request.files['file']
    ext = f.filename.rsplit('.', 1)[-1].lower() if '.' in f.filename else ''
    if ext not in LEARN_ALLOWED_EXTS:
        return jsonify({'error': f'File type not allowed. Use: {", ".join(LEARN_ALLOWED_EXTS)}'}), 400
    f.seek(0, 2)
    size = f.tell()
    f.seek(0)
    if size > LEARN_MAX_SIZE:
        return jsonify({'error': 'File too large (max 20 MB).'}), 400

    d = request.form
    required = ('title', 'subject', 'resource_type', 'uploader_name')
    for field in required:
        if not d.get(field):
            return jsonify({'error': f'{field} is required.'}), 400
    if d['resource_type'] not in VALID_RESOURCE_TYPES:
        return jsonify({'error': f'resource_type must be one of: {", ".join(VALID_RESOURCE_TYPES)}'}), 400

    filename = _uuid_mod.uuid4().hex + '.' + ext
    f.save(os.path.join(current_app.config['UPLOAD_FOLDER'], filename))

    if ext in ('jpg', 'jpeg', 'png'):
        file_type = 'image'
    else:
        file_type = ext  # pdf / doc / docx

    plain_token, hashed_token = _learn_owner_token()
    resource = LearningResource(
        title=str(d['title'])[:200],
        description=str(d.get('description', ''))[:2000] or None,
        subject=str(d['subject'])[:100],
        resource_type=str(d['resource_type'])[:30],
        institution_name=str(d.get('institution_name', ''))[:200] or None,
        file_path=filename,
        file_type=file_type,
        uploader_name=str(d['uploader_name'])[:100],
        uploader_contact=str(d.get('uploader_contact', ''))[:100] or None,
        owner_token_hash=hashed_token,
    )
    db.session.add(resource)
    db.session.commit()
    result = resource.to_dict()
    result['owner_token'] = plain_token
    return jsonify(result), 201


@public_bp.route('/api/learn/<int:rid>/download', methods=['GET'])
def download_learn(rid):
    resource = LearningResource.query.get_or_404(rid)
    if not resource.active:
        return jsonify({'error': 'Not found.'}), 404
    resource.download_count += 1
    db.session.commit()
    return redirect(f'/api/uploads/{resource.file_path}', code=302)


@public_bp.route('/api/learn/<int:rid>', methods=['DELETE'])
def delete_learn(rid):
    resource = LearningResource.query.get_or_404(rid)
    token = request.headers.get('X-Owner-Token', '')
    hashed = hashlib.sha256(token.encode()).hexdigest() if token else ''
    if not token or resource.owner_token_hash != hashed:
        return jsonify({'error': 'Forbidden'}), 403
    resource.active = False
    db.session.commit()
    return jsonify({'ok': True})


# ---------------------------------------------------------------------------
# Contact Message
# ---------------------------------------------------------------------------

@public_bp.route('/api/contact', methods=['POST'])
@check_rate_limit(3, 3600)
def submit_contact():
    from app.models import ContactMessage
    d = request.get_json(silent=True) or {}
    name = (d.get('name') or '').strip()
    email = (d.get('email') or '').strip()
    message = (d.get('message') or '').strip()
    if not name or not email or not message:
        return jsonify({'error': 'Name, email, and message are required.'}), 400
    contact = ContactMessage(name=name[:100], email=email[:200], message=message)
    db.session.add(contact)
    db.session.commit()
    return jsonify({'ok': True, 'message': 'Thank you for contacting us!'}), 201


# ---------------------------------------------------------------------------
# Polls
# ---------------------------------------------------------------------------

@public_bp.route('/api/polls', methods=['GET'])
def list_polls():
    from app.models import Poll, PollOption
    polls = Poll.query.filter_by(active=True).order_by(Poll.created_at.desc()).limit(50).all()
    result = []
    for poll in polls:
        total_votes = sum(opt.vote_count for opt in poll.options)
        result.append({
            'id': poll.id,
            'question': poll.question,
            'created_by': poll.created_by,
            'active': poll.active,
            'ends_at': poll.ends_at.isoformat() + 'Z' if poll.ends_at else None,
            'created_at': poll.created_at.isoformat(),
            'total_votes': total_votes,
            'options': [{
                'id': opt.id,
                'text': opt.text,
                'vote_count': opt.vote_count,
            } for opt in poll.options],
        })
    return jsonify({'polls': result})


@public_bp.route('/api/polls', methods=['POST'])
@check_rate_limit(3, 3600)
def create_poll():
    from app.models import Poll, PollOption
    d = request.get_json(silent=True) or {}
    question = (d.get('question') or '').strip()
    created_by = (d.get('created_by') or '').strip()
    options_data = d.get('options', [])
    if not question or not created_by:
        return jsonify({'error': 'Question and creator name are required.'}), 400
    if not isinstance(options_data, list) or len(options_data) < 2:
        return jsonify({'error': 'At least 2 options are required.'}), 400
    ends_at_str = d.get('ends_at')
    ends_at = None
    if ends_at_str:
        try:
            ends_at = datetime.fromisoformat(ends_at_str.replace('Z', '+00:00'))
            if ends_at.tzinfo:
                ends_at = ends_at.astimezone(timezone.utc).replace(tzinfo=None)
        except:
            pass
    poll = Poll(question=question[:300], created_by=created_by[:100], ends_at=ends_at)
    db.session.add(poll)
    db.session.flush()
    for idx, opt_text in enumerate(options_data[:10]):
        text = str(opt_text).strip()[:200]
        if text:
            option = PollOption(poll_id=poll.id, text=text, vote_count=0)
            db.session.add(option)
    db.session.commit()
    return jsonify({'id': poll.id, 'question': poll.question}), 201


@public_bp.route('/api/polls/<int:poll_id>', methods=['GET'])
def get_poll(poll_id):
    from app.models import Poll, PollOption
    poll = Poll.query.filter_by(id=poll_id, active=True).first_or_404()
    total_votes = sum(opt.vote_count for opt in poll.options)
    return jsonify({
        'id': poll.id,
        'question': poll.question,
        'created_by': poll.created_by,
        'active': poll.active,
        'ends_at': poll.ends_at.isoformat() + 'Z' if poll.ends_at else None,
        'created_at': poll.created_at.isoformat(),
        'total_votes': total_votes,
        'options': [{
            'id': opt.id,
            'text': opt.text,
            'vote_count': opt.vote_count,
        } for opt in poll.options],
    })


@public_bp.route('/api/polls/<int:poll_id>/vote', methods=['POST'])
def vote_poll(poll_id):
    from app.models import Poll, PollOption, PollVote
    poll = Poll.query.filter_by(id=poll_id, active=True).first_or_404()
    if poll.ends_at and poll.ends_at < datetime.utcnow():
        return jsonify({'error': 'This poll has ended.'}), 400
    d = request.get_json(silent=True) or {}
    try:
        option_id = int(d.get('option_id'))
    except (TypeError, ValueError):
        return jsonify({'error': 'option_id must be an integer.'}), 400
    option = PollOption.query.filter_by(id=option_id, poll_id=poll_id).first()
    if not option:
        return jsonify({'error': 'Invalid option.'}), 404
    # Voter hash from IP
    voter_ip = request.remote_addr or 'unknown'
    voter_hash = hashlib.sha256(f'{poll_id}:{voter_ip}'.encode()).hexdigest()
    existing_vote = PollVote.query.filter_by(poll_id=poll_id, voter_hash=voter_hash).first()
    if existing_vote:
        return jsonify({'error': 'You have already voted on this poll.'}), 409
    vote = PollVote(poll_id=poll_id, option_id=option_id, voter_hash=voter_hash)
    option.vote_count += 1
    db.session.add(vote)
    db.session.commit()
    return jsonify({'ok': True, 'option_id': option_id, 'vote_count': option.vote_count})

