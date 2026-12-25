// The Help page: how-to guides and common problems, with a search. To add one, add it to a list below.
const $ = (id) => document.getElementById(id);

const HOW = [
  ['Record a sound and turn it into a band', 'mic microphone upload instrument first', ['Open a project and go to Sounds.', 'Press Record a sound, make a noise, and press Stop.', 'Pick the part you like, press Everything, then Use it. All six instruments are made from it.', 'Use the list under each instrument to swap it for a ready-made one.']],
  ['Shape your sound', 'edit sample cut trim crop pitch reverse backwards distortion choose part', ['Record or upload something. The sound editor opens by itself, or press Edit on a sound you already have.', 'Drag the red handles around the part you like, and drag the middle to slide it along.', 'Change the pitch, tone and dirt, add a fade, or play it backwards.', 'Choose which instruments play it, then press Use it.']],
  ['Make a growling bass', 'dubstep wobble drop heavy edm remix growl', ['Record something odd, like a tummy rumble or a squeaky door.', 'On the Timeline, press Generate and choose the Growl bass genre.', 'Your sound becomes the bass, with a build-up and two drops. For a chant over the top, press the red Voice button.', 'Want it dirtier? Tap the Bass track, then Effects, and add Squash two or three times. To growl anywhere else, open the list under Bass and pick "as a growl".']],
  ['Feeling stuck? Try generating', 'write a song genre generate auto compose make idea drums bass chords melody hip-hop trap', ['On the Timeline, press Generate.', 'Tick what you want: drums, bass, chords or melody. You can pick a genre and a pattern for each one.', 'Press the red Generate button. Press it again for a different version.', 'Music you made yourself stays, and the new parts fit around it.']],
  ['Make your own melody', 'notes loop tune editor piano', ['Press Add track, choose Melody, and add a sound.', 'Press + on the track to make a clip.', 'Tap the grid to add notes. Drag a note\'s end to hold it longer.', 'Press Loop to hear it over and over while you change it.']],
  ['Record your voice', 'sing talk rap vocal microphone', ['On the Timeline, press the red Voice button.', 'Wait for four clicks, then talk or sing.', 'Press Stop. Drag the clip if you want to move it.', 'Use headphones, so the microphone doesn\'t hear the song.']],
  ['Change one section\'s instrument', 'right click hold menu merge delete section clip', ['Right-click a section, or hold your finger on it.', 'Press Change instrument and choose a sound.', 'The same menu can duplicate, merge or delete it.']],
  ['Repeat a section', 'loop again longer extend', ['Tap the section to open it.', 'Set Repeat to 2 times, 4 times or more.', 'You can also drag its right edge.']],
  ['Add an effect', 'echo reverb robot distortion crunch squash ott compressor plugin plug-in', ['Tap a track, then Effects.', 'Choose one from Add an effect, and move its sliders.', 'Try Robot on your voice, or Echo on a melody.']],
  ['Use your own plug-ins', 'plugin plug-in vst upload dx7 syx javascript code', ['For effects, open a track\'s Effects and press Upload a plug-in. Dsynth plug-ins end in .js. Get the example there to make your own.', 'For DX7 sounds, press Add track, then DX7 sounds, and upload a .syx file.', 'Only add files from people you trust.']],
  ['Make a sound fuller', 'layer depth thicker sounds', ['Tap a track, then Sounds.', 'Press Add a layer, or Layer it for me.', 'Move the Left/right sliders apart so each layer has its own space.']],
  ['Put Dsynth on your home screen', 'install app phone android iphone ipad download offline update', ['On Android, open Dsynth in Chrome, tap ⋮, and choose Add to Home screen.', 'On an iPhone or iPad, open it in Safari, tap Share, and choose Add to Home Screen.', 'When there\'s a new version, Dsynth asks if you want to update.']],
  ['Share or download your song', 'export wav save file send', ['Open your song on the Timeline.', 'Press Download. On a phone, it\'s the arrow next to Save.', 'You get a WAV file that plays anywhere.']],
];
const PROBLEMS = [
  ['I can\'t hear anything', 'silent no sound mute volume quiet speaker', 'Turn up your device and check it isn\'t on silent. Then check the song\'s volume at the top, and that M isn\'t lit on your tracks. If S is lit on one track, only that one plays.'],
  ['The microphone doesn\'t work', 'mic record blocked permission allow', 'Your browser has to be allowed to use it. Press the icon beside the web address, or open your phone\'s settings for this app, and turn the microphone on. Then try again.'],
  ['It says my sound is too quiet or too short', 'recording quiet short', 'Get closer to the microphone and make the noise right after you press Record. One clear sound works better than background noise.'],
  ['My voice doesn\'t line up with the music', 'late early timing delay latency sync bluetooth', 'Bluetooth headphones add a delay, so use wired ones if you can. You can also set Snap to Step and drag your voice a little.'],
  ['The song is in my voice recording too', 'headphones bleed echo background', 'The microphone heard your speakers. Put on headphones and record it again.'],
  ['My project is gone', 'lost missing deleted disappeared find', 'Projects stay on the device and in the browser you made them with. Look there first. Clearing your browser\'s data deletes them, so download songs you want to keep.'],
  ['My projects aren\'t on my other device', 'sync phone computer transfer account', 'Each device keeps its own projects. You can download a song and send it to yourself, but the project can\'t move yet.'],
  ['I made a mistake', 'undo back wrong restore', 'Press the Undo arrow at the top of the Timeline. It goes back up to 100 changes, until you close the project.'],
  ['The music stutters or crackles', 'slow lag glitch crackle stutter', 'Close other apps and tabs. If it still happens, turn off some effects, or remove a few layers.'],
  ['My song sounds messy', 'loud muddy bad crowded', 'Turn some tracks down, and move others left or right. Try unticking Layered before writing a song.'],
  ['My VST plug-in won\'t upload', 'vst vst3 au dll serum plugin plug-in', 'VST and AU plug-ins are programs for Windows or Mac music software, so Dsynth can\'t run them. Dsynth plug-ins end in .js, and DX7 sounds end in .syx.'],
  ['The Dsynth kit won\'t connect', 'board usb esp32 serial kit pads', 'Use Chrome or Edge on a computer, or the Windows app. Try another USB cable, because some only charge. Close the Arduino IDE if it\'s open.'],
  ['I can\'t move a section on my phone', 'drag swipe touch phone clip', 'Tap it first, then drag. Swiping without tapping first scrolls the timeline.'],
  ['Dsynth looks old after an update', 'update refresh version new', 'Close it completely and open it again while you\'re online.'],
];

