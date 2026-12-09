import multer from 'multer';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const uploadDir = path.join(__dirname, '../../uploads');
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => {
    const unique = Date.now() + '-' + Math.round(Math.random() * 1e9);
    cb(null, unique + path.extname(file.originalname));
  }
});

const fileFilter = (req, file, cb) => {
  const ext = path.extname(file.originalname).toLowerCase();
  if (file.fieldname === 'pdf') {
    if (ext === '.pdf') cb(null, true);
    else cb(new Error('Only PDF files allowed for Additional PDF'), false);
    return;
  }
  const allowed = ['.pdf', '.doc', '.docx'];
  if (allowed.includes(ext)) cb(null, true);
  else cb(new Error('Only PDF and Word documents allowed'), false);
};

export const MAX_TOTAL_UPLOAD_BYTES = 40 * 1024 * 1024;

export const upload = multer({ storage, fileFilter, limits: { fileSize: MAX_TOTAL_UPLOAD_BYTES } });

export const runUpload = (req, res) => new Promise((resolve, reject) => {
  upload.fields([
    { name: 'prd', maxCount: 1 },
    { name: 'trd', maxCount: 1 },
    { name: 'pdf', maxCount: 1 }
  ])(req, res, (err) => {
    if (err) return reject(err);
    const allFiles = Object.values(req.files || {}).flat();
    const totalSize = allFiles.reduce((sum, f) => sum + (f.size || 0), 0);
    if (totalSize > MAX_TOTAL_UPLOAD_BYTES) {
      for (const f of allFiles) {
        if (f.path) fs.unlink(f.path, () => {});
      }
      return reject(new Error('Total combined size of all documents must not exceed 40 MB'));
    }
    resolve();
  });
});
