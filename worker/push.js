// Web Push with WebCrypto only: message encryption (RFC 8291, aes128gcm) and the VAPID signature
// that proves the message comes from us (RFC 8292).

const encoder = new TextEncoder();

export function fromBase64Url(text) {
  const base64 = text.replace(/-/g, '+').replace(/_/g, '/').replace(/\s/g, '');
  return Uint8Array.from(atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4)), (c) => c.charCodeAt(0));
}

export function toBase64Url(bytes) {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const concat = (...parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
};

async function hkdf(salt, ikm, info, length) {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8));
}

// A P-256 private key from its raw scalar d and raw (uncompressed, 65-byte) public key.
function privateJwk(d, publicKey) {
  return { kty: 'EC', crv: 'P-256', d: toBase64Url(d), x: toBase64Url(publicKey.slice(1, 33)), y: toBase64Url(publicKey.slice(33, 65)) };
}

// Encrypts payload (bytes) for a subscription's keys ({ p256dh, auth }, base64url).
// salt and serverKeys ({ privateKey: d, publicKey }, raw bytes) are random unless given (tests).
export async function encrypt(payload, keys, { salt = crypto.getRandomValues(new Uint8Array(16)), serverKeys } = {}) {
  const uaPublic = fromBase64Url(keys.p256dh);
  const authSecret = fromBase64Url(keys.auth);
  let asPrivate;
  let asPublic;
  if (serverKeys) {
    asPrivate = await crypto.subtle.importKey('jwk', privateJwk(serverKeys.privateKey, serverKeys.publicKey), { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
    asPublic = serverKeys.publicKey;
  } else {
    const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
    asPrivate = pair.privateKey;
    asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  }
  const uaKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdhSecret = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, asPrivate, 256));
  const ikm = await hkdf(authSecret, ecdhSecret, concat(encoder.encode('WebPush: info\0'), uaPublic, asPublic), 32);
  const cek = await hkdf(salt, ikm, encoder.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, encoder.encode('Content-Encoding: nonce\0'), 12);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, concat(payload, Uint8Array.of(2))));
  const header = concat(salt, Uint8Array.of(0, 0, 0x10, 0), Uint8Array.of(asPublic.length), asPublic); // record size 4096
  return concat(header, ciphertext);
}

// The Authorization header for a push service: a signed JWT naming us (subject) and the push
// service (audience). vapid: { publicKey, privateKey } (base64url: raw public key, scalar d).
export async function vapidAuthorization(endpoint, vapid, subject, now = Date.now()) {
  const publicKey = fromBase64Url(vapid.publicKey);
  const key = await crypto.subtle.importKey('jwk', privateJwk(fromBase64Url(vapid.privateKey), publicKey), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const part = (object) => toBase64Url(encoder.encode(JSON.stringify(object)));
  const claims = { aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: subject };
  const unsigned = `${part({ typ: 'JWT', alg: 'ES256' })}.${part(claims)}`;
  const signature = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, encoder.encode(unsigned)));
  return `vapid t=${unsigned}.${toBase64Url(signature)}, k=${vapid.publicKey}`;
}

// Sends one message (an object, as JSON) to one subscription ({ endpoint, p256dh, auth }).
// Returns the push service's HTTP status.
export async function sendPush(subscription, message, { vapid, subject, fetch = globalThis.fetch }) {
  const body = await encrypt(encoder.encode(JSON.stringify(message)), subscription);
  const response = await fetch(subscription.endpoint, {
    method: 'POST',
    headers: {
      authorization: await vapidAuthorization(subscription.endpoint, vapid, subject),
      'content-encoding': 'aes128gcm',
      'content-type': 'application/octet-stream',
      ttl: '86400',
      urgency: 'normal',
    },
    body,
  });
  return response.status;
}
