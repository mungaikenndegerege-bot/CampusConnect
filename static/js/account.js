// account.js — Optional account UI for CampusConnect

function getAccountToken() {
  return localStorage.getItem('cc_account_token');
}

function getAccountData() {
  const raw = localStorage.getItem('cc_account_data');
  return raw ? JSON.parse(raw) : null;
}

function setAccountData(token, account) {
  localStorage.setItem('cc_account_token', token);
  localStorage.setItem('cc_account_data', JSON.stringify(account));
}

function clearAccountData() {
  localStorage.removeItem('cc_account_token');
  localStorage.removeItem('cc_account_data');
}

async function accountApi(method, path, body) {
  const opts = { method, headers: { 'Content-Type': 'application/json' } };
  const token = getAccountToken();
  if (token) opts.headers['X-Account-Token'] = token;
  if (body) opts.body = JSON.stringify(body);
  const res = await fetch(path, opts);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw { status: res.status, data };
  return data;
}

function renderAccountBar() {
  // Sidebar / desktop account bar
  const bar = document.getElementById('account-bar');
  // Topbar account area
  const topbarArea = document.getElementById('topbar-account-area');
  const account = getAccountData();

  if (account) {
    if (bar) {
      bar.innerHTML = `
        <button class="account-bar-btn" onclick="navigate('profile')">👤 My Profile</button>
        <button class="account-bar-btn" onclick="showSavedItems()">🔖 Saved</button>
        <button class="account-bar-btn" onclick="signOut()">Sign Out</button>`;
    }
    if (topbarArea) {
      topbarArea.innerHTML = `
        <button class="topbar-account-btn" onclick="navigate('profile')">👤 Profile</button>
        <button class="topbar-account-btn" onclick="signOut()">Sign Out</button>`;
    }
  } else {
    if (bar) {
      bar.innerHTML = `<button class="account-bar-btn" onclick="openAccountModal()">Sign In / Register</button>`;
    }
    if (topbarArea) {
      topbarArea.innerHTML = `<button class="topbar-account-btn" onclick="openAccountModal()">Sign In / Register</button>`;
    }
  }

  // Update avatar letters
  if (typeof updateAvatarDisplays === 'function') updateAvatarDisplays();
}

async function showSavedItems() {
  const token = getAccountToken();
  if (!token) {
    showToast('Sign in to see saved items.', 'error');
    return;
  }
  openModal(`<div class="spinner" role="status" aria-label="Loading saved items"></div>`);
  try {
    const res = await fetch('/api/saves', {
      headers: { 'X-Account-Token': token, 'Content-Type': 'application/json' }
    });
    const data = await res.json().catch(() => ({}));
    const items = data.items || [];
    if (!items.length) {
      openModal('<h3 style="margin-bottom:12px">🔖 Saved Items</h3><div class="empty-state"><div class="empty-icon">🔖</div><p>No saved items yet. Save posts, events, or listings by tapping the Save button.</p></div>');
      return;
    }
    let html = '<h3 style="margin-bottom:12px">🔖 Saved Items</h3><div>';
    items.forEach(item => {
      html += `<div class="admin-item" style="background:var(--surface-raised);border:1px solid var(--border);border-radius:12px;padding:12px;margin-bottom:8px;display:flex;justify-content:space-between;align-items:center">
        <div>
          <span class="badge badge-accent">${escHtml(item.item_type)}</span>
          <span style="margin-left:8px;font-size:0.88rem">ID #${item.item_id}</span>
          <div style="font-size:0.76rem;color:var(--text-muted);margin-top:4px">${new Date(item.created_at).toLocaleDateString()}</div>
        </div>
        <button class="btn-edit" onclick="unsaveItem('${escHtml(item.item_type)}', ${item.item_id}, this.closest('.admin-item'))">Remove</button>
      </div>`;
    });
    html += '</div>';
    openModal(html);
  } catch(e) {
    openModal('<p style="color:#c62828">Could not load saved items.</p>');
  }
}

async function unsaveItem(itemType, itemId, rowElement) {
  const token = getAccountToken();
  if (!token) return;
  try {
    await fetch('/api/saves', {
      method: 'DELETE',
      headers: { 'X-Account-Token': token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ item_type: itemType, item_id: itemId }),
    });
    if (rowElement) rowElement.remove();
    showToast('Item removed from saved.', 'success');
  } catch(e) {
    showToast('Could not remove item.', 'error');
  }
}

