// A small stand-in for a streaming site. Query: captions=canvas|dom|list|track|none, source=mse|drm
const query = new URLSearchParams(location.search);
const captions = query.get('captions') ?? 'none';
const source = query.get('source') ?? 'mse';
const app = document.getElementById('app');
window.skipPresses = 0;
window.canvasDraws = 0;

const fromHex = (hex) => Uint8Array.from(hex.match(/../g), (byte) => parseInt(byte, 16));
const toBase64Url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function loadMse(video, path, type) {
  const media = new MediaSource();
  video.src = URL.createObjectURL(media);
  await new Promise((done) => media.addEventListener('sourceopen', done, { once: true }));
  const buffer = media.addSourceBuffer(type);
  buffer.appendBuffer(await (await fetch(path)).arrayBuffer());
  await new Promise((done) => buffer.addEventListener('updateend', done, { once: true }));
  media.endOfStream();
}

async function loadDrm(video) {
  const access = await navigator.requestMediaKeySystemAccess('org.w3.clearkey', [
    { initDataTypes: ['keyids'], videoCapabilities: [{ contentType: 'video/webm; codecs="vp9"' }] },
  ]);
  const keys = await access.createMediaKeys();
  await video.setMediaKeys(keys);
  const id = toBase64Url(fromHex('00112233445566778899aabbccddeeff'));
  const k = toBase64Url(fromHex('000102030405060708090a0b0c0d0e0f'));
  const session = keys.createSession();
  session.addEventListener('message', () => {
    void session.update(new TextEncoder().encode(JSON.stringify({ keys: [{ kty: 'oct', kid: id, k }] })));
  });
  await session.generateRequest('keyids', new TextEncoder().encode(JSON.stringify({ kids: [id] })));
  await loadMse(video, '/media/drm.webm', 'video/webm; codecs="vp9"');
}

function drawCanvasCaptions(video, canvas) {
  const context = canvas.getContext('2d');
  const draw = () => {
    if (!canvas.isConnected) return;
    window.canvasDraws++;
    context.clearRect(0, 0, canvas.width, canvas.height);
    // A solid block whose colour changes every second, easy to find in the floating window.
    context.fillStyle = Math.floor(video.currentTime) % 2 ? 'rgb(255 0 255)' : 'rgb(0 255 255)';
    context.fillRect(380, 440, 200, 60);
    requestAnimationFrame(draw);
  };
  requestAnimationFrame(draw);
}

function startEpisode(number) {
  document.title = `Watch Test Show - Episode ${number} | Crunchyroll`;
  const player = document.createElement('div');
  player.className = 'player';
  const video = document.createElement('video');
  video.id = `episode-${number}`;
  video.loop = true;
  player.append(video);

  if (captions === 'canvas') {
    const canvas = document.createElement('canvas');
    canvas.width = 960;
    canvas.height = 540;
    player.append(canvas);
    drawCanvasCaptions(video, canvas);
  } else if (captions === 'dom') {
    const line = document.createElement('div');
    line.className = 'subtitle-line';
    player.append(line);
    video.addEventListener('timeupdate', () => {
      line.innerHTML = `<span>Line ${Math.floor(video.currentTime)}<br>second row</span>`;
    });
  } else if (captions === 'list') {
    // How Crunchyroll shows them: no class names, and an item that comes and goes with each line.
    player.classList.add('bitmovinplayer-container');
    const layer = document.createElement('div');
    layer.innerHTML = '<div><ul style="position:absolute;bottom:30px;width:100%"></ul></div>';
    player.append(layer);
    video.addEventListener('timeupdate', () => {
      const item = document.createElement('li');
      item.innerHTML = `Line ${Math.floor(video.currentTime)}<br>second row`;
      layer.querySelector('ul').replaceChildren(item);
    });
  } else if (captions === 'track') {
    const track = video.addTextTrack('subtitles', 'English', 'en');
    track.mode = 'showing';
    for (let i = 0; i < 90; i++) track.addCue(new VTTCue(i, i + 1, `<i>Cue ${i}</i>`));
  }

  const skip = document.createElement('button');
  skip.className = 'skip';
  skip.textContent = 'SKIP INTRO';
  skip.addEventListener('click', () => {
    window.skipPresses++;
    video.currentTime = 40;
    skip.remove();
  });
  player.append(skip);

  app.replaceChildren(player);
  void (source === 'drm' ? loadDrm(video) : loadMse(video, '/media/clip.mp4', 'video/mp4; codecs="vp09.00.31.08,opus"')).then(() => video.play());
}

let episode = 1;
startEpisode(episode);
document.getElementById('next').addEventListener('click', (event) => {
  event.preventDefault();
  const old = app.querySelector('video');
  // Players release the old stream before they build the next one.
  old?.removeAttribute('src');
  old?.load();
  app.replaceChildren();
  setTimeout(() => startEpisode(++episode), 300);
});
