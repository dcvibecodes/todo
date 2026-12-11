'use strict';

(function (root) {
  function normalizeNewlines(text) {
    return String(text == null ? '' : text).replace(/\r\n?/g, '\n');
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // Convert clipboard/dictation plain text into editor HTML. A single newline
  // stays a soft line break; a blank line becomes a real empty paragraph, so
  // pasted paragraphs keep the same boundaries as pressing Enter. Text without
  // newlines stays inline (no paragraph wrapper).
  function textToHtml(text) {
    const lf = normalizeNewlines(text);
    if (!lf) return '';
    if (!lf.includes('\n')) return escapeHtml(lf);
    if (!/\n{2,}/.test(lf)) return escapeHtml(lf).replace(/\n/g, '<br>');
    const parts = [];
    let paragraph = [];
    const flush = () => {
      if (!paragraph.length) return;
      parts.push(`<p>${paragraph.map(escapeHtml).join('<br>')}</p>`);
      paragraph = [];
    };
    for (const line of lf.split('\n')) {
      if (line === '') {
        flush();
        parts.push('<p><br></p>');
      } else {
        paragraph.push(line);
      }
    }
    flush();
    return parts.join('');
  }

  // Kept for callers that only need newline normalization.
  function normalizePastedParagraphs(text) {
    return normalizeNewlines(text);
  }

  // Clipboard HTML allowlist. It mirrors the tags safeNoteHtml/normalizeNoteHtml
  // keep in app.js so pasted markup survives the save round trip unchanged.
  const TAG_MAP = {
    p: 'p',
    div: 'p',
    h1: 'h1',
    h2: 'h2',
    h3: 'h3',
    b: 'strong',
    strong: 'strong',
    i: 'em',
    em: 'em',
    u: 'u',
    s: 's',
    strike: 's',
    del: 's',
    a: 'a',
    ul: 'ul',
    ol: 'ol',
    li: 'li',
    blockquote: 'blockquote',
    pre: 'pre',
    code: 'code',
    br: 'br',
    hr: 'hr',
  };
  const VOID_TAGS = new Set(['br', 'hr']);
  // A block never nests inside an open <p>; close the paragraph first, exactly
  // as the browser's own fragment parser would, so the output stays valid.
  const BLOCK_TAGS = new Set(['p', 'h1', 'h2', 'h3', 'ul', 'ol', 'li', 'blockquote', 'pre', 'hr']);
  const TAG_NAME = '[a-zA-Z][a-zA-Z0-9:-]*';
  const ATTR_CHUNK = '(?:[^>"\']|"[^"]*"|\'[^\']*\')*';
  // Elements whose content can never become note text, plus the head of a
  // copied email/document (its <style> and <title> are noise, not content).
  const DROP_BLOCKS = 'script|style|iframe|object|svg|title|head|noscript|template|textarea';
  const DROP_TAGS = 'script|style|iframe|object|embed|img|svg|meta|link|input|button|form|title|head|noscript';

  function decodeEntities(text) {
    return String(text == null ? '' : text).replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z][a-z0-9]*);/gi, (match, body) => {
      const lower = body.toLowerCase();
      if (lower === 'amp') return '&';
      if (lower === 'lt') return '<';
      if (lower === 'gt') return '>';
      if (lower === 'quot') return '"';
      if (lower === 'apos') return "'";
      if (lower === 'nbsp') return '\u00a0';
      if (lower[0] === '#') {
        const code = lower[1] === 'x' ? parseInt(lower.slice(2), 16) : parseInt(lower.slice(1), 10);
        if (Number.isFinite(code) && code > 0 && code <= 0x10ffff) return String.fromCodePoint(code);
      }
      return match;
    });
  }

  function readAttr(attrs, name) {
    const re = new RegExp('(?:^|\\s)' + name + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s"\'=<>`]+))', 'i');
    const match = re.exec(attrs);
    if (!match) return null;
    if (match[1] != null) return match[1];
    if (match[2] != null) return match[2];
    return match[3];
  }

  function safeHref(value) {
    const href = decodeEntities(value == null ? '' : value).replace(/[\u0000-\u001f\u007f]/g, '').trim();
    if (!/^(https?:\/\/|mailto:)/i.test(href)) return '';
    return escapeHtml(href);
  }

  // Email clients and Google Docs express bold/italic/underline as inline
  // styles rather than real tags, so promote them before attributes go away.
  function styleWrappers(style, tag) {
    const wrappers = [];
    if (!style) return wrappers;
    if (/font-weight\s*:\s*(?:bold|bolder|[6-9]00)\b/i.test(style) && tag !== 'strong') wrappers.push('strong');
    if (/font-style\s*:\s*(?:italic|oblique)\b/i.test(style) && tag !== 'em') wrappers.push('em');
    if (/text-decoration(?:-line)?\s*:[^;"\']*underline/i.test(style) && tag !== 'u') wrappers.push('u');
    if (/text-decoration(?:-line)?\s*:[^;"\']*line-through/i.test(style) && tag !== 's') wrappers.push('s');
    return wrappers;
  }

  // Copying a collapsed note card gives back its preview markup, where headings
  // are spans. Turn those back into real headings so a paste between two copies
  // of the app keeps its structure.
  function previewHeading(tag, attrs) {
    if (tag !== 'span') return '';
    const className = readAttr(attrs, 'class') || '';
    if (!/\bnote-md-heading\b/.test(className)) return '';
    const heading = /\bnote-md-h([123])\b/.exec(className);
    return heading ? `h${heading[1]}` : '';
  }

  function sanitizeClipboardHtml(html) {
    let source = String(html == null ? '' : html);
    source = source
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(new RegExp('<(' + DROP_BLOCKS + ')\\b' + ATTR_CHUNK + '>[\\s\\S]*?<\\/\\1\\s*>', 'gi'), '')
      .replace(new RegExp('<\\/?(?:' + DROP_TAGS + ')\\b' + ATTR_CHUNK + '>', 'gi'), '');

    const out = [];
    const stack = [];
    const tagRe = new RegExp('<(/?)(' + TAG_NAME + ')(' + ATTR_CHUNK + ')>', 'g');
    const closeEntry = (entry) => {
      // A paragraph that never received content (Google Docs nests <p> inside
      // <div>, which folds into an empty <p>) is dropped rather than pasted as
      // dead space. A blank line still arrives as <p><br></p>.
      if (entry.tag === 'p' && entry.wrappers.length === 0 && out.length === entry.contentStart) {
        out.length = entry.openIndex;
        return;
      }
      for (let i = entry.wrappers.length - 1; i >= 0; i -= 1) out.push(`</${entry.wrappers[i]}>`);
      if (entry.tag) out.push(`</${entry.tag}>`);
    };
    let last = 0;
    let match;
    while ((match = tagRe.exec(source))) {
      if (match.index > last) out.push(escapeHtml(decodeEntities(source.slice(last, match.index))));
      last = tagRe.lastIndex;
      const rawTag = match[2].toLowerCase();
      const attrs = match[3] || '';
      const selfClosing = /\/\s*$/.test(attrs);
      if (match[1] === '/') {
        let index = -1;
        for (let i = stack.length - 1; i >= 0; i -= 1) {
          if (stack[i].source === rawTag) { index = i; break; }
        }
        if (index === -1) continue;
        while (stack.length > index) closeEntry(stack.pop());
        continue;
      }

      let tag = previewHeading(rawTag, attrs) || TAG_MAP[rawTag] || '';
      const style = readAttr(attrs, 'style') || '';
      // Google Docs wraps the whole fragment in <b style="font-weight:normal">.
      // Honour an explicit normal/none so that marker does not bold everything.
      if (tag === 'strong' && /font-weight\s*:\s*(?:normal|[1-4]00|lighter)\b/i.test(style)) tag = '';
      if (tag === 'em' && /font-style\s*:\s*normal\b/i.test(style)) tag = '';
      if ((tag === 'u' || tag === 's') && /text-decoration(?:-line)?\s*:\s*none\b/i.test(style)) tag = '';
      let href = '';
      if (tag === 'a') {
        href = safeHref(readAttr(attrs, 'href'));
        if (!href) tag = '';
      }
      if (tag && BLOCK_TAGS.has(tag)) {
        let paragraph = -1;
        for (let i = stack.length - 1; i >= 0; i -= 1) {
          if (stack[i].tag === 'p') { paragraph = i; break; }
        }
        while (paragraph !== -1 && stack.length > paragraph) closeEntry(stack.pop());
      }
      if (VOID_TAGS.has(tag)) {
        out.push(`<${tag}>`);
        continue;
      }
      const openIndex = out.length;
      if (tag) out.push(tag === 'a' ? `<a href="${href}">` : `<${tag}>`);
      const wrappers = styleWrappers(style, tag);
      for (const wrapper of wrappers) out.push(`<${wrapper}>`);
      const entry = { source: rawTag, tag, wrappers, openIndex, contentStart: out.length };
      if (selfClosing) {
        closeEntry(entry);
        continue;
      }
      stack.push(entry);
    }
    if (source.length > last) out.push(escapeHtml(decodeEntities(source.slice(last))));
    while (stack.length) closeEntry(stack.pop());
    return out.join('');
  }

  const api = { normalizeNewlines, normalizePastedParagraphs, textToHtml, sanitizeClipboardHtml };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.WorkspacePasteText = api;
})(typeof window !== 'undefined' ? window : null);
