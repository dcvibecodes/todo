'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizePastedParagraphs, sanitizeClipboardHtml, textToHtml } = require('../public/paste-text');

test('CRLF and CR are normalized before insertion', () => {
  assert.equal(normalizePastedParagraphs('A\r\n\r\nB'), 'A\n\nB');
  assert.equal(normalizePastedParagraphs('A\r\rB'), 'A\n\nB');
});

test('a blank line becomes a real empty paragraph, never a bare text node', () => {
  assert.equal(textToHtml('First\n\nSecond'), '<p>First</p><p><br></p><p>Second</p>');
  assert.equal(textToHtml('First\n\n\nSecond'), '<p>First</p><p><br></p><p><br></p><p>Second</p>');
});

test('single newlines stay soft line breaks inside one paragraph', () => {
  assert.equal(textToHtml('First\nSecond\nThird'), 'First<br>Second<br>Third');
  assert.equal(textToHtml('First\n\nSecond\nThird'), '<p>First</p><p><br></p><p>Second<br>Third</p>');
});

test('paragraph boundaries survive leading and trailing blank lines', () => {
  assert.equal(textToHtml('\n\nA\n\nB\n\n'),
    '<p><br></p><p><br></p><p>A</p><p><br></p><p>B</p><p><br></p><p><br></p>');
});

test('clipboard text is HTML-escaped', () => {
  assert.equal(textToHtml('a < b & c > d "quote"'), 'a &lt; b &amp; c &gt; d &quot;quote&quot;');
});

test('text without newlines stays inline', () => {
  assert.equal(textToHtml('plain text'), 'plain text');
  assert.equal(textToHtml('  keep  spacing  '), '  keep  spacing  ');
  assert.equal(textToHtml(''), '');
});

test('rich clipboard HTML keeps bold, headings and bullet lists', () => {
  assert.equal(sanitizeClipboardHtml('<b>Bold</b>'), '<strong>Bold</strong>');
  assert.equal(sanitizeClipboardHtml('<h2>Heading</h2>'), '<h2>Heading</h2>');
  assert.equal(
    sanitizeClipboardHtml('<ul><li>One</li><li>Two</li></ul>'),
    '<ul><li>One</li><li>Two</li></ul>');
  assert.equal(
    sanitizeClipboardHtml('<p>Read <a href="https://example.com">this</a></p>'),
    '<p>Read <a href="https://example.com">this</a></p>');
});

test('Gmail-style inline styles become real tags before attributes are stripped', () => {
  assert.equal(sanitizeClipboardHtml('<span style="font-weight:700">Bold</span>'), '<strong>Bold</strong>');
  assert.equal(sanitizeClipboardHtml('<span style="font-style: italic">Italic</span>'), '<em>Italic</em>');
  assert.equal(sanitizeClipboardHtml('<span style="text-decoration: underline">Under</span>'), '<u>Under</u>');
  assert.equal(sanitizeClipboardHtml('<span style="text-decoration: line-through">Gone</span>'), '<s>Gone</s>');
});

test('collapsed card preview markup pastes back as real headings', () => {
  assert.equal(
    sanitizeClipboardHtml('<span class="note-md-heading note-md-h2">Title</span>'),
    '<h2>Title</h2>');
  assert.equal(
    sanitizeClipboardHtml('<span class="note-md-heading note-md-h3">Small</span>'),
    '<h3>Small</h3>');
});

test('scripts, event handlers, images and unsafe links are removed', () => {
  assert.equal(
    sanitizeClipboardHtml('<p onclick="steal()">Hi</p><script>alert(1)</script><img src="x" onerror="steal()">'),
    '<p>Hi</p>');
  assert.equal(sanitizeClipboardHtml('<a href="javascript:alert(1)">x</a>'), 'x');
  assert.equal(sanitizeClipboardHtml('<a href="data:text/html,hi">x</a>'), 'x');
  assert.equal(
    sanitizeClipboardHtml('<a href="https://example.com" onclick="x()">ok</a>'),
    '<a href="https://example.com">ok</a>');
  assert.equal(sanitizeClipboardHtml('<style>.a{color:red}</style><p>ok</p>'), '<p>ok</p>');
});

test('empty clipboard HTML returns nothing so the caller falls back to plain text', () => {
  assert.equal(sanitizeClipboardHtml(''), '');
  assert.equal(sanitizeClipboardHtml(null), '');
});