function openAccountModal() {
  openModal(`
    <div style="max-width:340px;margin:0 auto">
      <h3 style="margin-bottom:16px;text-align:center">Account</h3>
      <div style="display:flex;border-bottom:2px solid #e5e7eb;margin-bottom:16px">
        <button id="tab-login" onclick="switchAccountTab('login')" style="flex:1;padding:8px;border:none;background:none;font-weight:600;cursor:pointer;border-bottom:2px solid #6C3CE1;color:#6C3CE1">Login</button>
        <button id="tab-register" onclick="switchAccountTab('register')" style="flex:1;padding:8px;border:none;background:none;font-weight:600;cursor:pointer;color:#9ca3af">Register</button>
      </div>
      <div id="account-modal-content"></div>
    </div>
  `);
  switchAccountTab('login');
}

function switchAccountTab(tab) {
  const loginBtn = document.getElementById('tab-login');
  const registerBtn = document.getElementById('tab-register');
  const content = document.getElementById('account-modal-content');
  if (!loginBtn || !registerBtn || !content) return;

  if (tab === 'login') {
    loginBtn.style.borderBottom = '2px solid #6C3CE1';
    loginBtn.style.color = '#6C3CE1';
    registerBtn.style.borderBottom = '2px solid transparent';
    registerBtn.style.color = '#9ca3af';
    content.innerHTML = `
      <div>
        <div style="margin-bottom:10px">
          <label style="font-size:0.85rem;font-weight:600">Email</label>
          <input id="login-email" class="form-input" type="email" placeholder="you@example.com" style="margin-top:4px">
        </div>
        <div style="margin-bottom:10px">
          <label style="font-size:0.85rem;font-weight:600">Password</label>
          <input id="login-password" class="form-input" type="password" placeholder="Password" style="margin-top:4px">
        </div>
        <div id="login-error" style="color:#ef4444;font-size:0.82rem;margin-bottom:8px;display:none"></div>
        <button onclick="submitLogin()" class="btn btn-primary" style="width:100%">Sign In</button>
        <div style="text-align:center;margin-top:12px">
          <button onclick="showForgotPassword()" style="background:none;border:none;color:#6C3CE1;cursor:pointer;font-size:.85rem;text-decoration:underline">Forgot password?</button>
        </div>
      </div>
    `;
  } else {
    loginBtn.style.borderBottom = '2px solid transparent';
    loginBtn.style.color = '#9ca3af';
    registerBtn.style.borderBottom = '2px solid #6C3CE1';
    registerBtn.style.color = '#6C3CE1';
    content.innerHTML = `
      <div>
        <div style="margin-bottom:10px">
          <label style="font-size:0.85rem;font-weight:600">Name</label>
          <input id="reg-name" class="form-input" placeholder="Your name" style="margin-top:4px">
        </div>
        <div style="margin-bottom:10px">
          <label style="font-size:0.85rem;font-weight:600">Email</label>
          <input id="reg-email" class="form-input" type="email" placeholder="you@example.com" style="margin-top:4px">
        </div>
        <div style="margin-bottom:10px">
          <label style="font-size:0.85rem;font-weight:600">Password (min 8 chars)</label>
          <input id="reg-password" class="form-input" type="password" placeholder="Password" style="margin-top:4px">
        </div>
        <div id="reg-error" style="color:#ef4444;font-size:0.82rem;margin-bottom:8px;display:none"></div>
        <button onclick="submitRegister()" class="btn btn-primary" style="width:100%">Create Account</button>
      </div>
    `;
  }
}

async function submitLogin() {
  const email = (document.getElementById('login-email').value || '').trim();
  const password = document.getElementById('login-password').value || '';
  const errEl = document.getElementById('login-error');
  errEl.style.display = 'none';
  try {
    const res = await accountApi('POST', '/api/accounts/login', { email, password });
    setAccountData(res.token, res.account);
    closeModal();
    renderAccountBar();
    showToast('Welcome back, ' + res.account.name + '!', 'success');
    if (typeof loadNotifications === 'function') loadNotifications();
  } catch(e) {
    const msg = (e.data && e.data.error) ? e.data.error : 'Login failed';
    errEl.textContent = msg;
    errEl.style.display = 'block';
  }
}

