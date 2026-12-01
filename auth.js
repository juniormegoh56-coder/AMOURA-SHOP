// Auth helpers: salted password hashing (bcrypt) and JWT sessions
// carried in an httpOnly cookie. No password is ever stored in plain text.
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const COOKIE_NAME = 'amoura_token';
const SESSION_DAYS = 30;

function getSecret() {
  const s = process.env.JWT_SECRET;
  if (!s) throw new Error('JWT_SECRET is not set.');
  return s;
}

async function hashPassword(password) {
  return bcrypt.hash(password, 10);
}

async function checkPassword(password, hash) {
  return bcrypt.compare(password, hash);
}

function signToken(user) {
  return jwt.sign(
    { id: user.id, email: user.email, role: user.role, name: user.name },
    getSecret(),
    { expiresIn: SESSION_DAYS + 'd' }
  );
}

function setAuthCookie(res, user) {
  const token = signToken(user);
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: SESSION_DAYS * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

function clearAuthCookie(res) {
  res.clearCookie(COOKIE_NAME, { path: '/' });
}

function readAuth(req) {
  const token = req.cookies && req.cookies[COOKIE_NAME];
  if (!token) return null;
  try {
    return jwt.verify(token, getSecret());
  } catch (e) {
    return null;
  }
}

// Any logged-in user (customer or owner).
function requireAuth(req, res, next) {
  const user = readAuth(req);
  if (!user) return res.status(401).json({ error: 'Please log in or create an account to continue.' });
  req.user = user;
  next();
}

// Only the shop owner.
function requireOwner(req, res, next) {
  const user = readAuth(req);
  if (!user) return res.status(401).json({ error: 'Please log in.' });
  if (user.role !== 'owner') return res.status(403).json({ error: 'Owner login required.' });
  req.user = user;
  next();
}

// Only a logged-in customer.
function requireCustomer(req, res, next) {
  const user = readAuth(req);
  if (!user) return res.status(401).json({ error: 'Please log in or create an account to place an order.' });
  if (user.role !== 'customer') return res.status(403).json({ error: 'Customer login required.' });
  req.user = user;
  next();
}

module.exports = {
  COOKIE_NAME,
  hashPassword,
  checkPassword,
  setAuthCookie,
  clearAuthCookie,
  readAuth,
  requireAuth,
  requireOwner,
  requireCustomer,
};
