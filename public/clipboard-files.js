'use strict';

// Clipboard paste helpers shared by the browser paste handlers and Node tests.
// A paste can contain plain text, rich HTML, spreadsheet cells and an image
// preview all at once, so real text/tables must win over the file preview.
(function (root) {
  const MAX_BYTES = 25 * 1024 * 1024;
  const MAX_FILES = 10;
  const IMAGE_EXTENSIONS = new Set([
    '.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp', '.heic', '.heif',
  ]);
  const MIME_EXTENSIONS = {
    'image/png': '.png',
    'image/jpeg': '.jpg',
    'image/gif': '.gif',
    'image/webp': '.webp',
    'image/bmp': '.bmp',
    'image/heic': '.heic',
    'image/heif': '.heif',
    'application/pdf': '.pdf',
  };
  const MIME_KINDS = {
    'image/png': 'image',
    'image/jpg': 'image',
    'image/jpeg': 'image',
    'image/gif': 'image',
    'image/webp': 'image',
    'image/bmp': 'image',
    'image/heic': 'image',
    'image/heif': 'image',
    'application/pdf': 'pdf',
  };

  function extensionOf(name) {
    const match = /\.([a-z0-9]+)$/i.exec(String(name || ''));
    return match ? `.${match[1].toLowerCase()}` : '';
  }

  function fileKind(file) {
    if (!file) return '';
    const type = String(file.type || '').toLowerCase();
    if (MIME_KINDS[type]) return MIME_KINDS[type];
    if (type && type !== 'application/octet-stream') return '';
    const ext = extensionOf(file.name);
    if (ext === '.pdf') return 'pdf';
    if (IMAGE_EXTENSIONS.has(ext)) return 'image';
    return '';
  }

  function decodeEntities(text) {
    return String(text || '')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;|&apos;/gi, "'")
      .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
      .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCharCode(parseInt(code, 16)))
      .replace(/&amp;/gi, '&');
  }

  function htmlHasMeaningfulContent(html) {
    const source = String(html || '');
    if (!source) return false;
    const cleaned = source
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<(script|style|head|title)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ');
    if (/<table[\s>]/i.test(cleaned)) return true;
    const text = decodeEntities(cleaned.replace(/<[^>]*>/g, ' '))
      .replace(/\s+/g, ' ')
      .trim();
    return text.length > 0;
  }

  function htmlHasImage(html) {
    return /<img\b/i.test(String(html || ''));
  }

  function cleanClipboardLine(line) {
    let value = String(line || '').trim();
    if (value.length >= 2 && ((value[0] === '"' && value.at(-1) === '"')
      || (value[0] === '\'' && value.at(-1) === '\''))) {
      value = value.slice(1, -1);
    }
    if (/^file:\/\//i.test(value)) {
      try {
        value = decodeURIComponent(new URL(value).pathname);
      } catch { /* keep the raw value */ }
    }
    return value.replace(/\\/g, '/');
  }

  function plainIsFileMetadataOnly(plain, files) {
    const lines = String(plain || '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    if (!lines.length) return true;
    const names = new Set();
    for (const file of files || []) {
      const name = String(file && file.name || '').toLowerCase();
      if (name) names.add(name);
    }
    if (!names.size) return false;
    return lines.every((line) => {
      const cleaned = cleanClipboardLine(line);
      const base = cleaned.split('/').pop().toLowerCase();
      return names.has(base.toLowerCase()) || names.has(cleaned.toLowerCase());
    });
  }

  function clipboardHasMeaningfulText({ html, plain, files }) {
    if (htmlHasMeaningfulContent(html)) return true;
    const text = String(plain || '').trim();
    if (!text) return false;
    if (plainIsFileMetadataOnly(text, files)) return false;
    const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    if (lines.length === 1 && (/^https?:\/\/\S+$/i.test(lines[0]) || /^data:image\//i.test(lines[0]))) {
      const allImages = (files || []).length > 0 && files.every((file) => fileKind(file) === 'image');
      if (allImages && (htmlHasImage(html) || !String(html || '').trim())) return false;
    }
    return true;
  }

  function pad(value) {
    return String(value).padStart(2, '0');
  }

  function timestamp(now) {
    const date = now instanceof Date ? now : new Date(now || Date.now());
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} `
      + `${pad(date.getHours())}.${pad(date.getMinutes())}.${pad(date.getSeconds())}`;
  }

  function generatedName(file, kind, now) {
    const stamp = timestamp(now);
    if (kind === 'pdf') return `Pasted document ${stamp}.pdf`;
    const type = String(file && file.type || '').toLowerCase();
    const ext = MIME_EXTENSIONS[type] || (IMAGE_EXTENSIONS.has(extensionOf(file && file.name)) ? extensionOf(file.name) : '.png');
    return `Pasted image ${stamp}${ext}`;
  }

  function needsGeneratedName(file, kind) {
    const name = String(file && file.name || '').trim();
    if (!name || /^blob$/i.test(name)) return true;
    if (kind === 'image' && /^image\.(png|jpe?g|gif|webp|bmp|heic|heif)$/i.test(name)) return true;
    if (kind === 'pdf' && /^(document|file)\.pdf$/i.test(name)) return true;
    return false;
  }

  function uniqueName(name, used) {
    if (!used.has(name.toLowerCase())) {
      used.add(name.toLowerCase());
      return name;
    }
    const ext = extensionOf(name);
    const stem = ext ? name.slice(0, -ext.length) : name;
    let index = 2;
    let next = `${stem} (${index})${ext}`;
    while (used.has(next.toLowerCase())) {
      index += 1;
      next = `${stem} (${index})${ext}`;
    }
    used.add(next.toLowerCase());
    return next;
  }

  function renamedFile(file, name) {
    if (file.name === name) return file;
    try {
      return new File([file], name, {
        type: file.type || '',
        lastModified: file.lastModified || Date.now(),
      });
    } catch {
      // Fallback for older browsers without the File constructor. The server
      // uses originalname from multipart, so tests/browsers with File work.
      try {
        Object.defineProperty(file, 'name', { value: name, configurable: true });
      } catch { /* keep the original */ }
      return file;
    }
  }

  function planPaste({
    html = '', plain = '', files = [], batchCount = 0, maxFiles = MAX_FILES,
    maxBytes = MAX_BYTES, now = new Date(), reservedNames = [],
  } = {}) {
    const all = Array.from(files || []);
    const supported = all.filter((file) => fileKind(file));
    const result = { useText: true, files: [], rejected: [] };
    if (!supported.length) return result;
    if (clipboardHasMeaningfulText({ html, plain, files: all })) return result;

    result.useText = false;
    for (const file of all) {
      if (!fileKind(file)) result.rejected.push({ file, reason: 'type' });
    }
    let slots = Math.max(0, maxFiles - Math.max(0, Number(batchCount) || 0));
    const used = new Set((reservedNames || []).map((name) => String(name || '').toLowerCase()).filter(Boolean));
    for (const file of supported) {
      const kind = fileKind(file);
      if ((file.size || 0) <= 0) {
        result.rejected.push({ file, reason: 'empty' });
        continue;
      }
      if ((file.size || 0) > maxBytes) {
        result.rejected.push({ file, reason: 'size' });
        continue;
      }
      if (slots <= 0) {
        result.rejected.push({ file, reason: 'limit' });
        continue;
      }
      slots -= 1;
      const original = needsGeneratedName(file, kind) ? generatedName(file, kind, now) : file.name;
      const name = uniqueName(original, used);
      result.files.push(renamedFile(file, name));
    }
    return result;
  }

  const api = {
    MAX_BYTES,
    MAX_FILES,
    clipboardHasMeaningfulText,
    fileKind,
    htmlHasMeaningfulContent,
    planPaste,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.WorkspaceClipboardFiles = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
