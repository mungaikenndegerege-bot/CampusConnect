// State
const state = { section: 'feed', ads: [], adIndex: 0 };

// API helper
async function api(method, path, body, isFormData) {
  const opts = { method, headers: {} };
  if (body && !isFormData) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  } else if (body && isFormData) {
    opts.body = body;
  }
  const token = localStorage.getItem('cc_admin_token');
  if (token) opts.headers['X-Admin-Token'] = token;
  const res = await fetch(path, opts);
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw { status: res.status, data };
  }
  return res.json();
}

// Helpers
function timeAgo(dateStr) {
  const diff = (Date.now() - new Date(dateStr.endsWith('Z') ? dateStr : dateStr + 'Z')) / 1000;
  if (diff < 60) return 'just now';
  if (diff < 3600) return Math.floor(diff / 60) + 'm ago';
  if (diff < 86400) return Math.floor(diff / 3600) + 'h ago';
  return Math.floor(diff / 86400) + 'd ago';
}

function avatarLetter(name) { return (name || '?')[0].toUpperCase(); }

function escHtml(s) {
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function showToast(msg, type) {
  const t = document.createElement('div');
  t.className = 'toast ' + (type || '');
  t.textContent = msg;
  document.getElementById('toast-container').appendChild(t);
  setTimeout(() => t.remove(), 3200);
}

function openModal(html) {
  document.getElementById('modal-body').innerHTML = html;
  document.getElementById('modal-overlay').classList.add('open');
}

function closeModal() {
  document.getElementById('modal-overlay').classList.remove('open');
  document.getElementById('modal-body').innerHTML = '';
}

function openInfoModal(type) {
  const content = {
    about: `<h2>About Campusly</h2><p>Campusly is Kenya's premier student platform, bringing together campus communities, marketplace, events, and opportunities all in one place. We make campus life easy and connected.</p>`,
    privacy: `<h2>Privacy Policy</h2><p>Your privacy matters. We collect minimal data to provide our services. We do not sell your information to third parties. Contact information you share in posts is visible to other users.</p>`,
    terms: `<h2>Terms of Service</h2><p>By using Campusly, you agree to post respectful content, refrain from spam, and follow community guidelines. We reserve the right to remove content that violates these terms.</p>`,
    faq: `<h2>Frequently Asked Questions</h2><p><strong>How do I post?</strong> Click the "Post" button in the section you're viewing.</p><p><strong>Is it free?</strong> Yes, Campusly is free for students.</p><p><strong>How do I contact a seller?</strong> Use the contact info shown on each listing.</p>`,
    contact: `<h2>Contact Us</h2><p>Have questions or feedback? Reach out to us:</p><p>📞 <a href="tel:0723432205">0723432205</a></p><p>💬 <a href="https://wa.me/254723432205" target="_blank">WhatsApp</a></p><div style="margin-top:16px"><input id="contact-name" placeholder="Your Name" class="form-input" style="margin-bottom:8px"><input id="contact-email" placeholder="Your Email" class="form-input" style="margin-bottom:8px"><textarea id="contact-message" placeholder="Your Message" class="form-input" rows="4" style="margin-bottom:8px"></textarea><button class="btn-primary" onclick="submitContactForm()">Send Message</button></div>`,
  };
  openModal(content[type] || '<p>Content not found.</p>');
}

async function submitContactForm() {
  const name = document.getElementById('contact-name').value.trim();
  const email = document.getElementById('contact-email').value.trim();
  const message = document.getElementById('contact-message').value.trim();
  if (!name || !email || !message) {
    showToast('All fields are required.', 'error');
    return;
  }
  try {
    await api('POST', '/api/contact', { name, email, message });
    closeModal();
    showToast('Message sent! We\'ll get back to you soon.', 'success');
  } catch(e) {
    showToast('Could not send message. Please try again.', 'error');
  }
}

function injectAds(items) {
  if (!state.ads.length) return items;
  const result = [];
  items.forEach((item, i) => {
    result.push(item);
    if ((i + 1) % 5 === 0) {
      const ad = state.ads[state.adIndex % state.ads.length];
      state.adIndex++;
      result.push({ ...ad, type: 'ad' });
    }
  });
  return result;
}

function renderAdBanner(ad) {
  return `<div class="ad-banner">
    <div class="ad-label">Sponsored</div>
    ${ad.image_path ? `<img class="ad-image" src="/api/uploads/${escHtml(ad.image_path)}" alt="">` : ''}
    <div class="ad-title">${escHtml(ad.title)}</div>
    <div class="ad-body">${escHtml(ad.body)}</div>
    ${ad.link_url ? `<a class="ad-link" href="${escHtml(ad.link_url)}" target="_blank" rel="noopener" onclick="fetch('/api/ads/${ad.id}/click',{method:'POST'})">Learn More</a>` : ''}
  </div>`;
}

function navigate(section) {
  state.section = section;

  // Mobile bottom nav active state
  document.querySelectorAll('#bottom-nav button[data-section]').forEach(b =>
    b.classList.toggle('active', b.dataset.section === section)
  );

  // Sidebar active state
  document.querySelectorAll('#sidebar .sidebar-nav-item').forEach(b =>
    b.classList.toggle('active', b.dataset.section === section)
  );

  const fab = document.getElementById('fab-btn');
  const fabLabels = { community: '\u270f\ufe0f Post', marketplace: '+ List Item', lostandfound: '+ Report' };
  if (fabLabels[section]) {
    fab.textContent = fabLabels[section];
    fab.style.display = 'flex';
    fab.onclick = () => openPostForm(section);
  } else {
    fab.style.display = 'none';
  }

  // Hide/show hero + shortcuts only on feed section
  const heroWrap = document.getElementById('hero-banner-wrap');
  const shortcutsWrap = document.getElementById('shortcuts-wrap');
  const trendingWrap = document.getElementById('trending-wrap');
  if (heroWrap) heroWrap.style.display = section === 'feed' ? '' : 'none';
  if (shortcutsWrap) shortcutsWrap.style.display = section === 'feed' ? '' : 'none';
  if (trendingWrap) trendingWrap.style.display = section === 'feed' ? '' : 'none';

  const renders = {
    feed: renderHomeDashboard,
    community: renderCommunity,
    marketplace: renderMarketplace,
    lostandfound: renderLostFound,
    announcements: renderAnnouncements,
    institutions: renderInstitutions,
    features: renderFeatureHub,
    messages: renderMessages,
    roommates: renderRoommates,
    learning: renderLearning,
    events: renderEvents,
    opportunities: renderOpportunities,
    profile: () => { if (typeof showMyProfile === 'function') showMyProfile(); }
  };
  if (renders[section]) renders[section]();
}

async function searchPlatform() {
  const input = document.getElementById('platform-search-input');
  const query = input.value.trim();
  if (!query) {
    input.focus();
    showToast('Enter something to search for.', 'error');
    return;
  }

  openModal('<div class="spinner" role="status" aria-label="Searching"></div>');
  try {
    const data = await api('GET', '/api/search?q=' + encodeURIComponent(query));
    const results = data.results || [];
    const content = results.length
      ? `<div class="search-results">${results.map((result, index) => `
          <button class="search-result" type="button" data-result-index="${index}">
            <span class="search-result-title">${escHtml(result.title)}</span>
            <span class="search-result-meta">${escHtml(result.meta)}</span>
            ${result.body ? `<span class="search-result-body">${escHtml(result.body)}</span>` : ''}
          </button>`).join('')}</div>`
      : '<div class="empty-state"><div class="empty-icon" aria-hidden="true">⌕</div><p>No matches yet. Try another search.</p></div>';
    openModal(`
      <section class="search-modal" aria-labelledby="search-results-title">
        <p class="welcome-eyebrow">CAMPUSLY SEARCH</p>
        <h2 id="search-results-title">Results for “${escHtml(query)}”</h2>
        <p class="search-summary">${results.length} ${results.length === 1 ? 'result' : 'results'} across posts, listings, news, and institutions.</p>
        ${content}
      </section>`);

    document.querySelectorAll('.search-result').forEach(button => {
      button.addEventListener('click', () => {
        const result = results[Number(button.dataset.resultIndex)];
        closeModal();
        if (result.section === 'institution') {
          openInstitutionCommunity(result.id);
        } else if (result.section === 'features') {
          renderFeatureKind(result.kind);
        } else {
          openDetailModal(result.id, result.section);
        }
      });
    });
  } catch (error) {
    openModal('<div class="empty-state"><p>Search could not be completed. Please try again.</p></div>');
  }
}

function openPostForm(section) {
  if (section === 'community') openCommunityForm();
  else if (section === 'marketplace') openMarketplaceForm();
  else if (section === 'lostandfound') openLostFoundForm();
}

function applyTheme(mode) {
  const isDark = mode === 'dark' ||
    (mode === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = isDark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]').content = isDark ? '#0e1222' : '#f6f5fb';
}

function initializeThemeControl() {
  const themeSelect = document.getElementById('theme-select');
  const savedTheme = localStorage.getItem('cc_theme');
  const initialTheme = ['light', 'dark', 'system'].includes(savedTheme) ? savedTheme : 'system';

  themeSelect.value = initialTheme;
  applyTheme(initialTheme);
  themeSelect.addEventListener('change', () => {
    const mode = themeSelect.value;
    localStorage.setItem('cc_theme', mode);
    applyTheme(mode);
  });
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (themeSelect.value === 'system') applyTheme('system');
  });
}

