// Download addresses: every book lives in the edition's GitHub release.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { assetName, book, bookLinks, RELEASE } from '../../src/lib/downloads.mjs';

const { version } = JSON.parse(readFileSync('package.json', 'utf8'));

test('the release address carries the edition in package.json', () => {
  assert.equal(RELEASE, `https://github.com/joshkor1982/platformfieldmanual/releases/download/v${version}/`);
});

test('a manual keeps its name as a PDF and as an EPUB', () => {
  assert.equal(assetName('/field-manuals/helm.pdf'), 'helm.pdf');
  assert.equal(assetName('/field-manuals/epub/helm.epub'), 'helm.epub');
  assert.equal(book('/field-manuals/cri_o.pdf'), RELEASE + 'cri_o.pdf');
});

test('a one-pager cannot collide with its manual', () => {
  assert.equal(assetName('/field-manuals/onepagers/helm.pdf'), 'helm-one-pager.pdf');
});

test('the complete edition carries the edition number', () => {
  assert.equal(assetName('/field-manuals/complete-field-manual.pdf'), `platform-field-manual-complete-${version}.pdf`);
  assert.equal(assetName('/field-manuals/epub/complete.epub'), `platform-field-manual-complete-${version}.epub`);
});

test('anything that is not a book is left alone', () => {
  for (const path of ['/field-manuals/covers-light/helm.png', '/docs/helm/', '/field-manuals/../secret.pdf', '/field-manuals/Helm.PDF']) {
    assert.equal(assetName(path), null, path);
    assert.equal(book(path), path);
  }
});

test('book links in a rendered manual point at the release', () => {
  const html = '<a href="/field-manuals/helm.pdf">PDF</a> <a href="/field-manuals/epub/helm.epub">EPUB</a> <a href="/docs/helm/">Read</a> <img src="/field-manuals/covers-light/helm.png">';
  assert.equal(bookLinks(html), `<a href="${RELEASE}helm.pdf">PDF</a> <a href="${RELEASE}helm.epub">EPUB</a> <a href="/docs/helm/">Read</a> <img src="/field-manuals/covers-light/helm.png">`);
});
