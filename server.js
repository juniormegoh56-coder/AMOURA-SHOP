// Amoura Beauty Express — online shop server.
// Express + PostgreSQL. Serves the shop front-end and a JSON API.
// No card payments: checkout collects the order and hands it to the owner
// on WhatsApp; she confirms payment and delivery with the customer.
const express = require('express');
const path = require('path');
const db = require('./db');
const auth = require('./auth');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: false, limit: '5mb' }));

// Tiny cookie parser (avoids an extra dependency).
app.use((req, res, next) => {
  const header = req.headers.cookie || '';
  req.cookies = {};
  header.split(';').forEach((part) => {
    const i = part.indexOf('=');
    if (i > -1) {
      const k = part.slice(0, i).trim();
      const v = part.slice(i + 1).trim();
      try { req.cookies[k] = decodeURIComponent(v); } catch (e) { req.cookies[k] = v; }
    }
  });
  next();
});

const CATEGORIES = ['Clothes', 'Bedspreads', 'Fabrics & Cotton'];
const ORDER_STATUSES = ['new', 'confirmed', 'delivered', 'cancelled'];
const CURRENCIES = ['NGN', 'USD', 'GBP', 'CAD'];

function isValidEmail(email) {
  return typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

function money(n, currency) {
  const locale = { NGN: 'en-NG', USD: 'en-US', GBP: 'en-GB', CAD: 'en-CA' }[currency] || 'en-NG';
  try {
    return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(Number(n));
  } catch (e) {
    return currency + ' ' + Number(n).toLocaleString();
  }
}

function orderWhatsAppUrl(order, whatsapp) {
  const items = Array.isArray(order.items) ? order.items : [];
  const lines = ['Hello Amoura Beauty Express, I would like to place an order:', ''];
  for (const it of items) {
    lines.push(`• ${it.qty} x ${it.name} — ${money(it.price, order.currency)} each = ${money(Number(it.price) * Number(it.qty), order.currency)}`);
  }
  lines.push('');
  lines.push(`Total: ${money(order.total, order.currency)}`);
  lines.push(`Order #: ${order.order_number}`);
  lines.push(`Name: ${order.customer_name}`);
  lines.push(`Phone: ${order.customer_phone}`);
  lines.push(`Delivery address: ${order.delivery_address}`);
  return 'https://wa.me/' + whatsapp + '?text=' + encodeURIComponent(lines.join('\n'));
}

function publicUser(u) {
  return { id: u.id, name: u.name, email: u.email, role: u.role };
}

function publicProduct(p) {
  return {
    id: p.id,
    name: p.name,
    price: Number(p.price),
    currency: p.currency,
    category: p.category,
    description: p.description,
    sizes: p.sizes,
    colours: p.colours,
    image_data: p.image_data,
    sold_out: !!p.sold_out,
    created_at: p.created_at,
  };
}

function withWhatsApp(order, whatsapp) {
  return { ...order, total: Number(order.total), whatsapp_url: orderWhatsAppUrl(order, whatsapp) };
}

async function getSettings() {
  const r = await db.query('SELECT whatsapp, currency, tagline FROM settings WHERE id = 1');
  return r.rows[0] || { whatsapp: '2348162370372', currency: 'NGN', tagline: '' };
}

// ---------- Health ----------
app.get('/api/health', (req, res) => res.json({ ok: true }));

// ---------- Public settings ----------
app.get('/api/settings', async (req, res) => {
  try {
    res.json(await getSettings());
  } catch (e) {
    res.status(500).json({ error: 'Could not load settings.' });
  }
});

// ---------- Public products ----------
app.get('/api/products', async (req, res) => {
  try {
    const q = (req.query.q || '').toString().trim();
    const cat = (req.query.category || '').toString().trim();
    const params = [];
    let sql = 'SELECT * FROM products';
    const where = [];
    if (q) {
      params.push('%' + q + '%');
      where.push(`(name ILIKE $${params.length} OR description ILIKE $${params.length} OR category ILIKE $${params.length})`);
    }
    if (cat) {
      params.push(cat);
      where.push(`category = $${params.length}`);
    }
    if (where.length) sql += ' WHERE ' + where.join(' AND ');
    sql += ' ORDER BY created_at DESC';
    const r = await db.query(sql, params);
    res.json(r.rows.map(publicProduct));
  } catch (e) {
    res.status(500).json({ error: 'Could not load products.' });
  }
});

app.get('/api/products/:id', async (req, res) => {
  try {
    const r = await db.query('SELECT * FROM products WHERE id = $1', [req.params.id]);
    if (!r.rows.length) return res.status(404).json({ error: 'Product not found.' });
    res.json(publicProduct(r.rows[0]));
  } catch (e) {
    res.status(500).json({ error: 'Could not load product.' });
  }
});

// ---------- Customer auth ----------
app.post('/api/auth/register', async (req, res) => {
  try {
    const name = (req.body.name || '').toString().trim();
    const email = (req.body.email || '').toString().trim().toLowerCase();
    const password = (req.body.password || '').toString();
    if (!name) return res.status(400).json({ error: 'Please enter your name.' });
    if (!isValidEmail(email)) return res.status(400).json({ error: 'Please enter a valid email address.' });
    if (password.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters.' });
    const existing = await db.query('SELECT id FROM users WHERE email = $1', [email]);
    if (existing.rows.length) return res.status(400).json({ error: 'An account with this email already exists. Please log in.' });
    const hash = await auth.hashPassword(password);
    const r = await db.query(
      'INSERT INTO users (name, email, password_hash, role) VALUES ($1, $2, $3, $4) RETURNING id, name, email, role',
      [name, email, hash, 'customer']
    );
    auth.setAuthCookie(res, r.rows[0]);
    res.json({ ok: true, user: publicUser(r.rows[0]) });
  } catch (e) {
    res.status(500).json({ error: 'Could not create account. Please try again.' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const email = (req.body.email || '').toString().trim().toLowerCase();
    const password = (req.body.password || '').toString();
    const r = await db.query('SELECT * FROM users WHERE email = $1 AND role = $2', [email, 'customer']);
    if (!r.rows.length) return res.status(400).json({ error: 'No customer account with this email. Please create one.' });
    const ok = await auth.checkPassword(password, r.rows[0].password_hash);
    if (!ok) return res.status(400).json({ error: 'Wrong password. Please try again.' });
    auth.setAuthCookie(res, r.rows[0]);
    res.json({ ok: true, user: publicUser(r.rows[0]) });
  } catch (e) {
    res.status(500).json({ error: 'Could not log in. Please try again.' });
  }
});

app.post('/api/auth/logout', (req, res) => {
  auth.clearAuthCookie(res);
  res.json({ ok: true });
});

app.get('/api/auth/me', (req, res) => {
  const user = auth.readAuth(req);
  res.json({ user: user ? { id: user.id, name: user.name, email: user.email, role: user.role } : null });
});

// ---------- Owner auth ----------
app.get('/api/owner/exists', async (req, res) => {
  try {
    const r = await db.query("SELECT COUNT(*)::int AS n FROM users WHERE role = 'owner'");
    res.json({ exists: r.rows[0].n > 0 });
  } catch (e) {
    res.status(500).json({ error: 'Could not check owner setup.' });
  }
});

// One-time owner setup. Refused once an owner already exists.
app.post('/api/owner/setup', async (req, res) => {
  try {
    const count = await db.query("SELECT COUNT(*)::int AS n FROM users WHERE role = 'owner'");
    if (count.rows[0].n > 0) return res.status(400).json({ error: 'The owner account is already set up. Please log in.' });
    const name = (req.body.name || '').toString().trim() || 'Amoura Beauty Express';
    const email = (req.body.email || '').toString().trim().toLowerCase();
    const password = (req.body.password || '').toString();
    if (!isValidEmail(email)) return res.status(400).json({ error: 'Please enter a valid email address.' });
    if (password.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters.' });
    const hash = await auth.hashPassword(password);
    const r = await db.query(
      'INSERT INTO users (name, email, password_hash, role) VALUES ($1, $2, $3, $4) RETURNING id, name, email, role',
      [name, email, hash, 'owner']
    );
    auth.setAuthCookie(res, r.rows[0]);
    res.json({ ok: true, user: publicUser(r.rows[0]) });
  } catch (e) {
    if (e.code === '23505') return res.status(400).json({ error: 'An account with this email already exists.' });
    res.status(500).json({ error: 'Could not set up the owner account. Please try again.' });
  }
});

app.post('/api/owner/login', async (req, res) => {
  try {
    const email = (req.body.email || '').toString().trim().toLowerCase();
    const password = (req.body.password || '').toString();
    const r = await db.query('SELECT * FROM users WHERE email = $1 AND role = $2', [email, 'owner']);
    if (!r.rows.length) return res.status(400).json({ error: 'No owner account with this email.' });
    const ok = await auth.checkPassword(password, r.rows[0].password_hash);
    if (!ok) return res.status(400).json({ error: 'Wrong password. Please try again.' });
    auth.setAuthCookie(res, r.rows[0]);
    res.json({ ok: true, user: publicUser(r.rows[0]) });
  } catch (e) {
    res.status(500).json({ error: 'Could not log in. Please try again.' });
  }
});

// ---------- Orders (customer) ----------
app.post('/api/orders', auth.requireCustomer, async (req, res) => {
  try {
    const customerName = (req.body.customer_name || '').toString().trim();
    const customerPhone = (req.body.customer_phone || '').toString().trim();
    const deliveryAddress = (req.body.delivery_address || '').toString().trim();
    const rawItems = Array.isArray(req.body.items) ? req.body.items : [];
    if (!customerName) return res.status(400).json({ error: 'Please enter your name.' });
    if (!customerPhone) return res.status(400).json({ error: 'Please enter your phone number.' });
    if (!deliveryAddress) return res.status(400).json({ error: 'Please enter a delivery address.' });
    if (!rawItems.length) return res.status(400).json({ error: 'Your cart is empty.' });

    const settings = await getSettings();
    const items = [];
    let total = 0;
    let currency = settings.currency;
    for (const raw of rawItems) {
      const qty = Math.max(1, Math.min(99, parseInt(raw.qty, 10) || 1));
      const r = await db.query('SELECT * FROM products WHERE id = $1', [raw.product_id]);
      if (!r.rows.length) return res.status(400).json({ error: 'A product in your cart no longer exists.' });
      const p = r.rows[0];
      if (p.sold_out) return res.status(400).json({ error: `"${p.name}" is sold out. Please remove it from your cart.` });
      const price = Number(p.price);
      total += price * qty;
      currency = p.currency;
      items.push({ product_id: p.id, name: p.name, price, qty, image_data: p.image_data || '' });
    }
    total = Math.round(total * 100) / 100;

    const ins = await db.query(
      `INSERT INTO orders (order_number, customer_id, customer_name, customer_phone, delivery_address, items, total, currency, status)
       VALUES ('tmp', $1, $2, $3, $4, $5, $6, $7, 'new') RETURNING *`,
      [req.user.id, customerName, customerPhone, deliveryAddress, JSON.stringify(items), total, currency]
    );
    const order = ins.rows[0];
    const orderNumber = 'AE-' + (1000 + order.id);
    const upd = await db.query('UPDATE orders SET order_number = $1 WHERE id = $2 RETURNING *', [orderNumber, order.id]);
    const saved = upd.rows[0];
    res.json({ ok: true, order: withWhatsApp(saved, settings.whatsapp) });
  } catch (e) {
    res.status(500).json({ error: 'Could not place the order. Please try again.' });
  }
});

app.post('/api/orders/:id/cancel', auth.requireCustomer, async (req, res) => {
  try {
    const r = await db.query('SELECT * FROM orders WHERE id = $1 AND customer_id = $2', [req.params.id, req.user.id]);
    if (!r.rows.length) return res.status(404).json({ error: 'Order not found.' });
    const o = r.rows[0];
    if (o.status !== 'new') return res.status(400).json({ error: 'Only a new order can be cancelled.' });
    const upd = await db.query("UPDATE orders SET status = 'cancelled' WHERE id = $1 RETURNING *", [o.id]);
    const settings = await getSettings();
    res.json({ ok: true, order: withWhatsApp(upd.rows[0], settings.whatsapp) });
  } catch (e) {
    res.status(500).json({ error: 'Could not cancel the order. Please try again.' });
  }
});

app.get('/api/orders/mine', auth.requireCustomer, async (req, res) => {
  try {
    const settings = await getSettings();
    const r = await db.query('SELECT * FROM orders WHERE customer_id = $1 ORDER BY created_at DESC', [req.user.id]);
    res.json(r.rows.map((o) => withWhatsApp(o, settings.whatsapp)));
  } catch (e) {
    res.status(500).json({ error: 'Could not load your orders.' });
  }
});

// ---------- Admin: products ----------
function validateProduct(body, settings) {
  const name = (body.name || '').toString().trim();
  const price = Number(body.price);
  const currency = (body.currency || settings.currency || 'NGN').toString().toUpperCase();
  const category = (body.category || 'Clothes').toString().trim();
  const description = (body.description || '').toString().trim();
  const sizes = (body.sizes || '').toString().trim();
  const colours = (body.colours || '').toString().trim();
  const imageData = (body.image_data || '').toString();
  const soldOut = body.sold_out === true || body.sold_out === 'true';
  if (!name) return { error: 'Product name is required.' };
  if (!isFinite(price) || price <= 0) return { error: 'Please enter a valid price.' };
  if (!CURRENCIES.includes(currency)) return { error: 'Please choose a valid currency.' };
  if (!CATEGORIES.includes(category)) return { error: 'Please choose a valid category.' };
  if (imageData && !imageData.startsWith('data:image/')) return { error: 'The photo must be an image file.' };
  if (imageData && imageData.length > 2 * 1024 * 1024) return { error: 'The photo is too large. Please use a smaller photo.' };
  return { value: { name, price, currency, category, description, sizes, colours, image_data: imageData, sold_out: soldOut } };
}

app.get('/api/admin/products', auth.requireOwner, async (req, res) => {
  try {
    const r = await db.query('SELECT * FROM products ORDER BY created_at DESC');
    res.json(r.rows.map(publicProduct));
  } catch (e) {
    res.status(500).json({ error: 'Could not load products.' });
  }
});

app.post('/api/admin/products', auth.requireOwner, async (req, res) => {
  try {
    const settings = await getSettings();
    const v = validateProduct(req.body, settings);
    if (v.error) return res.status(400).json({ error: v.error });
    const p = v.value;
    const r = await db.query(
      `INSERT INTO products (name, price, currency, category, description, sizes, colours, image_data, sold_out)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [p.name, p.price, p.currency, p.category, p.description, p.sizes, p.colours, p.image_data, p.sold_out]
    );
    res.json({ ok: true, product: publicProduct(r.rows[0]) });
  } catch (e) {
    res.status(500).json({ error: 'Could not add the product. Please try again.' });
  }
});

app.put('/api/admin/products/:id', auth.requireOwner, async (req, res) => {
  try {
    const settings = await getSettings();
    const v = validateProduct(req.body, settings);
    if (v.error) return res.status(400).json({ error: v.error });
    const p = v.value;
    const r = await db.query(
      `UPDATE products SET name=$1, price=$2, currency=$3, category=$4, description=$5, sizes=$6, colours=$7, image_data=$8, sold_out=$9
       WHERE id=$10 RETURNING *`,
      [p.name, p.price, p.currency, p.category, p.description, p.sizes, p.colours, p.image_data, p.sold_out, req.params.id]
    );
    if (!r.rows.length) return res.status(404).json({ error: 'Product not found.' });
    res.json({ ok: true, product: publicProduct(r.rows[0]) });
  } catch (e) {
    res.status(500).json({ error: 'Could not update the product. Please try again.' });
  }
});

app.delete('/api/admin/products/:id', auth.requireOwner, async (req, res) => {
  try {
    const r = await db.query('DELETE FROM products WHERE id = $1 RETURNING id', [req.params.id]);
    if (!r.rows.length) return res.status(404).json({ error: 'Product not found.' });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: 'Could not delete the product. Please try again.' });
  }
});

// ---------- Admin: orders ----------
app.get('/api/admin/orders', auth.requireOwner, async (req, res) => {
  try {
    const settings = await getSettings();
    const r = await db.query(
      `SELECT o.*, u.email AS customer_email FROM orders o
       LEFT JOIN users u ON u.id = o.customer_id
       ORDER BY o.created_at DESC`
    );
    res.json(r.rows.map((o) => withWhatsApp(o, settings.whatsapp)));
  } catch (e) {
    res.status(500).json({ error: 'Could not load orders.' });
  }
});

app.put('/api/admin/orders/:id', auth.requireOwner, async (req, res) => {
  try {
    const status = (req.body.status || '').toString().trim();
    if (!ORDER_STATUSES.includes(status)) return res.status(400).json({ error: 'Invalid status.' });
    const r = await db.query('UPDATE orders SET status = $1 WHERE id = $2 RETURNING *', [status, req.params.id]);
    if (!r.rows.length) return res.status(404).json({ error: 'Order not found.' });
    const settings = await getSettings();
    res.json({ ok: true, order: withWhatsApp(r.rows[0], settings.whatsapp) });
  } catch (e) {
    res.status(500).json({ error: 'Could not update the order. Please try again.' });
  }
});

// ---------- Admin: settings ----------
app.put('/api/admin/settings', auth.requireOwner, async (req, res) => {
  try {
    const whatsapp = (req.body.whatsapp || '').toString().trim().replace(/[^0-9]/g, '');
    const currency = (req.body.currency || 'NGN').toString().toUpperCase();
    const tagline = (req.body.tagline || '').toString().trim().slice(0, 120);
    if (!whatsapp) return res.status(400).json({ error: 'Please enter a WhatsApp number.' });
    if (!CURRENCIES.includes(currency)) return res.status(400).json({ error: 'Please choose a valid currency.' });
    await db.query('UPDATE settings SET whatsapp = $1, currency = $2, tagline = $3 WHERE id = 1', [whatsapp, currency, tagline]);
    res.json({ ok: true, settings: { whatsapp, currency, tagline } });
  } catch (e) {
    res.status(500).json({ error: 'Could not save settings. Please try again.' });
  }
});

// ---------- Front-end ----------
app.use(express.static(path.join(__dirname, 'public'), {
  setHeaders: (res) => { res.setHeader('Cache-Control', 'no-store'); }
}));
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// ---------- Start ----------
db.initDb()
  .then(() => {
    app.listen(PORT, () => console.log(`Amoura Beauty Express listening on port ${PORT}`));
  })
  .catch((err) => {
    console.error('Failed to initialise the database:', err.message);
    process.exit(1);
  });
