const fs = require('fs');
const path = require('path');
const { normalizeMode } = require('./speech');

function fileFor(dataDir) {
  return path.join(dataDir, 'settings.json');
}

function defaults() {
  return {
    name: 'Pip',
    roam: true,
    speech: 'normal',
    alwaysOnTop: true,
    clickThrough: true,
    launchAtLogin: false,
    apiKey: '',
    repoDir: '',
    lastBounds: null,
    autoUpdate: true,
  };
}

// Window position is a main-process concern; keep it out of publicView().
function normalizeBounds(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (!Number.isFinite(raw.x) || !Number.isFinite(raw.y)) return null;
  return { x: Math.round(raw.x), y: Math.round(raw.y) };
}

function normalize(raw) {
  const base = defaults();
  if (!raw || typeof raw !== 'object') return base;
  const name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 24) : base.name;
  return {
    name,
    roam: raw.roam !== false,
    speech: normalizeMode(raw.speech),
    alwaysOnTop: raw.alwaysOnTop !== false,
    clickThrough: raw.clickThrough !== false,
    launchAtLogin: Boolean(raw.launchAtLogin),
    apiKey: typeof raw.apiKey === 'string' ? raw.apiKey.trim() : '',
    repoDir: typeof raw.repoDir === 'string' ? raw.repoDir.trim() : '',
    lastBounds: normalizeBounds(raw.lastBounds),
    autoUpdate: raw.autoUpdate !== false,
  };
}

function defaultCodec() {
  let safe = null;
  try {
    const electron = require('electron');
    if (electron && typeof electron === 'object' && electron.safeStorage) {
      safe = electron.safeStorage;
    }
  } catch {
    /* not running inside Electron */
  }
  if (!safe || typeof safe.isEncryptionAvailable !== 'function') return null;
  try {
    if (!safe.isEncryptionAvailable()) return null;
  } catch {
    return null;
  }
  return {
    encrypt: (plain) => safe.encryptString(plain).toString('base64'),
    decrypt: (encoded) => safe.decryptString(Buffer.from(encoded, 'base64')),
  };
}

function writeJsonAtomic(filePath, data) {
  const tmp = `${filePath}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
    fs.renameSync(tmp, filePath);
  } catch (err) {
    try {
      fs.unlinkSync(tmp);
    } catch {
      /* ignore cleanup errors */
    }
    throw err;
  }
}

function load(dataDir, opts = {}) {
  try {
    const raw = JSON.parse(fs.readFileSync(fileFor(dataDir), 'utf8'));
    const next = normalize(raw);
    const codec = opts.codec === undefined ? defaultCodec() : opts.codec;
    if (raw && typeof raw.apiKeyEncrypted === 'string' && raw.apiKeyEncrypted && !next.apiKey && codec) {
      try {
        next.apiKey = String(codec.decrypt(raw.apiKeyEncrypted)).trim();
      } catch {
        next.apiKey = '';
      }
    }
    return next;
  } catch {
    return defaults();
  }
}

function persist(dataDir, settings, opts = {}) {
  const next = normalize(settings);
  const codec = opts.codec === undefined ? defaultCodec() : opts.codec;
  const onDisk = { ...next };
  if (next.apiKey && codec) {
    delete onDisk.apiKey;
    onDisk.apiKeyEncrypted = codec.encrypt(next.apiKey);
  }
  fs.mkdirSync(dataDir, { recursive: true });
  writeJsonAtomic(fileFor(dataDir), onDisk);
  return next;
}

// What the renderer is allowed to see — never ship the raw key.
function publicView(settings) {
  return {
    name: settings.name,
    roam: settings.roam,
    speech: settings.speech,
    alwaysOnTop: settings.alwaysOnTop,
    clickThrough: settings.clickThrough !== false,
    launchAtLogin: settings.launchAtLogin,
    repoDir: settings.repoDir,
    autoUpdate: settings.autoUpdate !== false,
    hasApiKey: Boolean(settings.apiKey || process.env.XAI_API_KEY),
  };
}

module.exports = { fileFor, defaults, normalize, load, persist, publicView };