function showOpeningConfetti() {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const container = document.getElementById('opening-confetti');
  const words = ['Campus', 'Connect', 'Feed', 'Market', 'Community', 'News'];
  const colors = ['#a78bfa', '#f472b6', '#fbbf24', '#34d399', '#60a5fa', '#fb7185'];

  for (let index = 0; index < 24; index += 1) {
    const piece = document.createElement('span');
    const isWord = index < words.length;
    piece.className = isWord ? 'confetti-piece confetti-word' : 'confetti-piece';
    piece.textContent = isWord ? words[index] : '';
    piece.style.left = `${Math.random() * 94 + 3}%`;
    piece.style.setProperty('--confetti-color', colors[Math.floor(Math.random() * colors.length)]);
    piece.style.setProperty('--confetti-delay', `${Math.random() * 180}ms`);
    piece.style.setProperty('--confetti-duration', `${1600 + Math.random() * 900}ms`);
    piece.style.setProperty('--confetti-drift', `${Math.round(Math.random() * 180 - 90)}px`);
    piece.style.setProperty('--confetti-spin', `${Math.round(Math.random() * 720 - 360)}deg`);
    piece.addEventListener('animationend', () => piece.remove(), { once: true });
    container.appendChild(piece);
  }
}

// ── Homepage: logo + buttons only (mobile) / feed (desktop) ─────────
function renderHomeDashboard() {
  const mc = document.getElementById('main-content');
  if (!mc) return;

  // On desktop (≥900 px) the sidebar handles navigation — just render the feed
  if (window.innerWidth >= 900) {
    const hw = document.getElementById('hero-banner-wrap');
    const sw = document.getElementById('shortcuts-wrap');
    const tw = document.getElementById('trending-wrap');
    if (hw) hw.style.display = '';
    if (sw) sw.style.display = '';
    if (tw) tw.style.display = '';
    if (typeof renderFeed === 'function') renderFeed();
    return;
  }

  // Mobile: hide hero/shortcuts (they're above main-content) and show button grid
  const hw = document.getElementById('hero-banner-wrap');
  const sw = document.getElementById('shortcuts-wrap');
  if (hw) hw.style.display = 'none';
  if (sw) sw.style.display = 'none';

  const buttons = [
    { icon: '💬', label: 'Community',    section: 'community' },
    { icon: '🛒', label: 'Marketplace',  section: 'marketplace' },
    { icon: '🔍', label: 'Lost & Found', section: 'lostandfound' },
    { icon: '📰', label: 'News',         section: 'announcements' },
    { icon: '🎭', label: 'Events',       section: 'events' },
    { icon: '📚', label: 'Learn',        section: 'learning' },
    { icon: '🏫', label: 'Institutions', section: 'institutions' },
    { icon: '💼', label: 'Jobs',         section: 'opportunities' },
    { icon: '🏠', label: 'Rooms',        section: 'roommates' },
    { icon: '✉️',  label: 'Messages',    section: 'messages' },
    { icon: '🤖', label: 'Ask AI',       action: 'ai' },
    { icon: '📢', label: 'Notices',      section: 'announcements' },
  ];

  const btns = buttons.map(b => {
    const click = b.action === 'ai'
      ? `document.getElementById('ai-toggle-btn')?.click()`
      : `navigate('${b.section}')`;
    return `<button class="home-btn" onclick="${click}">
      <span class="home-btn-icon">${b.icon}</span>
      <span class="home-btn-label">${b.label}</span>
    </button>`;
  }).join('');

  mc.innerHTML = `
    <div class="home-screen">
      <div class="home-logo-wrap">
        <img src="/static/icons/icon-192.png" alt="Campusly" class="home-logo-img">
        <div>
          <div class="home-brand">Campusly</div>
          <div class="home-tagline">Kila Kitu Made Easy</div>
        </div>
      </div>
      <div class="home-btn-grid">${btns}</div>
    </div>`;
}

