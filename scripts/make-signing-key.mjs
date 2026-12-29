// Makes the key that signs passports. Run once: node scripts/make-signing-key.mjs
// Put the first line into the setting PASSPORT_SIGNING_KEY where the app is hosted, and nowhere else.
import { generateKeyPairSync } from "node:crypto";

const { privateKey, publicKey } = generateKeyPairSync("ed25519");
console.log("PASSPORT_SIGNING_KEY (secret, only for the hosting settings):");
console.log(privateKey.export({ type: "pkcs8", format: "der" }).toString("base64"));
console.log("\nPublic key (not secret). Keep it. If you ever change the key, add this one to PASSPORT_OLD_PUBLIC_KEYS:");
console.log(publicKey.export({ type: "spki", format: "der" }).toString("base64"));
