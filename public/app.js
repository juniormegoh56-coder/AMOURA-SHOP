// Amoura Beauty Express — shop front-end.
// Vanilla JS calling the JSON API. Cart lives in localStorage.
// Auth is a session cookie set by the server; the page never sees passwords.
const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));

const state = {
  user: null,
  settings: { whatsapp: '2348162370372', currency: 'NGN', tagline: '' },
  products: [],
  category: '',
  search: '',
  cart: [],
  currentProduct: null,
  editingProductId: null,
  photoDataUrl: '',
};

function loadCart() {
  try { state.cart = JSON.parse(localStorage.getItem('amoura_cart') || '[]'); } catch (e) { state.cart = []; }
  if (!Array.isArray(state.cart)) state.cart = [];
}
function saveCart() {
  localStorage.setItem('amoura_cart', JSON.stringify(state.cart));
}

async function api(path, opts) {
  const res = await fetch(path, {
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    ...(opts || {}),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Something went wrong. Please try again.');
  return data;
}

function money(n, currency) {
  const cur = currency || state.settings.currency || 'NGN';
  const locale = { NGN: 'en-NG', USD: 'en-US', GBP: 'en-GB', CAD: 'en-CA' }[cur] || 'en-NG';
  try {
    return new Intl.NumberFormat(locale, { style: 'currency', currency: cur }).format(Number(n));
  } catch (e) {
    return cur + ' ' + Number(n).toLocaleString();
  }
}

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(t._timer);
  t._timer = setTimeout(() => { t.hidden = true; }, 3500);
}

function showModal(id) { $(id).hidden = false; }
function hideModal(id) { $(id).hidden = true; }
function setMsg(id, msg, ok) {
  const el = $(id);
  el.textContent = msg || '';
  el.classList.toggle('ok', !!ok);
}

// ---------- Settings & contact ----------
async function loadSettings() {
  try {
    state.settings = await api('/api/settings');
  } catch (e) { /* keep defaults */ }
  $('#shopTagline').textContent = state.settings.tagline || 'Clothes • Bedspreads • Fabrics';
  const wa = state.settings.whatsapp || '2348162370372';
  const waUrl = 'https://wa.me/' + wa + '?text=' + encodeURIComponent('Hello Amoura Beauty Express, I have a question.');
  const contactWa = $('#contactWhatsapp');
  contactWa.href = waUrl;
  const contactCall = $('#contactCall');
  contactCall.href = 'tel:+' + wa;
  $('#contactNumber').textContent = 'Call or WhatsApp: +' + wa;
}

// ---------- Auth state ----------
async function loadMe() {
  try {
    const r = await api('/api/auth/me');
    state.user = r.user;
  } catch (e) { state.user = null; }
  renderAuthArea();
}

function renderAuthArea() {
  const area = $('#authArea');
  const ordersBtn = $('#navOrdersBtn');
  if (state.user) {
    ordersBtn.hidden = state.user.role !== 'customer';
    if (state.user.role === 'owner') {
      area.innerHTML = '';
      const manageBtn = document.createElement('button');
      manageBtn.className = 'nav-btn';
      manageBtn.textContent = 'Manage shop';
      manageBtn.onclick = () => showView('manage');
      const outBtn = document.createElement('button');
      outBtn.className = 'nav-btn';
      outBtn.textContent = 'Log out';
      outBtn.onclick = logout;
      area.append(manageBtn, outBtn);
    } else {
      area.innerHTML = '';
      const nameBtn = document.createElement('button');
      nameBtn.className = 'nav-btn';
      nameBtn.textContent = 'Hi, ' + state.user.name.split(' ')[0];
      nameBtn.onclick = () => showView('orders');
      const outBtn = document.createElement('button');
      outBtn.className = 'nav-btn';
      outBtn.textContent = 'Log out';
      outBtn.onclick = logout;
      area.append(nameBtn, outBtn);
    }
  } else {
    ordersBtn.hidden = true;
    area.innerHTML = '';
    const loginBtn = document.createElement('button');
    loginBtn.className = 'nav-btn';
    loginBtn.textContent = 'Log in';
    loginBtn.onclick = () => { setAuthTab('login'); showModal('#authModal'); };
    area.appendChild(loginBtn);
  }
}

async function logout() {
  try { await api('/api/auth/logout', { method: 'POST' }); } catch (e) {}
  state.user = null;
  renderAuthArea();
  renderCart();
  showView('shop');
  toast('You are logged out.');
}

// ---------- Views ----------
function showView(name) {
  $('#view-shop').hidden = name !== 'shop';
  $('#view-orders').hidden = name !== 'orders';
  $('#view-manage').hidden = name !== 'manage';
  if (name === 'orders') loadMyOrders();
  if (name === 'manage') loadManage();
  window.scrollTo({ top: 0 });
}

// ---------- Products ----------
async function loadProducts() {
  try {
    const params = new URLSearchParams();
    if (state.search) params.set('q', state.search);
    if (state.category) params.set('category', state.category);
    const qs = params.toString();
    state.products = await api('/api/products' + (qs ? '?' + qs : ''));
  } catch (e) {
    state.products = [];
    toast('Could not load products.');
  }
  renderProducts();
}

function productThumb(p, cls) {
  if (p.image_data) {
    return `<img class="${cls || 'thumb'}" src="${p.image_data}" alt="${escapeHtml(p.name)}">`;
  }
  return `<div class="${cls || 'thumb'} no-photo">A</div>`;
}

function escapeHtml(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function renderProducts() {
  const grid = $('#productGrid');
  const empty = $('#shopEmpty');
  empty.hidden = state.products.length > 0;
  grid.innerHTML = '';
  for (const p of state.products) {
    const card = document.createElement('article');
    card.className = 'card-product';
    card.innerHTML = `
      ${productThumb(p)}
      <div class="body">
        <span class="cat">${escapeHtml(p.category)}</span>
        <h3>${escapeHtml(p.name)}</h3>
        <div class="price">${money(p.price, p.currency)}</div>
        <p class="desc">${escapeHtml(p.description || '')}</p>
        <div class="foot">
          ${p.sold_out
            ? '<span class="soldout-badge">Sold out</span>'
            : `<button class="btn primary small" data-add="${p.id}">Add to cart</button>`}
          <button class="btn outline small" data-view="${p.id}">View</button>
        </div>
      </div>`;
    card.querySelector('[data-view]').onclick = () => openProduct(p.id);
    const thumb = card.querySelector('.thumb');
    if (thumb) thumb.onclick = () => openProduct(p.id);
    const title = card.querySelector('h3');
    title.onclick = () => openProduct(p.id);
    const addBtn = card.querySelector('[data-add]');
    if (addBtn) addBtn.onclick = () => { addToCart(p.id, 1); toast('Added to cart.'); };
    grid.appendChild(card);
  }
}

function openProduct(id) {
  const p = state.products.find((x) => x.id === id);
  if (!p) return;
  state.currentProduct = p;
  const d = $('#productDetail');
  d.innerHTML = `
    ${productThumb(p)}
    <div>
      <span class="cat">${escapeHtml(p.category)}</span>
      <h3>${escapeHtml(p.name)}</h3>
      <div class="price">${money(p.price, p.currency)}</div>
      <p>${escapeHtml(p.description || '')}</p>
      ${p.sizes ? `<p><b>Sizes:</b> ${escapeHtml(p.sizes)}</p>` : ''}
      ${p.colours ? `<p><b>Colours:</b> ${escapeHtml(p.colours)}</p>` : ''}
      <div class="qty-row">
        <label for="detailQty" style="margin:0">Qty</label>
        <input type="number" id="detailQty" value="1" min="1" max="99">
      </div>
      ${p.sold_out
        ? '<span class="soldout-badge">Sold out</span>'
        : `<button class="btn primary" id="detailAdd">Add to cart</button>`}
      <a class="btn whatsapp" style="margin-left:8px" target="_blank" rel="noopener"
         href="https://wa.me/${state.settings.whatsapp}?text=${encodeURIComponent('Hello Amoura Beauty Express, I am interested in ' + p.name + ' (' + money(p.price, p.currency) + ').')}">Ask on WhatsApp</a>
    </div>`;
  const addBtn = d.querySelector('#detailAdd');
  if (addBtn) {
    addBtn.onclick = () => {
      const qty = Math.max(1, Math.min(99, parseInt($('#detailQty').value, 10) || 1));
      addToCart(p.id, qty);
      hideModal('#productModal');
      toast('Added to cart.');
    };
  }
  showModal('#productModal');
}

// ---------- Cart ----------
function cartCount() {
  return state.cart.reduce((n, i) => n + i.qty, 0);
}
function cartTotal() {
  let total = 0;
  for (const item of state.cart) {
    const p = state.products.find((x) => x.id === item.product_id);
    if (p) total += Number(p.price) * item.qty;
  }
  return total;
}
function cartCurrency() {
  const first = state.cart.map((i) => state.products.find((x) => x.id === i.product_id)).find(Boolean);
  return (first && first.currency) || state.settings.currency;
}

function addToCart(productId, qty) {
  const p = state.products.find((x) => x.id === productId);
  if (!p || p.sold_out) return;
  const existing = state.cart.find((i) => i.product_id === productId);
  if (existing) existing.qty = Math.min(99, existing.qty + qty);
  else state.cart.push({ product_id: productId, qty });
  saveCart();
  renderCart();
}

function renderCart() {
  $('#cartCount').textContent = cartCount();
  const itemsEl = $('#cartItems');
  const emptyEl = $('#cartEmpty');
  const footerEl = $('#cartFooter');
  itemsEl.innerHTML = '';
  if (!state.cart.length) {
    emptyEl.hidden = false;
    footerEl.hidden = true;
    return;
  }
  emptyEl.hidden = true;
  footerEl.hidden = false;
  for (const item of state.cart) {
    const p = state.products.find((x) => x.id === item.product_id);
    if (!p) continue;
    const row = document.createElement('div');
    row.className = 'cart-item';
    row.innerHTML = `
      ${productThumb(p)}
      <div class="info">
        <b>${escapeHtml(p.name)}</b>
        <span class="muted small">${money(p.price, p.currency)} each</span>
        <div class="qty-ctl" style="margin-top:6px">
          <button data-dec="${p.id}">−</button>
          <span>${item.qty}</span>
          <button data-inc="${p.id}">+</button>
          <button class="btn outline small" data-del="${p.id}" style="margin-left:6px">Remove</button>
        </div>
      </div>
      <strong>${money(Number(p.price) * item.qty, p.currency)}</strong>`;
    row.querySelector('[data-dec]').onclick = () => { changeQty(p.id, -1); };
    row.querySelector('[data-inc]').onclick = () => { changeQty(p.id, 1); };
    row.querySelector('[data-del]').onclick = () => {
      state.cart = state.cart.filter((i) => i.product_id !== p.id);
      saveCart(); renderCart();
    };
    itemsEl.appendChild(row);
  }
  $('#cartTotal').textContent = money(cartTotal(), cartCurrency());
  const loggedIn = !!(state.user && state.user.role === 'customer');
  $('#checkoutForm').hidden = !loggedIn;
  $('#cartLoginPrompt').hidden = loggedIn;
  if (loggedIn && state.user) {
    if (!$('#coName').value) $('#coName').value = state.user.name || '';
  }
}

function changeQty(productId, delta) {
  const item = state.cart.find((i) => i.product_id === productId);
  if (!item) return;
  item.qty += delta;
  if (item.qty <= 0) state.cart = state.cart.filter((i) => i.product_id !== productId);
  if (item.qty > 99) item.qty = 99;
  saveCart();
  renderCart();
}

function openCart() {
  renderCart();
  $('#cartBackdrop').hidden = false;
  $('#cartDrawer').hidden = false;
}
function closeCart() {
  $('#cartBackdrop').hidden = true;
  $('#cartDrawer').hidden = true;
}

// ---------- Checkout ----------
async function placeOrder(e) {
  e.preventDefault();
  if (!state.user || state.user.role !== 'customer') {
    closeCart();
    setAuthTab('login');
    showModal('#authModal');
    toast('Please log in or create an account to place your order.');
    return;
  }
  if (!state.cart.length) return;
  const btn = $('#checkoutForm button[type="submit"]');
  btn.disabled = true;
  setMsg('#checkoutMsg', '');
  try {
    const items = state.cart.map((i) => ({ product_id: i.product_id, qty: i.qty }));
    const r = await api('/api/orders', {
      method: 'POST',
      body: JSON.stringify({
        customer_name: $('#coName').value.trim(),
        customer_phone: $('#coPhone').value.trim(),
        delivery_address: $('#coAddress').value.trim(),
        items,
      }),
    });
    state.cart = [];
    saveCart();
    renderCart();
    closeCart();
    const doneNum = (r.order && r.order.order_number) || (r.order && r.order.id ? 'AE-' + (1000 + r.order.id) : '');
    $('#doneOrderNumber').textContent = doneNum || '—';
    $('#doneWhatsappBtn').href = (r.order && r.order.whatsapp_url) || '#';
    showModal('#orderDoneModal');
  } catch (err) {
    setMsg('#checkoutMsg', err.message);
  } finally {
    btn.disabled = false;
  }
}

// ---------- My orders ----------
async function loadMyOrders() {
  const list = $('#myOrdersList');
  const empty = $('#myOrdersEmpty');
  list.innerHTML = '';
  if (!state.user || state.user.role !== 'customer') {
    empty.hidden = false;
    return;
  }
  try {
    const orders = await api('/api/orders/mine');
    empty.hidden = orders.length > 0;
    for (const o of orders) {
      list.appendChild(orderCard(o, false));
    }
  } catch (e) {
    empty.hidden = false;
    toast('Could not load your orders.');
  }
}

function orderCard(o, isOwner) {
  const items = Array.isArray(o.items) ? o.items : [];
  const card = document.createElement('div');
  card.className = 'order-card';
  const itemsHtml = items.map((it) => `<li>${it.qty} x ${escapeHtml(it.name)} — ${money(Number(it.price) * Number(it.qty), o.currency)}</li>`).join('');
  card.innerHTML = `
    <div class="order-head">
      <b>Order ${escapeHtml(o.order_number)}</b>
      <span class="status ${escapeHtml(o.status)}">${escapeHtml(o.status)}</span>
    </div>
    <ul class="order-items">${itemsHtml}</ul>
    <div class="order-meta">
      <div><b>Total:</b> ${money(o.total, o.currency)}</div>
      <div><b>Customer:</b> ${escapeHtml(o.customer_name)} • ${escapeHtml(o.customer_phone)}</div>
      <div><b>Deliver to:</b> ${escapeHtml(o.delivery_address)}</div>
      <div><b>Placed:</b> ${new Date(o.created_at).toLocaleString()}</div>
      ${isOwner && o.customer_email ? `<div><b>Account:</b> ${escapeHtml(o.customer_email)}</div>` : ''}
    </div>
    <div class="order-actions"></div>`;
  const actions = card.querySelector('.order-actions');
  if (isOwner) {
    const sel = document.createElement('select');
    sel.setAttribute('aria-label', 'Order status');
    for (const s of ['new', 'confirmed', 'delivered', 'cancelled']) {
      const opt = document.createElement('option');
      opt.value = s; opt.textContent = s[0].toUpperCase() + s.slice(1);
      if (o.status === s) opt.selected = true;
      sel.appendChild(opt);
    }
    sel.onchange = async () => {
      try {
        await api('/api/admin/orders/' + o.id, { method: 'PUT', body: JSON.stringify({ status: sel.value }) });
        toast('Order ' + o.order_number + ' is now ' + sel.value + '.');
        loadManageOrders();
      } catch (err) { toast(err.message); sel.value = o.status; }
    };
    const call = document.createElement('a');
    call.className = 'btn outline small';
    call.href = 'tel:' + String(o.customer_phone).replace(/[^0-9]/g, '');
    call.textContent = 'Call customer';
    actions.append(sel, call);
  } else {
    const wa = document.createElement('a');
    wa.className = 'btn whatsapp small';
    wa.href = o.whatsapp_url;
    wa.target = '_blank';
    wa.rel = 'noopener';
    wa.textContent = 'Chat about this order';
    actions.appendChild(wa);
    if (o.status === 'new') {
      const cancel = document.createElement('button');
      cancel.className = 'btn outline small';
      cancel.textContent = 'Cancel this order';
      cancel.onclick = async () => {
        if (!confirm('Cancel this order?')) return;
        try {
          await api('/api/orders/' + o.id + '/cancel', { method: 'POST' });
          toast('Order ' + o.order_number + ' cancelled.');
          loadMyOrders();
        } catch (err) { toast(err.message); }
      };
      actions.appendChild(cancel);
    }
  }
  return card;
}

// ---------- Customer auth forms ----------
function setAuthTab(tab) {
  $$('.auth-tab').forEach((b) => b.classList.toggle('active', b.dataset.auth === tab));
  $('#loginForm').hidden = tab !== 'login';
  $('#registerForm').hidden = tab !== 'register';
}

async function afterCustomerAuth(user) {
  state.user = user;
  renderAuthArea();
  renderCart();
  hideModal('#authModal');
  toast('Welcome, ' + user.name.split(' ')[0] + '!');
}

// ---------- Owner ----------
async function openOwnerModal() {
  if (state.user && state.user.role === 'owner') {
    showView('manage');
    return;
  }
  try {
    const r = await api('/api/owner/exists');
    $('#ownerSetupWrap').hidden = r.exists;
    $('#ownerLoginWrap').hidden = !r.exists;
    setMsg('#ownerSetupMsg', '');
    setMsg('#ownerLoginMsg', '');
    showModal('#ownerModal');
  } catch (e) {
    toast('Could not open owner log in.');
  }
}

// ---------- Manage (owner) ----------
async function loadManage() {
  if (!state.user || state.user.role !== 'owner') {
    showView('shop');
    return;
  }
  await Promise.all([loadManageProducts(), loadManageOrders(), loadManageSettings()]);
}

async function loadManageProducts() {
  const list = $('#manageProductList');
  const empty = $('#manageEmpty');
  list.innerHTML = '';
  try {
    const products = await api('/api/admin/products');
    empty.hidden = products.length > 0;
    for (const p of products) {
      const row = document.createElement('div');
      row.className = 'manage-item';
      row.innerHTML = `
        ${productThumb(p)}
        <div class="info">
          <b>${escapeHtml(p.name)}</b>
          <span class="muted small">${escapeHtml(p.category)} • ${money(p.price, p.currency)}${p.sold_out ? ' • Sold out' : ''}</span>
        </div>
        <div class="actions">
          <button class="btn outline small" data-edit="${p.id}">Edit</button>
          <button class="btn danger small" data-del="${p.id}">Delete</button>
        </div>`;
      row.querySelector('[data-edit]').onclick = () => openProductForm(p);
      row.querySelector('[data-del]').onclick = async () => {
        if (!confirm('Delete "' + p.name + '"? This cannot be undone.')) return;
        try {
          await api('/api/admin/products/' + p.id, { method: 'DELETE' });
          toast('Product deleted.');
          loadManageProducts(); loadProducts();
        } catch (err) { toast(err.message); }
      };
      list.appendChild(row);
    }
  } catch (e) {
    empty.hidden = false;
    toast('Could not load your products.');
  }
}

async function loadManageOrders() {
  const list = $('#ownerOrdersList');
  const empty = $('#ownerOrdersEmpty');
  list.innerHTML = '';
  try {
    const orders = await api('/api/admin/orders');
    $('#ownerOrderCount').textContent = orders.length;
    empty.hidden = orders.length > 0;
    for (const o of orders) list.appendChild(orderCard(o, true));
  } catch (e) {
    empty.hidden = false;
    toast('Could not load orders.');
  }
}

async function loadManageSettings() {
  try {
    const s = await api('/api/settings');
    $('#setTagline').value = s.tagline || '';
    $('#setWhatsapp').value = s.whatsapp || '';
    $('#setCurrency').value = s.currency || 'NGN';
  } catch (e) { /* ignore */ }
}

// Photo: resize on the device so uploads stay small and survive in the database.
function handlePhotoFile(file) {
  if (!file) return;
  if (!file.type.startsWith('image/')) { toast('Please choose an image file.'); return; }
  const reader = new FileReader();
  reader.onload = () => {
    const img = new Image();
    img.onload = () => {
      const max = 1000;
      let w = img.width, h = img.height;
      if (w > max || h > max) {
        const scale = max / Math.max(w, h);
        w = Math.round(w * scale); h = Math.round(h * scale);
      }
      const canvas = document.createElement('canvas');
      canvas.width = w; canvas.height = h;
      canvas.getContext('2d').drawImage(img, 0, 0, w, h);
      state.photoDataUrl = canvas.toDataURL('image/jpeg', 0.82);
      $('#pfPreviewImg').src = state.photoDataUrl;
      $('#pfPreview').hidden = false;
    };
    img.onerror = () => toast('That photo could not be read. Please try another.');
    img.src = reader.result;
  };
  reader.readAsDataURL(file);
}

function openProductForm(p) {
  state.editingProductId = p ? p.id : null;
  state.photoDataUrl = p ? (p.image_data || '') : '';
  $('#productFormTitle').textContent = p ? 'Edit product' : 'Add product';
  $('#pfId').value = p ? p.id : '';
  $('#pfName').value = p ? p.name : '';
  $('#pfPrice').value = p ? p.price : '';
  $('#pfCurrency').value = p ? p.currency : (state.settings.currency || 'NGN');
  $('#pfCategory').value = p ? p.category : 'Clothes';
  $('#pfDescription').value = p ? p.description : '';
  $('#pfSizes').value = p ? p.sizes : '';
  $('#pfColours').value = p ? p.colours : '';
  $('#pfSoldOut').checked = p ? !!p.sold_out : false;
  $('#pfPhoto').value = '';
  if (state.photoDataUrl) {
    $('#pfPreviewImg').src = state.photoDataUrl;
    $('#pfPreview').hidden = false;
  } else {
    $('#pfPreview').hidden = true;
  }
  setMsg('#productFormMsg', '');
  showModal('#productFormModal');
}

// ---------- Wire up ----------
function init() {
  loadCart();
  loadSettings().then(loadProducts);
  loadMe();
  renderCart();

  $('#brandHome').onclick = () => showView('shop');
  $$('[data-nav]').forEach((b) => {
    b.onclick = () => {
      const v = b.dataset.nav;
      if (v === 'cart') openCart();
      else showView(v);
    };
  });
  $('#searchInput').addEventListener('input', (e) => {
    state.search = e.target.value.trim();
    loadProducts();
  });
  $$('#categoryChips .chip').forEach((chip) => {
    chip.onclick = () => {
      $$('#categoryChips .chip').forEach((c) => c.classList.remove('active'));
      chip.classList.add('active');
      state.category = chip.dataset.cat || '';
      loadProducts();
    };
  });

  // Modals: close buttons and backdrop clicks.
  $$('[data-close]').forEach((b) => {
    b.onclick = () => hideModal('#' + b.dataset.close);
  });
  // Safety net: delegated close for any [data-close] button, plus Escape key.
  document.addEventListener('click', (e) => {
    const closer = e.target && e.target.closest ? e.target.closest('[data-close]') : null;
    if (closer) hideModal('#' + closer.dataset.close);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') $$('.modal-backdrop').forEach((bd) => { bd.hidden = true; });
  });
  $$('.modal-backdrop').forEach((bd) => {
    bd.addEventListener('click', (e) => { if (e.target === bd) bd.hidden = true; });
  });
  $('#cartClose').onclick = closeCart;
  $('#cartBackdrop').onclick = closeCart;
  $('#cartLoginBtn').onclick = () => { closeCart(); setAuthTab('login'); showModal('#authModal'); };

  // Auth tabs and forms.
  $$('.auth-tab').forEach((b) => { b.onclick = () => setAuthTab(b.dataset.auth); });
  $('#loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    setMsg('#loginMsg', '');
    try {
      const r = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ email: $('#loginEmail').value.trim(), password: $('#loginPassword').value }) });
      await afterCustomerAuth(r.user);
    } catch (err) { setMsg('#loginMsg', err.message); }
  });
  $('#registerForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    setMsg('#registerMsg', '');
    try {
      const r = await api('/api/auth/register', { method: 'POST', body: JSON.stringify({ name: $('#regName').value.trim(), email: $('#regEmail').value.trim(), password: $('#regPassword').value }) });
      await afterCustomerAuth(r.user);
    } catch (err) { setMsg('#registerMsg', err.message); }
  });

  // Checkout.
  $('#checkoutForm').addEventListener('submit', placeOrder);
  $('#doneViewOrders').onclick = () => { hideModal('#orderDoneModal'); showView('orders'); };

  // Owner.
  $('#ownerLink').onclick = openOwnerModal;
  $('#ownerSetupForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    setMsg('#ownerSetupMsg', '');
    try {
      const r = await api('/api/owner/setup', { method: 'POST', body: JSON.stringify({ name: $('#ownerSetupName').value.trim(), email: $('#ownerSetupEmail').value.trim(), password: $('#ownerSetupPassword').value }) });
      state.user = r.user;
      renderAuthArea();
      hideModal('#ownerModal');
      toast('Owner account created. Welcome!');
      showView('manage');
    } catch (err) { setMsg('#ownerSetupMsg', err.message); }
  });
  $('#ownerLoginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    setMsg('#ownerLoginMsg', '');
    try {
      const r = await api('/api/owner/login', { method: 'POST', body: JSON.stringify({ email: $('#ownerLoginEmail').value.trim(), password: $('#ownerLoginPassword').value }) });
      state.user = r.user;
      renderAuthArea();
      hideModal('#ownerModal');
      toast('Welcome back!');
      showView('manage');
    } catch (err) { setMsg('#ownerLoginMsg', err.message); }
  });

  // Manage tabs.
  $$('.tab').forEach((t) => {
    t.onclick = () => {
      $$('.tab').forEach((x) => x.classList.remove('active'));
      t.classList.add('active');
      $('#tab-products').hidden = t.dataset.tab !== 'products';
      $('#tab-orders').hidden = t.dataset.tab !== 'orders';
      $('#tab-settings').hidden = t.dataset.tab !== 'settings';
    };
  });
  $('#addProductBtn').onclick = () => openProductForm(null);
  $('#pfPhoto').addEventListener('change', (e) => handlePhotoFile(e.target.files[0]));
  $('#productForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    setMsg('#productFormMsg', '');
    const payload = {
      name: $('#pfName').value.trim(),
      price: $('#pfPrice').value,
      currency: $('#pfCurrency').value,
      category: $('#pfCategory').value,
      description: $('#pfDescription').value.trim(),
      sizes: $('#pfSizes').value.trim(),
      colours: $('#pfColours').value.trim(),
      image_data: state.photoDataUrl || '',
      sold_out: $('#pfSoldOut').checked,
    };
    const btn = $('#pfSubmit');
    btn.disabled = true;
    try {
      if (state.editingProductId) {
        await api('/api/admin/products/' + state.editingProductId, { method: 'PUT', body: JSON.stringify(payload) });
        toast('Product updated.');
      } else {
        await api('/api/admin/products', { method: 'POST', body: JSON.stringify(payload) });
        toast('Product added to the shop.');
      }
      hideModal('#productFormModal');
      loadManageProducts();
      loadProducts();
    } catch (err) {
      setMsg('#productFormMsg', err.message);
    } finally {
      btn.disabled = false;
    }
  });
  $('#settingsForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    setMsg('#settingsMsg', '');
    try {
      const r = await api('/api/admin/settings', { method: 'PUT', body: JSON.stringify({ tagline: $('#setTagline').value.trim(), whatsapp: $('#setWhatsapp').value.trim(), currency: $('#setCurrency').value }) });
      state.settings = r.settings;
      await loadSettings();
      setMsg('#settingsMsg', 'Settings saved.', true);
    } catch (err) { setMsg('#settingsMsg', err.message); }
  });
}

document.addEventListener('DOMContentLoaded', init);
