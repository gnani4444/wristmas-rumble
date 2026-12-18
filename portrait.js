import { spawn } from 'node:child_process';
import { constants } from 'node:fs';
import { lstat, mkdtemp, open, readdir, rm, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { PNG } from 'pngjs';
import { takePortraitSlot } from './character-limit.js';

const palette = ['000000', '090e20', 'fffae5', 'ff455f', 'ffce39', '389afa', '934d2d', '58db95', '9949e4', 'ff82cd']
  .map((hex) => Buffer.from(hex, 'hex'));
const visualWords = new Set(('alien armored astronaut bear bird blue brown cat clown crab crown cyborg dinosaur dog dragon ' +
  'duck elf fiery fox frog ghost glass glowing gold green grey hat icy knight mage metal ninja orange owl panda ' +
  'penguin pigeon pink pirate potato purple rabbit rainbow red robot santa scarf shark shield silver skeleton ' +
  'slime snowman spiky unicorn vampire white wings wizard wolf yellow yeti').split(' '));
const maxBytes = 8 * 1024 * 1024;
const maxEdge = 2048;
const pngHeader = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function encodeSprite(pixels) {
  const size = 192;
  const sprite = new PNG({width: size, height: size});
  const scale = size / 16;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const color = Number(pixels[Math.floor(y / scale)][Math.floor(x / scale)]);
      const offset = 4 * (y * size + x);
      palette[color].copy(sprite.data, offset);
      sprite.data[offset + 3] = color ? 255 : 0;
    }
  }
  return PNG.sync.write(sprite);
}

function generate(cwd, home, reference, prompt) {
  if (!takePortraitSlot()) return null;
  const args = [
    'exec', '--json', '--ephemeral', '--ignore-user-config', '--ignore-rules', '--skip-git-repo-check',
    '--sandbox', 'read-only', '--color', 'never', '--image', reference,
    '-c', 'approval_policy="never"', '-c', 'web_search="disabled"', '-c', 'model_reasoning_effort="low"',
    '--disable', 'apps', '--disable', 'hooks', '--disable', 'plugins', '--disable', 'shell_tool',
    '--disable', 'unified_exec', '--disable', 'multi_agent', '--disable', 'browser_use',
    '--disable', 'computer_use', '--disable', 'js_repl', '--disable', 'artifact',
    '--enable', 'image_generation', '--enable', 'skip_host_skill_discovery', prompt,
  ];
  const detached = process.platform !== 'win32';
  return new Promise((resolve) => {
    const child = spawn('codex', args, {
      cwd,
      detached,
      env: {
        CODEX_HOME: home,
        HOME: homedir(),
        PATH: [process.env.PATH, dirname(process.execPath)].filter(Boolean).join(delimiter),
        TMPDIR: tmpdir(),
      },
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    let threadId;
    let head = '';
    function finish(result) {
      clearTimeout(timer);
      resolve(result);
    }
    const timer = setTimeout(() => {
      try {
        if (detached && child.pid) process.kill(-child.pid, 'SIGKILL');
        else child.kill('SIGKILL');
      } catch {}
      finish({threadId, succeeded: false});
    }, 105000);
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      if (threadId || head.length >= 8192) return;
      head += chunk.slice(0, 8192 - head.length);
      const match = head.match(/"thread_id":"([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})"/);
      if (match) threadId = match[1];
    });
    child.once('error', () => finish(null));
    child.once('close', (code) => finish({threadId, succeeded: code === 0}));
  });
}

async function readImage(filename) {
  const file = await open(filename, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.size < 24 || stat.size > maxBytes) return null;
    const bytes = await file.readFile();
    if (!bytes.subarray(0, 8).equals(pngHeader) || bytes.toString('ascii', 12, 16) !== 'IHDR' ||
        bytes.readUInt32BE(16) > maxEdge || bytes.readUInt32BE(20) > maxEdge) return null;
    const image = PNG.sync.read(bytes);
    let transparent = false;
    let visible = false;
    for (let offset = 3; offset < image.data.length; offset += 4) {
      transparent ||= image.data[offset] === 0;
      visible ||= image.data[offset] === 255;
      if (transparent && visible) return bytes;
    }
    return null;
  } finally {
    await file.close();
  }
}

export async function portrait({description, pixels} = {}) {
  if (!Array.isArray(pixels) || pixels.length !== 16 ||
      !pixels.every((row) => typeof row === 'string' && /^[0-9]{16}$/.test(row))) return null;
  const words = typeof description === 'string' ? description.slice(0, 80).toLowerCase().match(/\b[a-z]+\b/g) : [];
  const traits = [...new Set((words ?? []).filter((word) => visualWords.has(word)))].slice(0, 6);

  let base;
  let outputDirectory;
  try {
    base = await mkdtemp(join(tmpdir(), 'wristmas-portrait-'));
    const home = process.env.CODEX_HOME || join(homedir(), '.codex');
    const reference = join(base, 'sprite.png');
    await writeFile(reference, encodeSprite(pixels), {mode: 0o600});
    const started = Date.now();
    const result = await generate(base, home, reference,
      'Call the built-in image generation tool exactly once. Use the attached original pixel sprite as reference ' +
      'to make a square face-and-shoulders avatar for a holiday arcade fighting game. Match the silhouette, ' +
      'key features and colors of the fighter. Colorful hand-rendered retro game illustration, expressive, high contrast. ' +
      'Center the fighter as a clean cutout on a truly transparent alpha background. No text, texturing of the background, ' +
      'graphic frame, logos or extra actors. ' + (traits.length ? 'Optional visual traits: ' + traits.join(', ') + '. ' : '') +
      'After image generation, reply DONE.');
    if (!result?.threadId) return null;
    const directory = join(home, 'generated_images', result.threadId);
    const directoryInfo = await lstat(directory);
    if (!directoryInfo.isDirectory() || directoryInfo.birthtimeMs < started - 1000) return null;
    outputDirectory = directory;
    if (!result.succeeded) return null;
    const entries = await readdir(directory, {withFileTypes: true});
    const images = entries.filter((entry) => entry.isFile() && /^[a-z0-9_-]+\.png$/i.test(entry.name));
    if (images.length !== 1) return null;
    return await readImage(join(directory, images[0].name));
  } catch {
    return null;
  } finally {
    if (base) void rm(base, {recursive: true, force: true}).catch(() => {});
    if (outputDirectory) void rm(outputDirectory, {recursive: true, force: true}).catch(() => {});
  }
}