// ── Hero banner HTML ──────────────────────────────────────────────────
function renderHeroBanner() {
  const wrap = document.getElementById('hero-banner-wrap');
  if (!wrap) return;
  const inst = (() => { try { return JSON.parse(localStorage.getItem('cc_my_institution') || '{}'); } catch(e) { return {}; } })();
  const instBadge = inst.name ? `<span class="hero-inst-badge">🏫 ${escHtml(inst.abbreviation || inst.name)}</span>` : '';
  wrap.innerHTML = `
    <div class="hero-banner">
      <div class="hero-content">
        ${instBadge}
        <h1 class="hero-title">Your campus.<br><span class="hero-accent">Your world.</span></h1>
        <div class="hero-actions">
          <button class="hero-cta" onclick="navigate('community')">Get started</button>
        </div>
      </div>
    </div>`;
}

// ── Icon grid (icons only, minimal labels) ───────────────────────────
function renderShortcuts() {
  const wrap = document.getElementById('shortcuts-wrap');
  if (!wrap) return;
  const items = [
    { icon: '💬', label: 'Community',    section: 'community' },
    { icon: '🛒', label: 'Market',       section: 'marketplace' },
    { icon: '🔍', label: 'Lost & Found', section: 'lostandfound' },
    { icon: '📰', label: 'News',         section: 'announcements' },
    { icon: '🎭', label: 'Events',       section: 'events' },
    { icon: '📚', label: 'Learn',        section: 'learning' },
    { icon: '🏫', label: 'Campuses',     section: 'institutions' },
    { icon: '💼', label: 'Jobs',         section: 'opportunities' },
    { icon: '🏠', label: 'Rooms',        section: 'roommates' },
    { icon: '✉️',  label: 'Messages',    section: 'messages' },
    { icon: '🤖', label: 'AI',           action: 'ai' },
    { icon: '📢', label: 'Notices',      section: 'announcements' },
  ];
  const tiles = items.map(it => {
    const click = it.action === 'ai'
      ? `document.getElementById('ai-toggle-btn')?.click()`
      : `navigate('${it.section}')`;
    return `<button class="icon-tile" onclick="${click}" title="${it.label}">
      <span class="icon-tile-emoji">${it.icon}</span>
      <span class="icon-tile-label">${it.label}</span>
    </button>`;
  }).join('');
  wrap.innerHTML = `<div class="icon-grid">${tiles}</div>`;
  // Load trending posts below the icon grid
  if (typeof renderTrendingStrip === 'function') renderTrendingStrip();
}
// ── (category card code removed, replaced by icon grid above) ──────────

