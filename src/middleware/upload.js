import multer from 'multer';
import path from 'node:path';
import crypto from 'node:crypto';
import { config } from '../config/index.js';

const ALLOWED = new Set(['image/jpeg', 'image/png', 'image/webp']);
const fileFilter = (_req, file, cb) => {
  if (!ALLOWED.has(file.mimetype)) {
    const err = new Error('Only JPEG, PNG or WebP images are allowed');
    err.status = 400;
    return cb(err);
  }
  cb(null, true);
};

// Scanner: keep in memory, forwarded to the AI service, never stored
export const scanUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.maxImageBytes, files: 1 },
  fileFilter,
});

// Admin: stored on disk under /uploads
export const adminImageUpload = multer({
  storage: multer.diskStorage({
    destination: path.resolve('uploads'),
    filename: (_req, file, cb) => {
      const ext = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' }[file.mimetype];
      cb(null, `${crypto.randomUUID()}${ext}`);
    },
  }),
  limits: { fileSize: config.maxImageBytes, files: 1 },
  fileFilter,
});

// Check real file signature, not only the client-sent mimetype
export function hasValidImageSignature(buf) {
  if (!buf || buf.length < 12) return false;
  const jpeg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const png = buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const webp = buf.subarray(0, 4).toString() === 'RIFF' && buf.subarray(8, 12).toString() === 'WEBP';
  return jpeg || png || webp;
}
