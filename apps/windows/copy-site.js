// Copies the website's Dsynth files into the app
const fs = require('fs'), path = require('path');
const site = path.join(__dirname, 'site'), repo = path.join(__dirname, '..', '..');
const skip = /[\\/](cpp|hardware[\\/]dsynth)([\\/]|$)/;
fs.cpSync(path.join(repo, 'dsynth'), path.join(site, 'dsynth'), { recursive: true, filter: (from) => !skip.test(from) || from.endsWith('.ino') });
fs.mkdirSync(path.join(site, 'dsynth', 'hardware', 'dsynth'), { recursive: true });
fs.copyFileSync(path.join(repo, 'dsynth', 'hardware', 'dsynth', 'dsynth.ino'), path.join(site, 'dsynth', 'hardware', 'dsynth', 'dsynth.ino'));
fs.mkdirSync(path.join(site, 'assets'), { recursive: true });
for (const file of ['style.css', 'theme.js']) fs.copyFileSync(path.join(repo, 'assets', file), path.join(site, 'assets', file));
fs.copyFileSync(path.join(repo, 'dsynth', 'app', 'icon-512.png'), path.join(__dirname, 'icon.png'));
console.log('Copied the site into the app');