// Prevent pill clicks from toggling parent card
document.addEventListener('click', e => {
  if (e.target.classList.contains('feature-pill')) {
    e.stopPropagation();
  }
});

// ── Right column loaders ──────────────────────────────────────────────
async function loadRightColumn() {
  // Events
  try {
    const data = await api('GET', '/api/events?per_page=3');
    const items = (data.items || []).slice(0, 3);
    const el = document.getElementById('right-events');
    if (!el) return;
    if (!items.length) {
      el.innerHTML = '<p style="font-size:0.82rem;color:var(--text-muted);text-align:center;padding:12px">No upcoming events.</p>';
    } else {
      el.innerHTML = items.map(ev => {
        const d = new Date(ev.starts_at);
        const month = d.toLocaleString('en', { month: 'short' });
        const day = d.getDate();
        return `<div class="event-item">
          <div class="event-date-box">
            <div class="event-date-month">${month}</div>
            <div class="event-date-day">${day}</div>
          </div>
          <div class="event-info">
            <div class="event-title">${escHtml(ev.title)}</div>
            <div class="event-venue">📍 ${escHtml(ev.venue || 'TBA')}</div>
          </div>
        </div>`;
      }).join('');
    }
  } catch(e) {
    const el = document.getElementById('right-events');
    if (el) el.innerHTML = '<p style="font-size:0.82rem;color:var(--text-muted);text-align:center;padding:12px">Could not load events.</p>';
  }

  // Communities / institutions
  try {
    const data = await api('GET', '/api/institutions/popular');
    const items = (Array.isArray(data) ? data : (data.institutions || data.items || [])).slice(0, 5);
    const el = document.getElementById('right-communities');
    if (!el) return;
    if (!items.length) {
      el.innerHTML = '<p style="font-size:0.82rem;color:var(--text-muted);text-align:center;padding:12px">No communities yet.</p>';
    } else {
      el.innerHTML = items.map(inst => `
        <div class="community-item">
          <div class="community-initial">${escHtml((inst.abbreviation || inst.name || '?')[0].toUpperCase())}</div>
          <div class="community-info">
            <div class="community-name">${escHtml(inst.abbreviation || inst.name)}</div>
            <div class="community-members">${inst.student_count ? inst.student_count + ' members' : ''}</div>
          </div>
          <button class="community-join-btn" onclick="openInstitutionCommunity(${inst.id})">Join</button>
        </div>`).join('');
    }
  } catch(e) {
    const el = document.getElementById('right-communities');
    if (el) el.innerHTML = '<p style="font-size:0.82rem;color:var(--text-muted);text-align:center;padding:12px">Could not load.</p>';
  }
}

