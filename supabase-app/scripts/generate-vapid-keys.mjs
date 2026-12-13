/**
 * Generate a VAPID key pair for Web Push.
 *
 * Run: npm run vapid
 *
 * Public key -> VITE_VAPID_PUBLIC_KEY (app build) and VAPID_PUBLIC_KEY (Edge Function secret).
 * Private key -> VAPID_PRIVATE_KEY Edge Function secret only. Never ship it to the browser.
 */
import { generateKeyPairSync } from 'node:crypto';

const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });

const base64url = (buffer) => buffer.toString('base64url');

// Web Push expects the uncompressed P-256 point (65 bytes) and the raw 32-byte
// private scalar. The public point is the tail of the SPKI DER; the private
// scalar comes from the JWK export (PKCS#8 also contains the public key, so
// slicing its tail would be wrong).
const rawPublic = publicKey.export({ type: 'spki', format: 'der' }).subarray(-65);
const rawPrivate = Buffer.from(privateKey.export({ format: 'jwk' }).d, 'base64url');

console.log('');
console.log('VAPID public key  (safe to ship to the browser):');
console.log(base64url(rawPublic));
console.log('');
console.log('VAPID private key (Supabase secret only):');
console.log(base64url(rawPrivate));
console.log('');
console.log('Set both as Edge Function secrets, and add the public key to the app env:');
console.log('  supabase secrets set VAPID_PUBLIC_KEY=... VAPID_PRIVATE_KEY=... VAPID_SUBJECT=mailto:your-office-email');
console.log('  VITE_VAPID_PUBLIC_KEY=<public key>  (Vercel / .env, then rebuild)');
console.log('');
