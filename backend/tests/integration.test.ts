import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '../src/index';

test('GET /api/health returns status ok', async () => {
  const response = await request(app).get('/api/health');
  assert.equal(response.status, 200);
  assert.equal(response.body.status, 'ok');
  assert.ok(response.body.timestamp);
});

