import fs from 'node:fs/promises';
import { pool } from '../src/config/db.js';

await pool.query(await fs.readFile(new URL('../schema.sql', import.meta.url), 'utf8'));
console.log('Database schema ready');
await pool.end();