async function submitRegister() {
  const name = (document.getElementById('reg-name').value || '').trim();
  const email = (document.getElementById('reg-email').value || '').trim();
  const password = document.getElementById('reg-password').value || '';
  const errEl = document.getElementById('reg-error');
  errEl.style.display = 'none';
  try {
    const res = await accountApi('POST', '/api/accounts/register', { name, email, password });
    setAccountData(res.token, res.account);
    closeModal();
    renderAccountBar();
    showToast('Account created! Welcome, ' + res.account.name + '!', 'success');
    if (typeof loadNotifications === 'function') loadNotifications();
  } catch(e) {
    const msg = (e.data && e.data.error) ? e.data.error : 'Registration failed';
    errEl.textContent = msg;
    errEl.style.display = 'block';
  }
}

async function signOut() {
  try { await accountApi('POST', '/api/accounts/logout'); } catch(e) { /* ignore */ }
  clearAccountData();
  renderAccountBar();
  showToast('Signed out', 'success');
}

function showMyPosts() {
  showToast('My Posts feature coming soon!', 'info');
}

function showForgotPassword() {
  const content = document.getElementById('account-modal-content');
  if (!content) return;
  content.innerHTML = `
    <div>
      <h4 style="margin-bottom:12px;font-size:.95rem">Reset Your Password</h4>
      <p style="font-size:.82rem;color:#6b7280;margin-bottom:12px">Step 1: Enter your email to get a reset token.</p>
      <div style="margin-bottom:10px">
        <label style="font-size:0.85rem;font-weight:600">Email</label>
        <input id="reset-email" class="form-input" type="email" placeholder="you@example.com" style="margin-top:4px">
      </div>
      <div id="reset-error" style="color:#ef4444;font-size:0.82rem;margin-bottom:8px;display:none"></div>
      <button onclick="submitResetRequest()" class="btn btn-primary" style="width:100%">Get Reset Token</button>
      <div style="text-align:center;margin-top:10px">
        <button onclick="switchAccountTab('login')" style="background:none;border:none;color:#6C3CE1;cursor:pointer;font-size:.82rem">Back to Login</button>
      </div>
    </div>
  `;
}

async function submitResetRequest() {
  const email = (document.getElementById('reset-email').value || '').trim();
  const errEl = document.getElementById('reset-error');
  errEl.style.display = 'none';
  if (!email) {
    errEl.textContent = 'Please enter your email.';
    errEl.style.display = 'block';
    return;
  }
  try {
    const res = await fetch('/api/accounts/reset-request', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    });
    const data = await res.json().catch(() => ({}));
    const content = document.getElementById('account-modal-content');
    if (!content) return;
    if (data.token) {
      content.innerHTML = `
        <div>
          <h4 style="margin-bottom:10px">Your Reset Token</h4>
          <p style="font-size:.82rem;color:#6b7280;margin-bottom:10px">Copy this token now — it expires in 1 hour.</p>
          <div class="reset-token-box">${escHtml(data.token)}</div>
          <p style="font-size:.78rem;color:#6b7280;margin:10px 0">Keep it safe. Use it on the next screen.</p>
          <button onclick="showResetConfirm('${escHtml(email).replace(/'/g,"\\'")}', '${escHtml(data.token).replace(/'/g,"\\'")}');" class="btn btn-primary" style="width:100%;margin-top:8px">I've Copied It — Continue</button>
        </div>
      `;
    } else {
      // Account not found (but we don't reveal that explicitly)
      content.innerHTML = `
        <div style="text-align:center">
          <p style="margin-bottom:14px;font-size:.88rem">If that email is registered, a reset token was generated. Check this page.</p>
          <button onclick="switchAccountTab('login')" class="btn btn-primary">Back to Login</button>
        </div>
      `;
    }
  } catch (e) {
    const errEl = document.getElementById('reset-error');
    if (errEl) {
      errEl.textContent = 'Request failed. Please try again.';
      errEl.style.display = 'block';
    }
  }
}

