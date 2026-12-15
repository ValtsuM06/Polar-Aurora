// Generates a VAPID key pair for Web Push. Prints both keys; set them as Worker secrets:
//   npx wrangler secret put VAPID_PUBLIC_KEY   (paste the public key)
//   npx wrangler secret put VAPID_PRIVATE_KEY  (paste the private key)
const b64url = (buf) => Buffer.from(buf).toString('base64url');
const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const pub = await crypto.subtle.exportKey('raw', pair.publicKey);
const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
console.log(`VAPID_PUBLIC_KEY=${b64url(pub)}`);
console.log(`VAPID_PRIVATE_KEY=${jwk.d}`);
