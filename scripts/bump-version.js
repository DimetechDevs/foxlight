/* global __dirname */
// Bumps the app version for a build: 1.0.4 -> 1.0.5 and Android versionCode +1.
// Updates app.json (source of truth) and android/app/build.gradle (so no prebuild is needed).
//   node scripts/bump-version.js          -> bump, prints the new version
//   node scripts/bump-version.js --revert <version> <versionCode>
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const appJsonPath = path.join(root, 'app.json');
const gradlePath = path.join(root, 'android', 'app', 'build.gradle');

const appJson = JSON.parse(fs.readFileSync(appJsonPath, 'utf8'));
const expo = appJson.expo;
expo.android = expo.android || {};

let version;
let versionCode;
if (process.argv[2] === '--revert') {
  version = process.argv[3];
  versionCode = Number(process.argv[4]);
} else {
  const [major, minor, patch] = String(expo.version || '1.0.0').split('.').map(Number);
  version = `${major}.${minor}.${(patch || 0) + 1}`;
  versionCode = (expo.android.versionCode || 1) + 1;
}

expo.version = version;
expo.android.versionCode = versionCode;
fs.writeFileSync(appJsonPath, JSON.stringify(appJson, null, 2) + '\n');

if (fs.existsSync(gradlePath)) {
  const gradle = fs
    .readFileSync(gradlePath, 'utf8')
    .replace(/versionCode \d+/, `versionCode ${versionCode}`)
    .replace(/versionName "[^"]*"/, `versionName "${version}"`);
  fs.writeFileSync(gradlePath, gradle);
}

console.log(`${version} ${versionCode}`);