const plain = (text) => text.toLowerCase().replace(/[’']/g, '');
function entry([title, words, body]) {
  const box = document.createElement('details'), name = document.createElement('summary');
  name.textContent = title;
  box.className = 'answer';
  box.append(name);
  if (Array.isArray(body)) {
    const list = document.createElement('ol');
    for (const step of body) list.append(Object.assign(document.createElement('li'), { textContent: step }));
    box.append(list);
  } else box.append(Object.assign(document.createElement('p'), { textContent: body }));
  box.search = plain([title, words, body].flat().join(' '));
  return box;
}
$('how-list').append(...HOW.map(entry));
$('problem-list').append(...PROBLEMS.map(entry));

function search() {
  const words = plain($('help-search').value).split(/\s+/).filter(Boolean);
  let found = 0;
  for (const part of ['how', 'problem']) {
    let here = 0;
    for (const box of $(part + '-list').children) {
      box.hidden = !words.every((w) => box.search.includes(w));
      if (!box.hidden) here++;
    }
    $(part + '-part').hidden = !here;
    found += here;
  }
  $('lesson-card').hidden = words.length > 0 && !words.every((w) => 'tutorial show me how learn first song start'.includes(w));
  $('help-none').hidden = !!found || !$('lesson-card').hidden;
}
$('help-search').oninput = search;
export function showHelp() { $('help-search').value = ''; search(); }