function showResetConfirm(email, token) {
  const content = document.getElementById('account-modal-content');
  if (!content) return;
  content.innerHTML = `
    <div>
      <h4 style="margin-bottom:10px">Step 2: Set New Password</h4>
      <div style="margin-bottom:10px">
        <label style="font-size:0.85rem;font-weight:600">Email</label>
        <input id="rc-email" class="form-input" type="email" value="${escHtml(email)}" style="margin-top:4px">
      </div>
      <div style="margin-bottom:10px">
        <label style="font-size:0.85rem;font-weight:600">Reset Token</label>
        <input id="rc-token" class="form-input" value="${escHtml(token)}" style="margin-top:4px;font-family:monospace">
      </div>
      <div style="margin-bottom:14px">
        <label style="font-size:0.85rem;font-weight:600">New Password (min 8 chars)</label>
        <input id="rc-password" class="form-input" type="password" placeholder="New password" style="margin-top:4px">
      </div>
      <div id="rc-error" style="color:#ef4444;font-size:0.82rem;margin-bottom:8px;display:none"></div>
      <button onclick="submitResetConfirm()" class="btn btn-primary" style="width:100%">Reset Password</button>
    </div>
  `;
}

async function submitResetConfirm() {
  const email = (document.getElementById('rc-email').value || '').trim();
  const token = (document.getElementById('rc-token').value || '').trim();
  const new_password = document.getElementById('rc-password').value || '';
  const errEl = document.getElementById('rc-error');
  errEl.style.display = 'none';
  if (!email || !token || !new_password) {
    errEl.textContent = 'All fields are required.';
    errEl.style.display = 'block';
    return;
  }
  try {
    const res = await fetch('/api/accounts/reset-confirm', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, token, new_password }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw data;
    closeModal();
    showToast('Password reset! You can now log in.', 'success');
  } catch (e) {
    errEl.textContent = (e && e.error) ? e.error : 'Reset failed. Check your token and try again.';
    errEl.style.display = 'block';
  }
}

function openReportModal(contentType, contentId) {
  openModal(`
    <div style="max-width:320px;margin:0 auto">
      <h3 style="margin-bottom:12px">🚩 Report Content</h3>
      <p style="font-size:0.85rem;color:#6b7280;margin-bottom:14px">Help keep CampusConnect safe by reporting inappropriate content.</p>
      <div style="margin-bottom:12px">
        <label style="font-size:0.85rem;font-weight:600">Reason</label>
        <select id="report-reason" class="form-input" style="margin-top:4px">
          <option value="Spam">Spam</option>
          <option value="Inappropriate content">Inappropriate content</option>
          <option value="Misinformation">Misinformation</option>
          <option value="Other">Other</option>
        </select>
      </div>
      <div id="report-error" style="color:#ef4444;font-size:0.82rem;margin-bottom:8px;display:none"></div>
      <button onclick="submitReport('${escHtml(contentType)}', ${contentId})" class="btn btn-primary" style="width:100%">Submit Report</button>
    </div>
  `);
}

async function submitReport(contentType, contentId) {
  const reason = document.getElementById('report-reason').value;
  const errEl = document.getElementById('report-error');
  errEl.style.display = 'none';
  try {
    await fetch('/api/report', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content_type: contentType, content_id: contentId, reason })
    });
    closeModal();
    showToast('Report submitted. Thank you!', 'success');
  } catch(e) {
    errEl.textContent = 'Failed to submit report. Please try again.';
    errEl.style.display = 'block';
  }
}

// ── Notifications UI (Improvement 2) ──────────────────────────────────
let _notifInterval = null;

async function loadNotifications() {
  const token = getAccountToken();
  if (!token) {
    document.getElementById('notif-panel').innerHTML = '<div class="notif-empty">Sign in to see notifications.</div>';
    document.getElementById('mobile-notif-panel').innerHTML = '<div class="notif-empty">Sign in to see notifications.</div>';
    return;
  }
  try {
    const res = await fetch('/api/notifications', {
      headers: { 'X-Account-Token': token, 'Content-Type': 'application/json' }
    });
    const data = await res.json().catch(() => ({ items: [] }));
    const items = data.items || data.notifications || [];
    const unread = items.filter(n => !n.read_at).length;
    // Update badge
    const desktopBadge = document.getElementById('desktop-notif-badge');
    const mobileBadge = document.getElementById('mobile-notif-badge');
    if (unread > 0) {
      if (desktopBadge) { desktopBadge.style.display = 'block'; desktopBadge.textContent = unread > 9 ? '9+' : unread; }
      if (mobileBadge) { mobileBadge.style.display = 'block'; mobileBadge.textContent = unread > 9 ? '9+' : unread; }
    } else {
      if (desktopBadge) desktopBadge.style.display = 'none';
      if (mobileBadge) mobileBadge.style.display = 'none';
    }
    // Render panel
    let html = `<div class="notif-panel-header">
      <span class="notif-panel-title">Notifications</span>
      <button class="notif-mark-all" onclick="markAllNotificationsRead()">Mark all read</button>
    </div>`;
    if (items.length === 0) {
      html += '<div class="notif-empty">No notifications yet.</div>';
    } else {
      items.slice(0, 20).forEach(n => {
        const unreadClass = n.read_at ? '' : ' unread';
        html += `<div class="notif-item${unreadClass}" onclick="handleNotificationClick(${n.id})">
          <div class="notif-item-title">${escHtml(n.title || 'Notification')}</div>
          <div class="notif-item-body">${escHtml(n.body || '')}</div>
          <div class="notif-item-time">${typeof timeAgo === 'function' ? timeAgo(n.created_at) : ''}</div>
        </div>`;
      });
    }
    document.getElementById('notif-panel').innerHTML = html;
    document.getElementById('mobile-notif-panel').innerHTML = html;
  } catch(e) {
    document.getElementById('notif-panel').innerHTML = '<div class="notif-empty">Could not load notifications.</div>';
    document.getElementById('mobile-notif-panel').innerHTML = '<div class="notif-empty">Could not load notifications.</div>';
  }
}

