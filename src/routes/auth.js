import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { query } from '../config/db.js';
import { config } from '../config/index.js';

const router = Router();
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const sign = (user) =>
  jwt.sign({ id: user.id, role: user.role }, config.jwtSecret, { expiresIn: config.jwtExpiresIn });

router.post('/register', async (req, res) => {
  const { full_name, email, password } = req.body || {};
  if (!full_name || !EMAIL_RE.test(email || '') || (password || '').length < 8) {
    return res.status(400).json({ error: 'full_name, valid email and password (min 8 chars) are required' });
  }
  const hash = await bcrypt.hash(password, 12);
  try {
    // role is always 'user' here; admins are created via script only
    const { rows } = await query(
      `INSERT INTO users (full_name, email, password_hash) VALUES ($1,$2,$3)
       RETURNING id, full_name, email, role, points`,
      [full_name.trim(), email.toLowerCase(), hash]
    );
    res.status(201).json({ user: rows[0], token: sign(rows[0]) });
  } catch (e) {
    if (e.code === '23505') return res.status(409).json({ error: 'Email already registered' });
    throw e;
  }
});

router.post('/login', async (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) return res.status(400).json({ error: 'email and password are required' });
  const { rows } = await query('SELECT * FROM users WHERE email = $1', [email.toLowerCase()]);
  const user = rows[0];
  const ok = user && (await bcrypt.compare(password, user.password_hash));
  if (!ok) return res.status(401).json({ error: 'Invalid email or password' });
  res.json({
    token: sign(user),
    user: { id: user.id, full_name: user.full_name, email: user.email, role: user.role, points: user.points },
  });
});

export default router;
