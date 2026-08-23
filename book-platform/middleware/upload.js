const path = require('path');
const multer = require('multer');

const IMAGE_TYPES = ['.jpg', '.jpeg', '.png', '.webp'];
const DOCUMENT_TYPES = ['.pdf', '.epub', '.txt', '.docx'];

const MAX_IMAGE_SIZE = 4 * 1024 * 1024; // 4MB — keeps the free Turso storage quota healthy
const MAX_DOCUMENT_SIZE = 20 * 1024 * 1024; // 20MB

const IMAGE_MIME = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };
const DOCUMENT_MIME = {
  '.pdf': 'application/pdf',
  '.epub': 'application/epub+zip',
  '.txt': 'text/plain',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

function mimeFor(originalName) {
  const ext = path.extname(originalName).toLowerCase();
  return IMAGE_MIME[ext] || DOCUMENT_MIME[ext] || 'application/octet-stream';
}

// Files are kept in memory only long enough to be written into the database
// as a BLOB — nothing touches local disk, so nothing is lost on redeploy.
const memoryStorage = multer.memoryStorage();

function avatarFilter(req, file, cb) {
  const ext = path.extname(file.originalname).toLowerCase();
  return IMAGE_TYPES.includes(ext) ? cb(null, true) : cb(new Error('INVALID_IMAGE_TYPE'));
}

const uploadAvatar = multer({
  storage: memoryStorage,
  fileFilter: avatarFilter,
  limits: { fileSize: MAX_IMAGE_SIZE },
});

function bookOrArticleFilter(req, file, cb) {
  const ext = path.extname(file.originalname).toLowerCase();
  if (file.fieldname === 'cover_image') {
    return IMAGE_TYPES.includes(ext) ? cb(null, true) : cb(new Error('INVALID_IMAGE_TYPE'));
  }
  if (file.fieldname === 'content_file') {
    return DOCUMENT_TYPES.includes(ext) ? cb(null, true) : cb(new Error('INVALID_DOCUMENT_TYPE'));
  }
  cb(new Error('UNKNOWN_FIELD'));
}

const uploadContentForm = multer({
  storage: memoryStorage,
  fileFilter: bookOrArticleFilter,
  limits: { fileSize: MAX_DOCUMENT_SIZE },
}).fields([
  { name: 'cover_image', maxCount: 1 },
  { name: 'content_file', maxCount: 1 },
]);

module.exports = { uploadAvatar, uploadContentForm, mimeFor };
