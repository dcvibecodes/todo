'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  renderMarkdown,
  clipboardTableFromHtml,
  gridFromText,
  gridTableFromText,
  tableSkeletonHtml,
} = require('../public/rich-text');

test('markdown pipe tables render alignment, headers and inline formatting', () => {
  const html = renderMarkdown([
    '| Name | Qty | Note |',
    '| :--- | ---: | :---: |',
    '| **Apples** | 12 | a \\| b *fresh* |',
    '| [Pears](https://example.com) | 3 | ~~old~~ |',
  ].join('\n'));
  assert.match(html, /class="note-table-scroll"/);
  assert.match(html, /<table class="note-table note-md-table">/);
  assert.match(html, /<th scope="col" class="note-table-align-left">Name<\/th>/);
  assert.match(html, /<th scope="col" class="note-table-align-right">Qty<\/th>/);
  assert.match(html, /<th scope="col" class="note-table-align-center">Note<\/th>/);
  assert.match(html, /<td class="note-table-align-left"><strong>Apples<\/strong><\/td>/);
  assert.match(html, /<td class="note-table-align-center">a \| b <em>fresh<\/em><\/td>/);
  assert.match(html, /<a href="https:\/\/example.com" target="_blank" rel="noopener noreferrer">Pears<\/a>/);
  assert.match(html, /<s>old<\/s>/);
});

test('markdown table between paragraphs keeps text and renders one table', () => {
  const html = renderMarkdown('Before the table\nA | B\n--- | ---\n1 | 2\nAfter the table');
  assert.match(html, /^Before the table<div/);
  assert.match(html, /<\/table><\/div>After the table$/);
  assert.equal((html.match(/<table/g) || []).length, 1);
});

test('markdown table supports inline code, CRLF and escaped pipes in headers', () => {
  const html = renderMarkdown('| `Code` | A \\| B |\r\n| --- | --- |\r\n| `x` | y |\r\n');
  assert.match(html, /<th scope="col"><code>Code<\/code><\/th>/);
  assert.match(html, /<th scope="col">A \| B<\/th>/);
  assert.match(html, /<td><code>x<\/code><\/td><td>y<\/td>/);
});

test('malformed tables fall back to ordinary markdown text', () => {
  const mismatched = renderMarkdown('| A | B |\n| --- |\n| 1 | 2 |');
  assert.doesNotMatch(mismatched, /<table/);
  assert.match(mismatched, /\| A \| B \|/);
  const noDelimiter = renderMarkdown('| A | B |\n| 1 | 2 |');
  assert.doesNotMatch(noDelimiter, /<table/);
  const badDelimiter = renderMarkdown('A | B\nnot a delimiter\n1 | 2');
  assert.doesNotMatch(badDelimiter, /<table/);
});

test('ordinary markdown without tables keeps its existing output', () => {
  assert.equal(
    renderMarkdown('## Title\n**bold** and *italic* and [link](https://example.com)'),
    '<span class="note-md-heading note-md-h2">Title</span><br><strong>bold</strong> and <em>italic</em> and <a href="https://example.com" target="_blank" rel="noopener noreferrer">link</a>');
});

