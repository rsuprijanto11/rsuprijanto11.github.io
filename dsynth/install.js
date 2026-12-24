// Putting Dsynth on a phone's home screen or a computer, and updating it once it's there
const VERSION = 3;                         // when you publish a change, raise this and the number in sw.js together
const WINDOWS_READY = false;               // make this true once Dsynth-Setup.exe is in a GitHub release
const $ = (id) => document.getElementById(id);
const windowsApp = location.protocol === 'app:', installed = windowsApp || matchMedia('(display-mode: standalone)').matches || !!navigator.standalone;
if (installed) document.documentElement.classList.add('in-app');
const iphone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const phone = iphone || /Android/.test(navigator.userAgent);

// Phones get asked on the home page. "Not now" means don't ask again for two weeks.
const waitUntil = (time) => { $('homescreen').hidden = true; try { localStorage.setItem('dsynth-homescreen', time); } catch { /* storage is off */ } };
const later = () => waitUntil(Date.now() + 14 * 86400000), never = () => waitUntil(Infinity);
let quietUntil = 0;
try { quietUntil = +localStorage.getItem('dsynth-homescreen') || 0; } catch { /* storage is off */ }
$('homescreen').hidden = installed || !phone || Date.now() < quietUntil;
$('homescreen-later').onclick = later;
$('homescreen-add').onclick = () => { if (ask) install(); else { showSteps(); later(); } };

// Computers show the link for opening Dsynth on a phone
const LINK = 'https://rsuprijanto11.github.io/dsynth/';
$('onphone').hidden = phone;
$('copy-link').onclick = async () => {
  try { await navigator.clipboard.writeText(LINK); $('copied').textContent = 'Copied. Send it to your phone.'; }
  catch { $('copied').textContent = 'It couldn\'t be copied. Type the link instead.'; }
};

// Android and desktop Chrome can install with one press. iPhones have to use the Share menu.
let ask = null;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); ask = e; });
addEventListener('appinstalled', () => { $('get-app').hidden = true; never(); $('install').close(); });
async function install() {
  const asking = ask;
  ask = null;                              // each one only works once
  asking.prompt();
  if ((await asking.userChoice).outcome === 'accepted') { $('get-app').hidden = true; never(); } else later();
  $('install').close();
}
function showSteps() {
  $('install-now').hidden = !ask;
  $('install-windows').hidden = phone || !WINDOWS_READY;
  $('install-android').hidden = iphone || (phone && !!ask);
  $('install-iphone').hidden = phone && !iphone;
  $('install-scan').hidden = phone;
  $('install').showModal();
}
$('get-app').hidden = installed;
$('get-app').onclick = showSteps;
$('install-now').onclick = install;
$('install-close').onclick = () => $('install').close();

// An app on the home screen can stay open for days, so look for a new version each time someone comes back to it
if (!windowsApp && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').then((worker) => {
    document.addEventListener('visibilitychange', () => { if (!document.hidden) worker.update().catch(() => { /* no internet */ }); });
  }).catch(() => { /* it still works online */ });
  navigator.serviceWorker.addEventListener('controllerchange', async () => {
    const versions = (await caches.keys()).map((name) => +name.replace('dsynth-', ''));
    if (versions.some((version) => version > VERSION)) $('update').hidden = false;
  });
}
$('update-now').onclick = () => location.reload();
$('update-later').onclick = () => { $('update').hidden = true; };
