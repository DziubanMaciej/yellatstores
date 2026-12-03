import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encrypt, fromBase64Url, sendPush, toBase64Url, vapidAuthorization } from '../../worker/push.js';

// RFC 8291, Section 5 and Appendix A.
const RFC = {
  plaintext: 'V2hlbiBJIGdyb3cgdXAsIEkgd2FudCB0byBiZSBhIHdhdGVybWVsb24',
  asPublic: 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
  asPrivate: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
  uaPublic: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
  salt: 'DGv6ra1nlYgDCS1FRnbzlw',
  auth: 'BTBZMqHH6r4Tts7J_aSIgg',
  header: 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
  ciphertext: '8pfeW0KbunFT06SuDKoJH9Ql87S1QUrdirN6GcG7sFz1y1sqLgVi1VhjVkHsUoEsbI_0LpXMuGvnzQ',
};

test('encryption matches the RFC 8291 example byte for byte', async () => {
  const body = await encrypt(fromBase64Url(RFC.plaintext), { p256dh: RFC.uaPublic, auth: RFC.auth }, {
    salt: fromBase64Url(RFC.salt),
    serverKeys: { privateKey: fromBase64Url(RFC.asPrivate), publicKey: fromBase64Url(RFC.asPublic) },
  });
  const header = fromBase64Url(RFC.header);
  assert.equal(header.length, 86);
  assert.deepEqual(body.slice(0, 86), header);
  assert.deepEqual(body.slice(86), fromBase64Url(RFC.ciphertext));
});

test('with random keys and salt, the header carries a fresh salt and server key', async () => {
  const keys = { p256dh: RFC.uaPublic, auth: RFC.auth };
  const a = await encrypt(new TextEncoder().encode('hej'), keys);
  const b = await encrypt(new TextEncoder().encode('hej'), keys);
  assert.equal(a.length, 86 + 3 + 1 + 16); // header + text + delimiter + GCM tag
  assert.notDeepEqual(a.slice(0, 16), b.slice(0, 16));
  assert.deepEqual([...a.slice(16, 21)], [0, 0, 0x10, 0, 65]);
});

async function newVapidKeys() {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const publicKey = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  const { d } = await crypto.subtle.exportKey('jwk', pair.privateKey);
  return { vapid: { publicKey: toBase64Url(publicKey), privateKey: d }, verifyKey: pair.publicKey };
}

test('the VAPID header is a JWT for the push service, signed with our key (RFC 8292)', async () => {
  const { vapid, verifyKey } = await newVapidKeys();
  const now = Date.UTC(2026, 11, 4);
  const header = await vapidAuthorization('https://fcm.googleapis.com/fcm/send/abc', vapid, 'https://example.test', now);
  const [, jwt, key] = header.match(/^vapid t=([^,]+), k=(.+)$/);
  assert.equal(key, vapid.publicKey);
  const [head, claims, signature] = jwt.split('.');
  const decode = (part) => JSON.parse(new TextDecoder().decode(fromBase64Url(part)));
  assert.deepEqual(decode(head), { typ: 'JWT', alg: 'ES256' });
  assert.deepEqual(decode(claims), { aud: 'https://fcm.googleapis.com', exp: now / 1000 + 12 * 3600, sub: 'https://example.test' });
  const valid = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, verifyKey, fromBase64Url(signature), new TextEncoder().encode(`${head}.${claims}`));
  assert.ok(valid);
});

test('sendPush posts the encrypted message with the push headers', async () => {
  const { vapid } = await newVapidKeys();
  let seen;
  const status = await sendPush({ endpoint: 'https://push.example/x', p256dh: RFC.uaPublic, auth: RFC.auth }, { title: 't' }, {
    vapid,
    subject: 'https://example.test',
    fetch: async (url, options) => {
      seen = { url, ...options };
      return new Response(null, { status: 201 });
    },
  });
  assert.equal(status, 201);
  assert.equal(seen.url, 'https://push.example/x');
  assert.equal(seen.method, 'POST');
  assert.match(seen.headers.authorization, /^vapid t=.+, k=/);
  assert.equal(seen.headers['content-encoding'], 'aes128gcm');
  assert.equal(seen.headers.ttl, '86400');
  assert.equal(seen.body.length, 86 + JSON.stringify({ title: 't' }).length + 1 + 16);
});