test('Excel-style clipboard HTML becomes one clean semantic table', () => {
  const html = `<html><head><meta name="ProgId" content="Excel.Sheet"><style>td{mso-number-format:General}</style></head><body>
    <!--StartFragment--><table border=0 cellpadding=0 cellspacing=0 class="x" style="border-collapse:collapse">
    <tr height=20><td class="xl65" style="font-weight:700">Item</td><td>Qty</td></tr>
    <tr><td class="xl66" style="color:red;background:yellow">Apples</td><td style="text-align:right">12</td></tr>
    </table><!--EndFragment--></body></html>`;
  const table = clipboardTableFromHtml(html);
  assert.equal(
    table,
    '<table class="note-table"><thead><tr><th scope="col"><strong>Item</strong></th><th scope="col">Qty</th></tr></thead>'
    + '<tbody><tr><td>Apples</td><td class="note-table-align-right">12</td></tr></tbody></table>');
  assert.doesNotMatch(table, /style=|class="xl|border=|<html|<style/);
});

test('Google Sheets clipboard HTML keeps text, line breaks and inline styles', () => {
  const html = `<google-sheets-html-origin><style type="text/css"><!--td{border:1px solid #ccc}--></style>
    <table xmlns="http://www.w3.org/1999/xhtml" cellpadding="0" dir="ltr"><colgroup><col width="100"></colgroup>
    <tbody><tr style="height:21px"><td>Name</td><td>Note</td></tr>
    <tr><td><span style="font-weight:700">A</span></td><td>line 1<br>line 2</td></tr></tbody></table></google-sheets-html-origin>`;
  const table = clipboardTableFromHtml(html);
  assert.match(table, /<th scope="col">Name<\/th><th scope="col">Note<\/th>/);
  assert.match(table, /<td><strong>A<\/strong><\/td><td>line 1<br>line 2<\/td>/);
  assert.doesNotMatch(table, /colgroup|<style|<span/);
});

test('clipboard tables keep safe links and drop unsafe markup', () => {
  const table = clipboardTableFromHtml(`<table>
    <tr><td>Site</td><td>Other</td></tr>
    <tr><td><a href="https://example.com" onclick="x()">good</a></td>
    <td><a href="javascript:alert(1)">bad</a><script>alert(1)</script><img src=x></td></tr>
  </table>`);
  assert.match(table, /<a href="https:\/\/example.com">good<\/a>/);
  assert.match(table, /<td>bad<\/td>/);
  assert.doesNotMatch(table, /script|onclick|img|javascript/i);
});

test('a single row or single column HTML table stays plain text', () => {
  assert.equal(clipboardTableFromHtml('<table><tr><td>A</td><td>B</td></tr></table>'), '');
  assert.equal(clipboardTableFromHtml('<table><tr><td>A</td></tr><tr><td>B</td></tr></table>'), '');
});

test('consistent tab-separated clipboard text converts to a table', () => {
  const source = 'Name\tQty\tFormula\r\nApples\t12\tA|B\r\nPears\t3\tC|D\r\n';
  assert.deepEqual(gridFromText(source), [
    ['Name', 'Qty', 'Formula'],
    ['Apples', '12', 'A|B'],
    ['Pears', '3', 'C|D'],
  ]);
  const table = gridTableFromText(source);
  assert.match(table, /<thead><tr><th scope="col">Name<\/th><th scope="col">Qty<\/th><th scope="col">Formula<\/th><\/tr><\/thead>/);
  assert.match(table, /<tbody><tr><td>Apples<\/td><td>12<\/td><td>A\|B<\/td><\/tr>/);
});

test('quoted tabs and newlines inside a spreadsheet cell stay in one cell', () => {
  const table = gridTableFromText('A\tB\n"line 1\nline 2"\t"say ""hi"""\n');
  assert.match(table, /<td>line 1<br>line 2<\/td>/);
  assert.match(table, /<td>say &quot;hi&quot;<\/td>/);
  assert.equal((table.match(/<tr>/g) || []).length, 2);
});

test('single-column, single-row and inconsistent TSV paste stays plain text', () => {
  assert.equal(gridTableFromText('A\nB\nC'), '');
  assert.equal(gridFromText('A\tB'), null);
  assert.equal(gridFromText('A\tB\n1'), null);
  assert.equal(gridFromText('A\tB\n1\t2\t3'), null);
  assert.equal(gridTableFromText('just a line'), '');
});

test('the toolbar starter is a 2x2 semantic table and selection conversion reuses TSV parsing', () => {
  const skeleton = tableSkeletonHtml();
  assert.equal((skeleton.match(/<th scope="col">/g) || []).length, 2);
  assert.equal((skeleton.match(/<td>/g) || []).length, 2);
  assert.deepEqual(gridFromText('One\tTwo\nThree\tFour'), [['One', 'Two'], ['Three', 'Four']]);
  assert.ok(gridTableFromText('One\tTwo\nThree\tFour').includes('<tbody><tr><td>Three</td><td>Four</td></tr></tbody>'));
});
