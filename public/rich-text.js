'use strict';

(function (root) {
  const VOID_TAGS = new Set([
    'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link',
    'meta', 'param', 'source', 'track', 'wbr',
  ]);
  const ALIGNS = new Set(['left', 'center', 'right']);

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function escapeAttr(value) {
    return escapeHtml(value);
  }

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
    const match = re.exec(String(attrs || ''));
    if (!match) return null;
    const value = match[1] != null ? match[1] : match[2] != null ? match[2] : match[3];
    return decodeEntities(value);
  }

  function safeHref(value) {
    const href = String(value == null ? '' : value).replace(/[\u0000-\u001f\u007f]/g, '').trim();
    return /^(https?:\/\/|mailto:)/i.test(href) ? href : '';
  }

  // ---------- Tiny HTML tokenizer (clipboard tables only) ----------

  function tokenizeHtml(html) {
    const source = String(html == null ? '' : html);
    const tokens = [];
    let index = 0;
    while (index < source.length) {
      const lt = source.indexOf('<', index);
      if (lt === -1) {
        tokens.push({ type: 'text', value: source.slice(index) });
        break;
      }
      if (lt > index) tokens.push({ type: 'text', value: source.slice(index, lt) });
      if (source.startsWith('<!--', lt)) {
        const end = source.indexOf('-->', lt + 4);
        index = end === -1 ? source.length : end + 3;
        continue;
      }
      if (source[lt + 1] === '!' || source[lt + 1] === '?') {
        const end = source.indexOf('>', lt + 2);
        index = end === -1 ? source.length : end + 1;
        continue;
      }
      let cursor = lt + 1;
      let quote = '';
      while (cursor < source.length) {
        const ch = source[cursor];
        if (quote) {
          if (ch === quote) quote = '';
        } else if (ch === '"' || ch === "'") {
          quote = ch;
        } else if (ch === '>') {
          break;
        }
        cursor += 1;
      }
      if (cursor >= source.length) {
        tokens.push({ type: 'text', value: source.slice(lt) });
        break;
      }
      const raw = source.slice(lt + 1, cursor).trim();
      index = cursor + 1;
      if (!raw) continue;
      if (raw[0] === '/') {
        const name = raw.slice(1).trim().toLowerCase();
        if (/^[a-z][a-z0-9:-]*$/.test(name)) tokens.push({ type: 'close', name });
        continue;
      }
      const nameMatch = /^([a-zA-Z][a-zA-Z0-9:-]*)/.exec(raw);
      if (!nameMatch) continue;
      const name = nameMatch[1].toLowerCase();
      const rest = raw.slice(nameMatch[0].length);
      const selfClosing = /\/\s*$/.test(rest) || VOID_TAGS.has(name);
      tokens.push({ type: 'open', name, attrs: rest.replace(/\/\s*$/, ''), selfClosing });
    }
    return tokens;
  }

  // ---------- Clipboard HTML table ----------

  function styleWrappers(style, mapped) {
    const wrappers = [];
    const css = String(style || '');
    const bold = /font-weight\s*:\s*(?:bold|bolder|[6-9]00)\b/i.test(css);
    const normalBold = /font-weight\s*:\s*(?:normal|[1-4]00|lighter)\b/i.test(css);
    const italic = /font-style\s*:\s*(?:italic|oblique)\b/i.test(css);
    const normalItalic = /font-style\s*:\s*normal\b/i.test(css);
    const underline = /text-decoration(?:-line)?\s*:[^;"']*underline/i.test(css);
    const strike = /text-decoration(?:-line)?\s*:[^;"']*line-through/i.test(css);
    if (bold && !normalBold && mapped !== 'strong') wrappers.push('strong');
    if (italic && !normalItalic && mapped !== 'em') wrappers.push('em');
    if (underline && mapped !== 'u') wrappers.push('u');
    if (strike && mapped !== 's') wrappers.push('s');
    return wrappers;
  }

  function sanitizeCellTokens(tokens) {
    const out = [];
    const stack = [];
    let dropTag = null;
    const closeTo = (index) => {
      while (stack.length > index) {
        const entry = stack.pop();
        for (let i = entry.wrappers.length - 1; i >= 0; i -= 1) out.push(`</${entry.wrappers[i]}>`);
      }
    };
    for (const token of tokens) {
      if (dropTag) {
        if (token.type === 'close' && token.name === dropTag) dropTag = null;
        continue;
      }
      if (token.type === 'close') {
        let found = -1;
        for (let i = stack.length - 1; i >= 0; i -= 1) {
          if (stack[i].source === token.name) { found = i; break; }
        }
        if (found !== -1) closeTo(found);
        continue;
      }
      if (token.type === 'text') {
        const text = decodeEntities(token.value).replace(/[ \t\r\n\f]+/g, ' ');
        if (text) out.push(escapeHtml(text));
        continue;
      }
      const tag = token.name;
      if (tag === 'br') { out.push('<br>'); continue; }
      if (tag === 'script' || tag === 'style' || tag === 'head' || tag === 'title' || tag === 'svg') {
        if (!token.selfClosing) dropTag = tag;
        continue;
      }
      const mapped = ({
        b: 'strong', strong: 'strong', i: 'em', em: 'em', u: 'u',
        s: 's', strike: 's', del: 's', code: 'code', a: 'a',
      })[tag] || '';
      const style = readAttr(token.attrs, 'style') || '';
      if (token.selfClosing) continue;
      if (mapped === 'a') {
        const href = safeHref(readAttr(token.attrs, 'href'));
        if (!href) {
          stack.push({ source: tag, wrappers: [] });
          continue;
        }
        out.push(`<a href="${escapeAttr(href)}">`);
        stack.push({ source: tag, wrappers: ['a'] });
        continue;
      }
      let base = mapped;
      if (base === 'strong' && /font-weight\s*:\s*(?:normal|[1-4]00|lighter)\b/i.test(style)) base = '';
      if (base === 'em' && /font-style\s*:\s*normal\b/i.test(style)) base = '';
      if ((base === 'u' || base === 's') && /text-decoration(?:-line)?\s*:\s*none\b/i.test(style)) base = '';
      const wrappers = [];
      if (base) wrappers.push(base);
      for (const extra of styleWrappers(style, base)) {
        if (!wrappers.includes(extra)) wrappers.push(extra);
      }
      for (const wrapper of wrappers) out.push(`<${wrapper}>`);
      stack.push({ source: tag, wrappers });
    }
    closeTo(0);
    return out.join('').trim();
  }

  function cellAlignment(attrs) {
    const style = readAttr(attrs, 'style') || '';
    const styleAlign = /text-align\s*:\s*(left|center|right)\b/i.exec(style);
    const raw = styleAlign ? styleAlign[1] : readAttr(attrs, 'align');
    const value = String(raw || '').toLowerCase();
    return ALIGNS.has(value) ? value : '';
  }

  function cellSpan(attrs, name) {
    const raw = Number.parseInt(readAttr(attrs, name) || '', 10);
    return Number.isInteger(raw) && raw > 1 && raw <= 1000 ? raw : 0;
  }

  function parseTableAt(tokens, start) {
    const rows = [];
    let row = null;
    let cell = null;
    let tableDepth = 0;
    let nestedTable = 0;
    let index = start;
    const finishCell = () => {
      if (!cell || !row) { cell = null; return; }
      row.cells.push(cell);
      cell = null;
    };
    const finishRow = () => {
      finishCell();
      if (row && row.cells.length) rows.push(row);
      row = null;
    };
    for (; index < tokens.length; index += 1) {
      const token = tokens[index];
      if (token.type === 'open' && token.name === 'table') {
        tableDepth += 1;
        if (tableDepth === 1) continue;
        if (cell) nestedTable += 1;
        continue;
      }
      if (token.type === 'close' && token.name === 'table') {
        if (nestedTable > 0) {
          nestedTable -= 1;
          tableDepth -= 1;
          continue;
        }
        if (tableDepth === 1) {
          finishRow();
          return { rows, next: index };
        }
        tableDepth -= 1;
        continue;
      }
      if (tableDepth !== 1) continue;
      if (cell) {
        if (nestedTable > 0) continue;
        if ((token.type === 'close' && (token.name === 'td' || token.name === 'th'))) {
          finishCell();
          continue;
        }
        cell.tokens.push(token);
        continue;
      }
      if (token.type === 'open' && token.name === 'tr') {
        finishRow();
        row = { cells: [] };
        continue;
      }
      if (token.type === 'close' && token.name === 'tr') {
        finishRow();
        continue;
      }
      if (token.type === 'open' && (token.name === 'td' || token.name === 'th')) {
        if (!row) row = { cells: [] };
        cell = {
          tag: token.name,
          align: cellAlignment(token.attrs),
          colspan: cellSpan(token.attrs, 'colspan'),
          rowspan: cellSpan(token.attrs, 'rowspan'),
          style: readAttr(token.attrs, 'style') || '',
          tokens: [],
        };
        if (token.selfClosing) cell = null;
      }
    }
    finishRow();
    return { rows, next: index };
  }

  function renderTableGrid(rows, options = {}) {
    const clean = rows.map((cells) => cells.map((cell) => ({
      html: cell.html || '',
      align: cell.align || '',
      colspan: cell.colspan || 0,
      rowspan: cell.rowspan || 0,
    })));
    const hasContent = (cell) => {
      const text = String(cell.html || '').replace(/<br\s*\/?>/gi, '').replace(/<[^>]*>/g, '')
        .replace(/&nbsp;/gi, ' ').trim();
      return Boolean(text);
    };
    while (clean.length && clean[clean.length - 1].every((cell) => !hasContent(cell))) clean.pop();
    if (!clean.length) return '';
    let cols = Math.max(...clean.map((row) => row.length));
    while (cols > 1 && clean.every((row) => !row[cols - 1] || !hasContent(row[cols - 1]))) cols -= 1;
    if (cols < 2 || clean.length < 2) return '';
    for (const row of clean) {
      while (row.length < cols) row.push({ html: '', align: '', colspan: 0, rowspan: 0 });
      row.length = cols;
    }
    const head = clean[0];
    const body = clean.slice(1);
    const renderCell = (tag, cell) => {
      const classes = [];
      if (cell.align) classes.push(`note-table-align-${cell.align}`);
      const attrs = [];
      if (cell.colspan) attrs.push(` colspan="${cell.colspan}"`);
      if (cell.rowspan) attrs.push(` rowspan="${cell.rowspan}"`);
      if (classes.length) attrs.push(` class="${classes.join(' ')}"`);
      if (tag === 'th') attrs.push(' scope="col"');
      const content = cell.html || '<br>';
      return `<${tag}${attrs.join('')}>${content}</${tag}>`;
    };
    const headHtml = `<thead><tr>${head.map((cell) => renderCell('th', cell)).join('')}</tr></thead>`;
    const bodyHtml = body.length
      ? `<tbody>${body.map((row) => `<tr>${row.map((cell) => renderCell('td', cell)).join('')}</tr>`).join('')}</tbody>`
      : '';
    return `<table class="note-table">${headHtml}${bodyHtml}</table>`;
  }

  function clipboardTableFromHtml(html) {
    const tokens = tokenizeHtml(html);
    for (let index = 0; index < tokens.length; index += 1) {
      const token = tokens[index];
      if (token.type !== 'open' || token.name !== 'table') continue;
      const parsed = parseTableAt(tokens, index);
      const cells = parsed.rows.map((row) => row.cells.map((cell) => {
        let html = sanitizeCellTokens(cell.tokens);
        if (html && cell.style) {
          for (const wrapper of styleWrappers(cell.style, '').reverse()) {
            html = `<${wrapper}>${html}</${wrapper}>`;
          }
        }
        return {
          html,
          align: cell.align,
          colspan: cell.colspan,
          rowspan: cell.rowspan,
        };
      }));
      const table = renderTableGrid(cells);
      if (table) return table;
      index = parsed.next;
    }
    return '';
  }

  // ---------- Tab-separated grids ----------

  function parseDelimitedText(text, delimiter) {
    const source = String(text == null ? '' : text).replace(/\r\n?/g, '\n');
    const rows = [];
    let row = [];
    let field = '';
    let quoted = false;
    let started = false;
    for (let i = 0; i < source.length; i += 1) {
      const ch = source[i];
      if (quoted) {
        if (ch === '"') {
          if (source[i + 1] === '"') { field += '"'; i += 1; }
          else quoted = false;
        } else {
          field += ch;
        }
        continue;
      }
      if (ch === '"' && field === '' && !started) {
        quoted = true;
        started = true;
        continue;
      }
      if (ch === delimiter) {
        row.push(field);
        field = '';
        started = false;
        continue;
      }
      if (ch === '\n') {
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
        started = false;
        continue;
      }
      field += ch;
      started = true;
    }
    if (field !== '' || row.length) {
      row.push(field);
      rows.push(row);
    }
    while (rows.length && rows[rows.length - 1].every((cell) => cell === '')) rows.pop();
    return rows;
  }

  function gridFromText(text) {
    const source = String(text == null ? '' : text);
    if (!source.includes('\t')) return null;
    const rows = parseDelimitedText(source, '\t');
    if (rows.length < 2) return null;
    const cols = rows[0].length;
    if (cols < 2) return null;
    if (rows.some((row) => row.length !== cols)) return null;
    return rows;
  }

  function gridTableFromText(text) {
    const rows = gridFromText(text);
    if (!rows) return '';
    const cells = rows.map((row) => row.map((cell) => ({
      html: escapeHtml(cell).replace(/\n/g, '<br>'),
      align: '',
      colspan: 0,
      rowspan: 0,
    })));
    return renderTableGrid(cells);
  }

  function tableSkeletonHtml() {
    return '<table class="note-table"><thead><tr><th scope="col"><br></th><th scope="col"><br></th></tr></thead>'
      + '<tbody><tr><td><br></td><td><br></td></tr></tbody></table>';
  }

  // ---------- Markdown (including GFM pipe tables) ----------

  function inlineMarkdown(raw) {
    let html = escapeHtml(raw)
      .replace(/^(#{1,3})[ \t]+(.+)$/gm, (match, hashes, text) => (
        `<span class="note-md-heading note-md-h${hashes.length}">${text}</span>`
      ));
    html = html.replace(/&lt;u&gt;([\s\S]*?)&lt;\/u&gt;/g, '<u>$1</u>');
    html = html.replace(/`([^`\n]+)`/g, '<code>$1</code>');
    html = html.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
    html = html.replace(/~~([^~\n]+)~~/g, '<s>$1</s>');
    html = html.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>');
    html = html.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+|mailto:[^\s)]+)\)/g,
      (match, label, url) => `<a href="${url}" target="_blank" rel="noopener noreferrer">${label}</a>`);
    return html;
  }

  function renderMarkdown(value) {
    const source = String(value == null ? '' : value).replace(/\r\n?/g, '\n');
    const lines = source.split('\n');
    let foundTable = false;
    for (let i = 0; i + 1 < lines.length; i += 1) {
      if (parseMarkdownTableAt(lines, i)) { foundTable = true; break; }
    }
    if (!foundTable) return inlineMarkdown(source).replace(/\n/g, '<br>');
    const out = [];
    let cursor = 0;
    while (cursor < lines.length) {
      const parsed = parseMarkdownTableAt(lines, cursor);
      if (parsed) {
        out.push(parsed.html);
        cursor = parsed.end;
        continue;
      }
      let end = cursor + 1;
      while (end < lines.length && !parseMarkdownTableAt(lines, end)) end += 1;
      const segment = lines.slice(cursor, end);
      while (segment.length && segment[0].trim() === '') segment.shift();
      while (segment.length && segment[segment.length - 1].trim() === '') segment.pop();
      if (segment.length) out.push(inlineMarkdown(segment.join('\n')).replace(/\n/g, '<br>'));
      cursor = end;
    }
    return out.join('');
  }

  function splitMarkdownRow(line) {
    let source = String(line == null ? '' : line).trim();
    if (!source.includes('|')) return null;
    const cells = [];
    let current = '';
    let sawPipe = false;
    for (let i = 0; i < source.length; i += 1) {
      const ch = source[i];
      if (ch === '\\' && source[i + 1] === '|') {
        current += '|';
        i += 1;
        continue;
      }
      if (ch === '|') {
        cells.push(current);
        current = '';
        sawPipe = true;
        continue;
      }
      current += ch;
    }
    cells.push(current);
    if (!sawPipe) return null;
    if (source.startsWith('|') && cells.length && cells[0].trim() === '') cells.shift();
    if (source.endsWith('|') && cells.length && cells[cells.length - 1].trim() === '') cells.pop();
    if (!cells.length) return null;
    return cells.map((cell) => cell.trim());
  }

  function tableAlignment(cell) {
    const value = String(cell || '').trim();
    if (!/^:?-{3,}:?$/.test(value)) return null;
    if (value.startsWith(':') && value.endsWith(':')) return 'center';
    if (value.endsWith(':')) return 'right';
    if (value.startsWith(':')) return 'left';
    return '';
  }

  function parseMarkdownTableAt(lines, start) {
    if (start + 1 >= lines.length) return null;
    const header = splitMarkdownRow(lines[start]);
    const delimiter = splitMarkdownRow(lines[start + 1]);
    if (!header || !delimiter || !header.length || header.length !== delimiter.length) return null;
    const aligns = delimiter.map(tableAlignment);
    if (aligns.some((align) => align === null)) return null;
    const rows = [];
    let index = start + 2;
    while (index < lines.length && lines[index].trim() !== '') {
      const cells = splitMarkdownRow(lines[index]);
      if (!cells || cells.length !== header.length) break;
      rows.push(cells);
      index += 1;
    }
    const cls = (align) => (align ? ` class="note-table-align-${align}"` : '');
    const head = header.map((cell, col) => (
      `<th scope="col"${cls(aligns[col])}>${inlineMarkdown(cell)}</th>`
    )).join('');
    const body = rows.map((cells) => `<tr>${cells.map((cell, col) => (
      `<td${cls(aligns[col])}>${inlineMarkdown(cell)}</td>`
    )).join('')}</tr>`).join('');
    const html = '<div class="note-table-scroll" role="region" aria-label="Table" tabindex="0">'
      + `<table class="note-table note-md-table"><thead><tr>${head}</tr></thead>`
      + (body ? `<tbody>${body}</tbody>` : '') + '</table></div>';
    return { html, end: index };
  }

  const api = {
    escapeHtml,
    clipboardTableFromHtml,
    gridFromText,
    gridTableFromText,
    tableSkeletonHtml,
    renderMarkdown,
    splitMarkdownRow,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.WorkspaceRichText = api;
})(typeof window !== 'undefined' ? window : null);
