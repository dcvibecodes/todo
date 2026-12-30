'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { planPaste, clipboardHasMeaningfulText, fileKind } = require('../public/clipboard-files');

function image(name = 'photo.png', size = 4, type = 'image/png') {
  return new File(['x'.repeat(size)], name, { type });
}

function pdf(name = 'report.pdf', size = 8) {
  return new File(['x'.repeat(size)], name, { type: 'application/pdf' });
}

test('recognises supported attachments by MIME type or extension', () => {
  assert.equal(fileKind(image()), 'image');
  assert.equal(fileKind(pdf()), 'pdf');
  assert.equal(fileKind(new File(['x'], 'scan.PDF', { type: '' })), 'pdf');
  assert.equal(fileKind(new File(['x'], 'photo.webp', { type: '' })), 'image');
  assert.equal(fileKind(new File(['x'], 'notes.txt', { type: 'text/plain' })), '');
});

test('text, rich text and tables win over an image preview', () => {
  assert.equal(clipboardHasMeaningfulText({
    html: '<table><tr><td>one</td><td>two</td></tr></table>',
    plain: 'one\ttwo',
    files: [image()],
  }), true);
  assert.equal(clipboardHasMeaningfulText({
    html: '<p>Hello <strong>there</strong></p>',
    plain: 'Hello there',
    files: [image()],
  }), true);
  assert.equal(clipboardHasMeaningfulText({ html: '', plain: 'ordinary text', files: [image()] }), true);
});

test('screenshots, copied images and copied filenames are file pastes', () => {
  assert.equal(clipboardHasMeaningfulText({ html: '', plain: '', files: [image()] }), false);
  assert.equal(clipboardHasMeaningfulText({
    html: '<img src="https://example.com/cat.png">',
    plain: 'https://example.com/cat.png',
    files: [image()],
  }), false);
  assert.equal(clipboardHasMeaningfulText({ html: '', plain: 'photo.png', files: [image()] }), false);
  assert.equal(clipboardHasMeaningfulText({ html: '', plain: '/tmp/report.pdf', files: [pdf()] }), false);
});

test('plain text paste without files is left alone', () => {
  const result = planPaste({ html: '', plain: 'hello', files: [] });
  assert.equal(result.useText, true);
  assert.equal(result.files.length, 0);
});

test('image and PDF files are accepted and real names preserved', () => {
  const result = planPaste({
    files: [image('cat.png'), pdf('invoice.pdf')],
    now: new Date(2026, 11, 30, 14, 5, 22),
  });
  assert.equal(result.useText, false);
  assert.deepEqual(result.files.map((file) => file.name), ['cat.png', 'invoice.pdf']);
  assert.equal(result.rejected.length, 0);
});

test('bitmap-only screenshots and PDFs get readable timestamped names', () => {
  const now = new Date(2026, 11, 30, 14, 5, 22);
  const first = planPaste({
    files: [image('image.png'), image('image.png'), pdf('document.pdf')],
    now,
  });
  assert.deepEqual(first.files.map((file) => file.name), [
    'Pasted image 2026-12-30 14.05.22.png',
    'Pasted image 2026-12-30 14.05.22 (2).png',
    'Pasted document 2026-12-30 14.05.22.pdf',
  ]);
  const second = planPaste({
    files: [image('photo.png')],
    reservedNames: ['photo.png'],
  });
  assert.equal(second.files[0].name, 'photo (2).png');
});

test('empty, oversized, unsupported and over-limit files are rejected separately', () => {
  const result = planPaste({
    files: [
      image('empty.png', 0),
      image('huge.png', 20),
      pdf('report.pdf'),
      new File(['x'], 'notes.txt', { type: 'text/plain' }),
    ],
    maxBytes: 10,
  });
  assert.equal(result.useText, false);
  assert.deepEqual(result.files.map((file) => file.name), ['report.pdf']);
  assert.deepEqual(result.rejected.map((item) => item.reason), ['type', 'empty', 'size']);
  const full = planPaste({ files: [image('one.png'), pdf('two.pdf')], batchCount: 9 });
  assert.equal(full.files.length, 1);
  assert.equal(full.files[0].name, 'one.png');
  assert.deepEqual(full.rejected.map((item) => item.reason), ['limit']);
});

test('rejected file-only paste consumes the paste instead of inserting text', () => {
  const result = planPaste({ files: [image('huge.png', 30)], maxBytes: 10, plain: 'huge.png' });
  assert.equal(result.useText, false);
  assert.equal(result.files.length, 0);
  assert.equal(result.rejected[0].reason, 'size');
});