// ── Update avatar displays ────────────────────────────────────────────
function updateAvatarDisplays() {
  const account = typeof getAccountData === 'function' ? getAccountData() : null;
  const letter = account ? account.name[0].toUpperCase() : '?';
  const desktopAvatar = document.getElementById('desktop-avatar');
  const mobileAvatar = document.getElementById('mobile-avatar');
  if (desktopAvatar) desktopAvatar.textContent = letter;
  if (mobileAvatar) mobileAvatar.textContent = letter;
}

// ── Update sidebar unread message badge ──────────────────────────────
function updateNavBadges(count) {
  const badge = document.querySelector('#sidebar .sidebar-nav-item[data-section="messages"] .sidebar-nav-badge');
  if (!badge) {
    // Create badge if it doesn't exist yet
    const msgItem = document.querySelector('#sidebar .sidebar-nav-item[data-section="messages"]');
    if (msgItem && count > 0) {
      const b = document.createElement('span');
      b.className = 'sidebar-nav-badge';
      b.textContent = count > 99 ? '99+' : count;
      msgItem.appendChild(b);
    }
    return;
  }
  if (count > 0) {
    badge.textContent = count > 99 ? '99+' : count;
    badge.style.display = '';
  } else {
    badge.style.display = 'none';
  }
}