async function handleNotificationClick(notifId) {
  const token = getAccountToken();
  if (!token) return;
  try {
    await fetch(`/api/notifications/${notifId}/read`, {
      method: 'PUT',
      headers: { 'X-Account-Token': token, 'Content-Type': 'application/json' }
    });
    loadNotifications(); // refresh
  } catch(e) {}
}

async function markAllNotificationsRead() {
  const token = getAccountToken();
  if (!token) return;
  try {
    const res = await fetch('/api/notifications', { headers: { 'X-Account-Token': token } });
    const data = await res.json().catch(() => ({ items: [] }));
    const items = data.items || data.notifications || [];
    for (const n of items) {
      if (!n.read_at) {
        await fetch(`/api/notifications/${n.id}/read`, {
          method: 'PUT',
          headers: { 'X-Account-Token': token, 'Content-Type': 'application/json' }
        }).catch(() => {});
      }
    }
    loadNotifications();
  } catch(e) {}
}

// ── My Profile Page (Improvement 3) ───────────────────────────────────
async function showMyProfile() {
  const token = getAccountToken();
  if (!token) {
    showToast('Sign in to see your profile.', 'error');
    openAccountModal();
    return;
  }
  const mc = document.getElementById('main-content');
  mc.innerHTML = '<div class="spinner" role="status" aria-label="Loading profile"></div>';
  try {
    const res = await fetch('/api/accounts/me', {
      headers: { 'X-Account-Token': token, 'Content-Type': 'application/json' }
    });
    const account = await res.json().catch(() => null);
    if (!account || !account.id) {
      mc.innerHTML = '<div class="empty-state"><div class="empty-icon">❌</div><p>Could not load your profile.</p></div>';
      return;
    }
    const initial = account.name ? account.name[0].toUpperCase() : '?';
    const joinedDate = account.created_at ? new Date(account.created_at).toLocaleDateString() : 'Unknown';
    const instBadge = account.institution_id ? `<span class="profile-inst-badge">🏫 ${escHtml(account.institution_name || 'Institution')}</span>` : '';
    mc.innerHTML = `
      <div class="profile-page">
        <div class="profile-header">
          <div class="profile-avatar-large">${initial}</div>
          <div class="profile-info">
            <h2 class="profile-name">${escHtml(account.name)}</h2>
            <p class="profile-email">${escHtml(account.email)}</p>
            ${instBadge}
            <p class="profile-joined">Member since ${joinedDate}</p>
          </div>
          <button class="btn-outline btn-sm" onclick="openEditProfile()">Edit Profile</button>
        </div>
        <div class="profile-tabs">
          <button class="profile-tab active" data-tab="saved" onclick="switchProfileTab('saved')">Saved</button>
          <button class="profile-tab" data-tab="posts" onclick="switchProfileTab('posts')">My Posts</button>
          <button class="profile-tab" data-tab="listings" onclick="switchProfileTab('listings')">Listings</button>
        </div>
        <div id="profile-tab-content"></div>
      </div>`;
    switchProfileTab('saved');
  } catch(e) {
    mc.innerHTML = '<div class="empty-state"><div class="empty-icon">❌</div><p>Could not load profile.</p></div>';
  }
}

