// Putting Dsynth on a phone or computer as an app
const $ = (id) => document.getElementById(id);
const installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
const iphone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const phone = iphone || /Android/.test(navigator.userAgent);

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { /* it still works online */ });

// Android and desktop Chrome can install with one press. iPhones have to use the Share menu.
let ask = null;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); ask = e; });
addEventListener('appinstalled', () => { $('get-app').hidden = true; $('install').close(); });

$('get-app').hidden = installed;
$('get-app').onclick = async () => {
  if (phone && ask) {
    ask.prompt();
    if ((await ask.userChoice).outcome === 'accepted') $('get-app').hidden = true;
    ask = null;                            // each one only works once
    return;
  }
  $('install-iphone').hidden = !iphone && phone;
  $('install-android').hidden = iphone;
  $('install-scan').hidden = phone;
  $('install').showModal();
};
$('install-close').onclick = () => $('install').close();
