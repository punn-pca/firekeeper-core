import assert from 'node:assert/strict';
import { markdownToPlainText } from '../src/utils/markdownToPlainText';

const source = [
  '### วิเคราะห์ปัญหา',
  '',
  '**ประเด็นสำคัญ** คือ *ข้อความ* และ ***',
  '',
  '- รายการแรก',
  '1. รายการที่สอง',
  '',
  '[เว็บไซต์](https://example.com)',
  '',
  '\x60inline code\x60',
  '',
  '---',
  '',
  '| หัวข้อ | ค่า |',
  '| --- | --- |',
  '| A | B |',
  '',
  '~~~ts',
  'const value = "**keep**";',
  '~~~',
].join('\\n');

const result = markdownToPlainText(source);
assert.match(result, /^วิเคราะห์ปัญหา/m);
assert.match(result, /ประเด็นสำคัญ คือ ข้อความ/);
assert.doesNotMatch(result.split('const value')[0], /###|\\*\\*\\*|\\*\\*|(?<!\\\\)\\*(?=\\S)/);
assert.match(result, /• รายการแรก/);
assert.match(result, /• รายการที่สอง/);
assert.match(result, /เว็บไซต์ \\(https:\\/\\/example\\.com\\)/);
assert.match(result, /inline code/);
assert.match(result, /const value = "\\*\\*keep\\*\\*";/);
assert.match(result, /A\\s+\\|\\s+B/);
assert.equal(markdownToPlainText(''), '');
assert.equal(markdownToPlainText('ข้อความธรรมดา'), 'ข้อความธรรมดา');
console.log('Markdown plain-text copy tests passed.');
