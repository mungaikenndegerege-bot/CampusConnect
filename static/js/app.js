// State
const state = { section: 'feed', ads: [], adIndex: 0, history: [], historyIndex: -1 };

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
    about: `<h2>About CampusConnect</h2><p>CampusConnect is Kenya's premier student platform, bringing together campus communities, marketplace, events, and opportunities all in one place. We make campus life easy and connected.</p>`,
    privacy: `<h2>Privacy Policy</h2><p>Your privacy matters. We collect minimal data to provide our services. We do not sell your information to third parties. Contact information you share in posts is visible to other users.</p>`,
    terms: `<h2>Terms of Service</h2><p>By using CampusConnect, you agree to post respectful content, refrain from spam, and follow community guidelines. We reserve the right to remove content that violates these terms.</p>`,
    faq: `<h2>Frequently Asked Questions</h2><p><strong>How do I post?</strong> Click the "Post" button in the section you're viewing.</p><p><strong>Is it free?</strong> Yes, CampusConnect is free for students.</p><p><strong>How do I contact a seller?</strong> Use the contact info shown on each listing.</p>`,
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

  // Update bottom-nav active state (mobile)
  document.querySelectorAll('#bottom-nav button').forEach(b =>
    b.classList.toggle('active', b.dataset.section === section)
  );

  // Update sidebar nav active state
  document.querySelectorAll('.sidebar-nav-item').forEach(b =>
    b.classList.toggle('active', b.dataset.section === section)
  );

  // Show/hide topbar search
  const searchWrap = document.getElementById('topbar-search-wrap');
  if (searchWrap) searchWrap.style.display = section === 'search' ? 'block' : 'none';

  // FAB logic
  const fab = document.getElementById('fab-btn');
  const fabLabels = { community: '\u270f\ufe0f Post', marketplace: '+ List Item', lostandfound: '+ Report' };
  if (fabLabels[section]) {
    fab.textContent = fabLabels[section];
    fab.style.display = 'flex';
    fab.onclick = () => openPostForm(section);
  } else {
    fab.style.display = 'none';
  }

  // Track history
  if (state.historyIndex < 0 || state.history[state.historyIndex] !== section) {
    state.history = state.history.slice(0, state.historyIndex + 1);
    state.history.push(section);
    state.historyIndex = state.history.length - 1;
  }
  _updateNavBtns();

  const renders = { feed: renderFeed, community: renderCommunity, marketplace: renderMarketplace, lostandfound: renderLostFound, announcements: renderAnnouncements, institutions: renderInstitutions, features: renderFeatureHub, messages: renderMessages, roommates: renderRoommates, learning: renderLearning };
  if (renders[section]) renders[section]();
}

function historyBack() {
  if (state.historyIndex > 0) {
    state.historyIndex--;
    _navigateWithoutTracking(state.history[state.historyIndex]);
  }
}

function historyForward() {
  if (state.historyIndex < state.history.length - 1) {
    state.historyIndex++;
    _navigateWithoutTracking(state.history[state.historyIndex]);
  }
}

function _navigateWithoutTracking(section) {
  state.section = section;

  document.querySelectorAll('#bottom-nav button').forEach(b =>
    b.classList.toggle('active', b.dataset.section === section)
  );

  document.querySelectorAll('.sidebar-nav-item').forEach(b =>
    b.classList.toggle('active', b.dataset.section === section)
  );

  const searchWrap = document.getElementById('topbar-search-wrap');
  if (searchWrap) searchWrap.style.display = section === 'search' ? 'block' : 'none';

  const fab = document.getElementById('fab-btn');
  const fabLabels = { community: '\u270f\ufe0f Post', marketplace: '+ List Item', lostandfound: '+ Report' };
  if (fabLabels[section]) {
    fab.textContent = fabLabels[section];
    fab.style.display = 'flex';
    fab.onclick = () => openPostForm(section);
  } else {
    fab.style.display = 'none';
  }

  _updateNavBtns();

  const renders = { feed: renderFeed, community: renderCommunity, marketplace: renderMarketplace, lostandfound: renderLostFound, announcements: renderAnnouncements, institutions: renderInstitutions, features: renderFeatureHub, messages: renderMessages, roommates: renderRoommates, learning: renderLearning };
  if (renders[section]) renders[section]();
}

function _updateNavBtns() {
  const backBtn = document.getElementById('topbar-back');
  const fwdBtn = document.getElementById('topbar-fwd');
  if (backBtn) backBtn.disabled = state.historyIndex <= 0;
  if (fwdBtn) fwdBtn.disabled = state.historyIndex >= state.history.length - 1;
}

function updateNowPlayingBar() {
  try {
    const myInst = JSON.parse(localStorage.getItem('cc_my_institution') || 'null');
    const nameEl = document.getElementById('npb-inst-name');
    if (nameEl && myInst) {
      nameEl.textContent = myInst.abbreviation || myInst.name;
    }
  } catch(e) {}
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
        <p class="welcome-eyebrow">CAMPUSCONNECT SEARCH</p>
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

async function searchPlatform() {
  // Search works from topbar input
  const input = document.getElementById('topbar-search-input');
  const query = input ? input.value.trim() : '';
  if (!query) {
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
        <h2 id="search-results-title" style="margin-bottom:8px">Results for "${escHtml(query)}"</h2>
        <p style="color:var(--text-subdued);font-size:0.85rem;margin-bottom:16px">${results.length} ${results.length === 1 ? 'result' : 'results'} found.</p>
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

// Theme functions removed for Spotify dark theme

document.addEventListener('DOMContentLoaded', async () => {
  try { state.ads = await api('GET', '/api/ads/active'); } catch(e) { state.ads = []; }

  // Wire up sidebar nav
  document.querySelectorAll('.sidebar-nav-item').forEach(b => {
    b.addEventListener('click', () => navigate(b.dataset.section));
  });

  // Wire up bottom nav
  document.querySelectorAll('#bottom-nav button').forEach(b =>
    b.addEventListener('click', () => navigate(b.dataset.section))
  );

  // Wire up topbar search
  const topbarSearchInput = document.getElementById('topbar-search-input');
  if (topbarSearchInput) {
    topbarSearchInput.addEventListener('keydown', event => {
      if (event.key === 'Enter') searchPlatform();
    });
  }

  document.getElementById('modal-close').addEventListener('click', closeModal);
  document.getElementById('modal-overlay').addEventListener('click', e => {
    if (e.target.id === 'modal-overlay') closeModal();
  });

  updateNowPlayingBar();
  navigate('feed');
});

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/static/sw.js').catch(() => {});