function switchProfileTab(tab) {
  document.querySelectorAll('.profile-tab').forEach(t => t.classList.toggle('active', t.dataset.tab === tab));
  const content = document.getElementById('profile-tab-content');
  if (!content) return;
  if (tab === 'saved') {
    loadProfileSaved(content);
  } else if (tab === 'posts') {
    loadProfilePosts(content);
  } else if (tab === 'listings') {
    loadProfileListings(content);
  }
}

async function loadProfileSaved(container) {
  const token = getAccountToken();
  if (!token) { container.innerHTML = '<div class="empty-state"><p>Sign in to see saved items.</p></div>'; return; }
  container.innerHTML = '<div class="spinner"></div>';
  try {
    const res = await fetch('/api/saves', { headers: { 'X-Account-Token': token } });
    const data = await res.json().catch(() => ({ items: [] }));
    const items = data.items || [];
    if (!items.length) {
      container.innerHTML = '<div class="empty-state"><div class="empty-icon">🔖</div><p>No saved items yet.</p></div>';
      return;
    }
    let html = '';
    items.forEach(item => {
      html += `<div class="card" style="margin-bottom:10px">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <div>
            <span class="badge">${escHtml(item.item_type)}</span>
            <span style="margin-left:8px;font-size:0.88rem;color:var(--text)">ID #${item.item_id}</span>
            <div style="font-size:0.75rem;color:var(--text-muted);margin-top:4px">${new Date(item.created_at).toLocaleDateString()}</div>
          </div>
          <button class="btn-outline btn-sm" onclick="unsaveItem('${escHtml(item.item_type)}', ${item.item_id}, this.closest('.card'))">Remove</button>
        </div>
      </div>`;
    });
    container.innerHTML = html;
  } catch(e) {
    container.innerHTML = '<div class="empty-state"><p>Could not load saved items.</p></div>';
  }
}

async function loadProfilePosts(container) {
  container.innerHTML = '<div class="spinner"></div>';
  try {
    const data = await (typeof api === 'function' ? api('GET', '/api/posts?page=1') : fetch('/api/posts?page=1').then(r => r.json()));
    const posts = data.posts || data.items || [];
    const account = getAccountData();
    const myPosts = account ? posts.filter(p => p.poster_name === account.name) : [];
    if (!myPosts.length) {
      container.innerHTML = '<div class="empty-state"><div class="empty-icon">💬</div><p>You haven\'t posted yet.</p></div>';
      return;
    }
    container.innerHTML = myPosts.map(p => {
      if (typeof renderPostCard === 'function') return renderPostCard(p);
      return `<div class="card"><div class="card-title">${escHtml(p.title)}</div><div class="card-body">${escHtml(p.body)}</div></div>`;
    }).join('');
  } catch(e) {
    container.innerHTML = '<div class="empty-state"><p>Could not load posts.</p></div>';
  }
}

async function loadProfileListings(container) {
  container.innerHTML = '<div class="spinner"></div>';
  try {
    const data = await (typeof api === 'function' ? api('GET', '/api/marketplace') : fetch('/api/marketplace').then(r => r.json()));
    const items = data.items || [];
    const account = getAccountData();
    const myListings = account ? items.filter(m => m.poster_name === account.name) : [];
    if (!myListings.length) {
      container.innerHTML = '<div class="empty-state"><div class="empty-icon">🛒</div><p>You haven\'t listed anything yet.</p></div>';
      return;
    }
    container.innerHTML = myListings.map(m => {
      if (typeof renderMarketItem === 'function') return renderMarketItem(m);
      return `<div class="card"><div class="card-title">${escHtml(m.title)}</div><div class="card-body">${escHtml(m.description)}</div></div>`;
    }).join('');
  } catch(e) {
    container.innerHTML = '<div class="empty-state"><p>Could not load listings.</p></div>';
  }
}

function openEditProfile() {
  showToast('Edit profile feature coming soon!', 'info');
}

document.addEventListener('DOMContentLoaded', () => {
  renderAccountBar();
  // Auto-load notifications on mount if logged in
  const token = getAccountToken();
  if (token && typeof loadNotifications === 'function') {
    loadNotifications();
    // Refresh every 60 seconds
    if (!_notifInterval) {
      _notifInterval = setInterval(() => {
        if (getAccountToken()) loadNotifications();
        else clearInterval(_notifInterval);
      }, 60000);
    }
  }
});
