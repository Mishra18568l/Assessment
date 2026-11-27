const test = require('node:test');
const assert = require('node:assert/strict');
const { isPublicHttpUrl } = require('../src/utils/http');

test('accepts public HTTP/HTTPS URL', () => {
  assert.equal(isPublicHttpUrl('https://example.com/webhook'), true);
  assert.equal(isPublicHttpUrl('http://example.org/hook'), true);
});

test('rejects local/private destinations', () => {
  assert.equal(isPublicHttpUrl('http://localhost:3000'), false);
  assert.equal(isPublicHttpUrl('http://127.0.0.1/hook'), false);
  assert.equal(isPublicHttpUrl('http://192.168.1.10/hook'), false);
  assert.equal(isPublicHttpUrl('ftp://example.com/file'), false);
});
