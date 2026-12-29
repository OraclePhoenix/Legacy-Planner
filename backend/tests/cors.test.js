const request = require('supertest');
const { createApp } = require('../src/app');
const config = require('../src/config');
const db = require('../src/db');

afterAll(() => db.pool.end());

const originFor = async (origin) =>
  (await request(createApp()).options('/api/me').set('Origin', origin).set('Access-Control-Request-Method', 'GET'))
    .headers['access-control-allow-origin'];

test('the website and the iOS app may call the API, other sites may not', async () => {
  expect(await originFor(config.frontendUrl)).toBe(config.frontendUrl);
  expect(await originFor('capacitor://localhost')).toBe('capacitor://localhost');
  expect(await originFor('https://elsewhere.example')).toBeUndefined();
});
