// End-to-end test for the Amoura shop, run against a local server.
// Usage: USE_PG_MEM=1 JWT_SECRET=test-secret node server.js &
//        node test-local.js [baseUrl]
// Exits 0 only if every check passes. Uses test data only.
const BASE = process.argv[2] || 'http://localhost:3000';

const TINY_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

let passed = 0;
let failed = 0;
function check(name, cond, extra) {
  if (cond) { passed++; console.log('PASS  ' + name); }
  else { failed++; console.log('FAIL  ' + name + (extra ? ' — ' + extra : '')); }
}

// Minimal cookie jar per session.
function makeSession() {
  const jar = {};
  return {
    async req(method, path, body) {
      const headers = { 'Content-Type': 'application/json' };
      const cookie = Object.entries(jar).map(([k, v]) => k + '=' + v).join('; ');
      if (cookie) headers.Cookie = cookie;
      const res = await fetch(BASE + path, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const setCookie = res.headers.get('set-cookie');
      if (setCookie) {
        const m = setCookie.match(/amoura_token=([^;]+)/);
        if (m) jar.amoura_token = m[1];
        if (/amoura_token=;/.test(setCookie)) delete jar.amoura_token;
      }
      let data = {};
      try { data = await res.json(); } catch (e) {}
      return { status: res.status, data };
    },
  };
}

async function main() {
  const anon = makeSession();
  const owner = makeSession();
  const customer = makeSession();

  let r;

  r = await anon.req('GET', '/api/health');
  check('health ok', r.status === 200 && r.data.ok === true, JSON.stringify(r.data));

  r = await anon.req('GET', '/api/settings');
  check('settings: whatsapp is 2348162370372', r.data.whatsapp === '2348162370372', JSON.stringify(r.data));
  check('settings: currency NGN', r.data.currency === 'NGN', JSON.stringify(r.data));

  r = await anon.req('GET', '/api/products');
  check('shop starts empty', r.status === 200 && Array.isArray(r.data) && r.data.length === 0, JSON.stringify(r.data));

  r = await anon.req('GET', '/api/owner/exists');
  check('no owner yet', r.data.exists === false, JSON.stringify(r.data));

  r = await owner.req('POST', '/api/owner/setup', { name: 'Test Owner', email: 'owner@test.com', password: 'ownerpass123' });
  check('owner setup creates owner', r.status === 200 && r.data.user && r.data.user.role === 'owner', JSON.stringify(r.data));

  r = await anon.req('POST', '/api/owner/setup', { name: 'Second', email: 'owner2@test.com', password: 'ownerpass123' });
  check('second owner setup refused', r.status === 400, JSON.stringify(r.data));

  r = await anon.req('POST', '/api/owner/login', { email: 'owner@test.com', password: 'wrongpass' });
  check('owner login wrong password rejected', r.status === 400, JSON.stringify(r.data));

  r = await owner.req('POST', '/api/owner/login', { email: 'owner@test.com', password: 'ownerpass123' });
  check('owner login works', r.status === 200 && r.data.user && r.data.user.role === 'owner', JSON.stringify(r.data));

  r = await owner.req('POST', '/api/admin/products', {
    name: 'Test Ankara Dress', price: 15000, currency: 'NGN', category: 'Clothes',
    description: 'A beautiful test dress.', sizes: 'S, M, L', colours: 'Red, Blue',
    image_data: TINY_PNG, sold_out: false,
  });
  check('owner posts a product with photo', r.status === 200 && r.data.product && r.data.product.id, JSON.stringify(r.data));
  const productId = r.data.product && r.data.product.id;

  r = await anon.req('GET', '/api/products');
  check('product appears in public shop', r.status === 200 && r.data.length === 1 && r.data[0].name === 'Test Ankara Dress', JSON.stringify(r.data));
  check('product photo stored', r.data[0] && r.data[0].image_data === TINY_PNG, 'image missing');

  r = await customer.req('POST', '/api/auth/register', { name: 'Test Buyer', email: 'buyer@test.com', password: 'buyerpass123' });
  check('customer registers', r.status === 200 && r.data.user && r.data.user.role === 'customer', JSON.stringify(r.data));

  r = await anon.req('POST', '/api/auth/register', { name: 'Again', email: 'buyer@test.com', password: 'buyerpass123' });
  check('duplicate customer email refused', r.status === 400, JSON.stringify(r.data));

  r = await anon.req('POST', '/api/auth/login', { email: 'buyer@test.com', password: 'wrongpass' });
  check('customer login wrong password rejected', r.status === 400, JSON.stringify(r.data));

  r = await anon.req('POST', '/api/orders', {
    customer_name: 'Nobody', customer_phone: '08000000000', delivery_address: 'Nowhere',
    items: [{ product_id: productId, qty: 1 }],
  });
  check('order without login rejected', r.status === 401, JSON.stringify(r.data));

  r = await customer.req('POST', '/api/admin/products', {
    name: 'Sneaky', price: 100, currency: 'NGN', category: 'Clothes', description: '', sizes: '', colours: '', image_data: '', sold_out: false,
  });
  check('customer cannot add products', r.status === 403, JSON.stringify(r.data));

  r = await customer.req('POST', '/api/orders', {
    customer_name: 'Test Buyer', customer_phone: '08031234567', delivery_address: '12 Test Street, Lagos',
    items: [{ product_id: productId, qty: 2 }],
  });
  check('customer places an order', r.status === 200 && r.data.order && r.data.order.order_number, JSON.stringify(r.data));
  const order = r.data.order || {};
  check('order number is AE-1001', order.order_number === 'AE-1001', order.order_number);
  check('order total is 30000 for 2 x 15000', Number(order.total) === 30000, JSON.stringify(order.total));
  check('order WhatsApp link uses 2348162370372', typeof order.whatsapp_url === 'string' && order.whatsapp_url.includes('2348162370372'), order.whatsapp_url);
  check('order WhatsApp link carries order number', typeof order.whatsapp_url === 'string' && order.whatsapp_url.includes('AE-1001'), order.whatsapp_url);
  const orderId = order.id;

  r = await customer.req('GET', '/api/orders/mine');
  check('customer sees exactly her order', r.status === 200 && r.data.length === 1 && r.data[0].order_number === 'AE-1001', JSON.stringify(r.data));

  r = await owner.req('GET', '/api/admin/orders');
  check('owner sees the order', r.status === 200 && r.data.length === 1 && r.data[0].order_number === 'AE-1001', JSON.stringify(r.data));
  check('owner sees customer email', r.data[0] && r.data[0].customer_email === 'buyer@test.com', JSON.stringify(r.data && r.data[0]));

  r = await owner.req('PUT', '/api/admin/orders/' + orderId, { status: 'confirmed' });
  check('owner marks order confirmed', r.status === 200 && r.data.order && r.data.order.status === 'confirmed', JSON.stringify(r.data));

  r = await owner.req('PUT', '/api/admin/products/' + productId, {
    name: 'Test Ankara Dress', price: 15000, currency: 'NGN', category: 'Clothes',
    description: 'A beautiful test dress.', sizes: 'S, M, L', colours: 'Red, Blue',
    image_data: TINY_PNG, sold_out: true,
  });
  check('owner marks product sold out', r.status === 200 && r.data.product && r.data.product.sold_out === true, JSON.stringify(r.data));

  r = await customer.req('POST', '/api/orders', {
    customer_name: 'Test Buyer', customer_phone: '08031234567', delivery_address: '12 Test Street, Lagos',
    items: [{ product_id: productId, qty: 1 }],
  });
  check('sold-out product cannot be ordered', r.status === 400, JSON.stringify(r.data));

  r = await owner.req('PUT', '/api/admin/settings', { tagline: 'Test tagline', whatsapp: '2348162370372', currency: 'NGN' });
  check('owner saves settings', r.status === 200 && r.data.settings && r.data.settings.tagline === 'Test tagline', JSON.stringify(r.data));

  r = await anon.req('GET', '/api/settings');
  check('settings change is public', r.data.tagline === 'Test tagline', JSON.stringify(r.data));

  r = await customer.req('GET', '/api/auth/me');
  check('customer session persists', r.data.user && r.data.user.role === 'customer', JSON.stringify(r.data));

  console.log('\n' + passed + ' passed, ' + failed + ' failed.');
  process.exit(failed ? 1 : 0);
}

main().catch((e) => { console.error('Test crashed:', e); process.exit(1); });
