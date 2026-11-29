// Usage: npm run hash-password -- "MojeSilneHeslo"
// Prints "salt:hash" (PBKDF2-SHA256, 150 000 iterations) for VITE_DEMO_USERS,
// e.g.  VITE_DEMO_USERS="karel:Karel:<salt:hash>;marek:Marek:<salt:hash>"
import { pbkdf2Sync, randomBytes } from "node:crypto";
const pw = process.argv[2];
if (!pw) {
  console.error('Použití: npm run hash-password -- "VaseHeslo"');
  process.exit(1);
}
const salt = randomBytes(16);
const hash = pbkdf2Sync(pw, salt, 150000, 32, "sha256");
console.log(`${salt.toString("hex")}:${hash.toString("hex")}`);