// ── Search dropdown helpers ───────────────────────────────────────────
const _searchIconMap = {
  community: '💬', marketplace: '🛒', lostandfound: '🔍',
  announcement: '📰', institution: '🏫', event: '📅', opportunity: '💼'
};

async function showSearchDropdown(query, panelId) {
  const panel = document.getElementById(panelId);
  if (!panel) return;
  if (!query || query.length < 2) {
    panel.style.display = 'none';
    return;
  }
  panel.style.display = 'block';
  panel.innerHTML = '<div class="search-no-results">Searching…</div>';
  try {
    const data = await api('GET', '/api/search?q=' + encodeURIComponent(query));
    const results = data.results || [];
    if (!results.length) {
      panel.innerHTML = '<div class="search-no-results">No results for "' + escHtml(query) + '"</div>';
      return;
    }
    // Group by section
    const groups = {};
    results.forEach(r => {
      const key = r.section || 'other';
      if (!groups[key]) groups[key] = [];
      groups[key].push(r);
    });
    const labelMap = {
      community: 'Community', marketplace: 'Marketplace', lostandfound: 'Lost & Found',
      announcement: 'News', institution: 'Institutions', event: 'Events', opportunity: 'Opportunities'
    };
    let html = '';
    Object.keys(groups).forEach(key => {
      html += `<div class="search-result-group">
        <div class="search-result-group-label">${escHtml(labelMap[key] || key)}</div>`;
      groups[key].slice(0, 5).forEach((r, idx) => {
        const icon = _searchIconMap[key] || '📄';
        html += `<div class="search-result-item" data-panel="${escHtml(panelId)}" data-result-idx="${idx}" data-section="${escHtml(key)}" data-id="${escHtml(String(r.id || ''))}">
          <span class="search-result-icon">${icon}</span>
          <div style="min-width:0;flex:1">
            <div class="search-result-title">${escHtml(r.title)}</div>
            ${r.meta ? `<div class="search-result-meta">${escHtml(r.meta)}</div>` : ''}
          </div>
        </div>`;
      });
      html += '</div>';
    });
    panel.innerHTML = html;
    panel.querySelectorAll('.search-result-item').forEach(item => {
      item.addEventListener('click', () => {
        const section = item.dataset.section;
        const id = item.dataset.id;
        hideSearchDropdown(panelId);
        // Clear both search inputs
        const si = document.getElementById('platform-search-input');
        const di = document.getElementById('desktop-search-input');
        if (si) si.value = '';
        if (di) di.value = '';
        if (section === 'institution') {
          if (typeof openInstitutionCommunity === 'function') openInstitutionCommunity(id);
          else navigate('institutions');
        } else {
          openDetailModal(id, section);
        }
      });
    });
  } catch(e) {
    panel.innerHTML = '<div class="search-no-results">Could not load results.</div>';
  }
}

function hideSearchDropdown(panelId) {
  const panel = document.getElementById(panelId);
  if (panel) panel.style.display = 'none';
}

