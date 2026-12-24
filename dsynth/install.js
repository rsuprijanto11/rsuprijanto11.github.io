// Putting Dsynth on a phone or computer as an app
const $ = (id) => document.getElementById(id);
const windowsApp = location.protocol === 'app:', installed = windowsApp || matchMedia('(display-mode: standalone)').matches || navigator.standalone || document.referrer.startsWith('android-app://');
if (installed) document.documentElement.classList.add('in-app');
const iphone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const phone = iphone || /Android/.test(navigator.userAgent);

if (!windowsApp && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { /* it still works online */ });

// Android and desktop Chrome can install with one press. iPhones have to use the Share menu.
let ask = null;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); ask = e; });
addEventListener('appinstalled', () => { $('get-app').hidden = true; $('install').close(); });

$('get-app').hidden = installed;
$('get-app').onclick = () => {
  $('install-now').hidden = !ask;
  $('install-windows').hidden = phone;
  $('install-android').hidden = iphone;
  $('install-iphone').hidden = phone && !iphone;
  $('install-scan').hidden = phone;
  $('install').showModal();
};
$('install-now').onclick = async () => {
  ask.prompt();
  if ((await ask.userChoice).outcome === 'accepted') $('get-app').hidden = true;
  ask = null;                              // each one only works once
  $('install').close();
};
$('install-close').onclick = () => $('install').close();
