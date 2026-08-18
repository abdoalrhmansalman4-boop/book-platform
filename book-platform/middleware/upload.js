const path = require('path');
const crypto = require('crypto');
const multer = require('multer');

const COVER_DIR = path.join(__dirname, '..', 'public', 'uploads', 'covers');
const AVATAR_DIR = path.join(__dirname, '..', 'public', 'uploads', 'avatars');
const PRIVATE_DIR = path.join(__dirname, '..', 'storage', 'private');

const IMAGE_TYPES = ['.jpg', '.jpeg', '.png', '.webp'];
const DOCUMENT_TYPES = ['.pdf', '.epub', '.txt', '.docx'];

const MAX_IMAGE_SIZE = 5 * 1024 * 1024; // 5MB
const MAX_DOCUMENT_SIZE = 50 * 1024 * 1024; // 50MB

function safeName(originalName) {
  const ext = path.extname(originalName).toLowerCase();
  const random = crypto.randomBytes(12).toString('hex');
  return `${Date.now()}-${random}${ext}`;
}

function makeStorage(destDir) {
  return multer.diskStorage({
    destination: (req, file, cb) => cb(null, destDir),
    filename: (req, file, cb) => cb(null, safeName(file.originalname)),
  });
}

function imageFilter(req, file, cb) {
  const ext = path.extname(file.originalname).toLowerCase();
  if (!IMAGE_TYPES.includes(ext)) {
    return cb(new Error('INVALID_IMAGE_TYPE'));
  }
  cb(null, true);
}

function documentFilter(req, file, cb) {
  const ext = path.extname(file.originalname).toLowerCase();
  if (!DOCUMENT_TYPES.includes(ext)) {
    return cb(new Error('INVALID_DOCUMENT_TYPE'));
  }
  cb(null, true);
}

const uploadAvatar = multer({
  storage: makeStorage(AVATAR_DIR),
  fileFilter: imageFilter,
  limits: { fileSize: MAX_IMAGE_SIZE },
});

// A single multer instance that routes by fieldname: 'cover_image' goes to the
// public covers folder (image types only), 'content_file' goes to private
// storage (document types only). Multer can only parse a multipart body once
// per request, so book/article forms must use one combined uploader instead
// of chaining two separate multer middlewares.
const bookOrArticleStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, file.fieldname === 'cover_image' ? COVER_DIR : PRIVATE_DIR);
  },
  filename: (req, file, cb) => cb(null, safeName(file.originalname)),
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
  storage: bookOrArticleStorage,
  fileFilter: bookOrArticleFilter,
  limits: { fileSize: MAX_DOCUMENT_SIZE },
}).fields([
  { name: 'cover_image', maxCount: 1 },
  { name: 'content_file', maxCount: 1 },
]);

module.exports = {
  uploadAvatar,
  uploadContentForm,
  PRIVATE_DIR,
  COVER_DIR,
  AVATAR_DIR,
};