document.addEventListener('DOMContentLoaded', async () => {
  initializeThemeControl();
  showOpeningConfetti();

  try { state.ads = await api('GET', '/api/ads/active'); } catch(e) { state.ads = []; }

  // Mobile search input — debounced dropdown + Enter fallback
  const searchInput = document.getElementById('platform-search-input');
  if (searchInput) {
    let mobileSearchTimer = null;
    searchInput.addEventListener('input', () => {
      clearTimeout(mobileSearchTimer);
      mobileSearchTimer = setTimeout(() => showSearchDropdown(searchInput.value.trim(), 'mobile-search-results'), 300);
    });
    searchInput.addEventListener('keydown', event => {
      if (event.key === 'Enter') searchPlatform();
      if (event.key === 'Escape') hideSearchDropdown('mobile-search-results');
    });
  }

  // Desktop search input — debounced dropdown + Enter fallback
  const desktopSearchInput = document.getElementById('desktop-search-input');
  if (desktopSearchInput) {
    let desktopSearchTimer = null;
    desktopSearchInput.addEventListener('input', () => {
      clearTimeout(desktopSearchTimer);
      desktopSearchTimer = setTimeout(() => showSearchDropdown(desktopSearchInput.value.trim(), 'desktop-search-results'), 300);
    });
    desktopSearchInput.addEventListener('keydown', event => {
      if (event.key === 'Enter') {
        const legacy = document.getElementById('platform-search-input');
        if (legacy) legacy.value = desktopSearchInput.value;
        searchPlatform();
      }
      if (event.key === 'Escape') hideSearchDropdown('desktop-search-results');
    });
  }

  // Close search dropdowns on click outside
  document.addEventListener('click', e => {
    if (!e.target.closest('.search-wrap') && !e.target.closest('#mobile-search-bar')) {
      hideSearchDropdown('desktop-search-results');
      hideSearchDropdown('mobile-search-results');
    }
  });

  // Bottom nav buttons
  document.querySelectorAll('#bottom-nav button[data-section]').forEach(b =>
    b.addEventListener('click', () => navigate(b.dataset.section))
  );

  document.getElementById('modal-close').addEventListener('click', closeModal);
  document.getElementById('modal-overlay').addEventListener('click', e => {
    if (e.target.id === 'modal-overlay') closeModal();
  });

  // Bell notifications wiring
  const bellBtn = document.getElementById('notif-bell-btn');
  if (bellBtn) {
    bellBtn.addEventListener('click', e => {
      e.stopPropagation();
      const panel = document.getElementById('notif-panel');
      if (!panel) return;
      const isVisible = panel.style.display !== 'none';
      panel.style.display = isVisible ? 'none' : 'block';
      if (!isVisible && typeof loadNotifications === 'function') loadNotifications();
    });
  }
  const mobileBellBtn = document.getElementById('mobile-notif-bell-btn');
  if (mobileBellBtn) {
    mobileBellBtn.addEventListener('click', e => {
      e.stopPropagation();
      const panel = document.getElementById('mobile-notif-panel');
      if (!panel) return;
      const isVisible = panel.style.display !== 'none';
      panel.style.display = isVisible ? 'none' : 'block';
      if (!isVisible && typeof loadNotifications === 'function') loadNotifications();
    });
  }
  // Close notif panel on click outside
  document.addEventListener('click', e => {
    if (!e.target.closest('#notif-bell-btn') && !e.target.closest('#notif-panel')) {
      const p = document.getElementById('notif-panel');
      if (p) p.style.display = 'none';
    }
    if (!e.target.closest('#mobile-notif-bell-btn') && !e.target.closest('#mobile-notif-panel')) {
      const mp = document.getElementById('mobile-notif-panel');
      if (mp) mp.style.display = 'none';
    }
  });

  // Build hero + shortcuts
  renderHeroBanner();
  renderShortcuts();

  // Load right column data
  loadRightColumn();

  // Update avatar
  updateAvatarDisplays();

  // Desktop avatar click → open account modal
  const desktopAvatar = document.getElementById('desktop-avatar');
  if (desktopAvatar) desktopAvatar.addEventListener('click', openAccountModal);
  const mobileAvatar = document.getElementById('mobile-avatar');
  if (mobileAvatar) mobileAvatar.addEventListener('click', openAccountModal);

  navigate('feed');
});

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/static/sw.js').catch(() => {});
