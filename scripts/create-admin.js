// Usage: node scripts/create-admin.js "Full Name" admin@mail.com StrongPassword123
import bcrypt from 'bcryptjs';
import { pool } from '../src/config/db.js';

const [name, email, password] = process.argv.slice(2);
if (!name || !email || !password || password.length < 8) {
  console.error('Usage: node scripts/create-admin.js "Full Name" email password(min 8)');
  process.exit(1);
}
const hash = await bcrypt.hash(password, 12);
await pool.query(
  `INSERT INTO users (full_name, email, password_hash, role) VALUES ($1,$2,$3,'admin')
   ON CONFLICT (email) DO UPDATE SET role = 'admin', password_hash = EXCLUDED.password_hash`,
  [name, email.toLowerCase(), hash]
);
console.log(`Admin ready: ${email}`);
await pool.end();
