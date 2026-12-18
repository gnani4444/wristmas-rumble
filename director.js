import { spawn } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { takeDesignSlot } from './character-limit.js';
import { powers as rosterPowers, roster } from './public/roster.js';

const modes = {
  gravity: ['Gravity Flip', 'The ceiling just filed for custody.'],
  bounce: ['Ricochet Party', 'Every wall is now an accomplice.'],
  storm: ['Meteor Shower', 'The forecast is falling rocks.'],
  giant: ['Jumbo Brawl', 'The fighters outgrew their weight class.'],
  wind: ['Gale Warning', 'The arena left a window open.'],
  ice: ['Black Ice', 'Footing is a distant memory.'],
};

const modeIds = Object.keys(modes);
const powers = Object.keys(rosterPowers);
// Palette-mapped thumbnails of the built-in fighter art.
const fallbackPixels = {
  pigeon: [
    '0000000000000000', '0000996360000000', '0000666636000000', '0000016392600000',
    '0000062766100600', '0000066766606330', '0000163676106661', '0006633368616660',
    '0018666688686600', '0068666688668100', '0168666898660000', '0611888888100000',
    '0611886666100000', '0111610016000000', '0016600006660000', '0000000000000000',
  ],
  potato: [
    '0000000660000000', '0000016446000000', '0151111155100000', '0111166666600000',
    '0151666446601800', '0064685666611550', '0064655144461110', '0044851646648100',
    '0064666446646100', '0066666466066000', '0006666666000000', '0006466664600000',
    '0014600166600000', '0066000006600000', '0160000006600000', '0666000006660000',
  ],
};

const designWords = new Set((
  'alien angel astronaut avocado badger banana bat bear beetle bird blob bread bunny cactus candy ' +
  'cat clown crab croc crocodile cupcake cyborg deer dinosaur dog dragon duck eagle elf fish fox ' +
  'frog ghost goat gorilla hedgehog jellyfish knight llama lobster lizard mage mermaid monkey moon ' +
  'moth mushroom ninja octopus owl panda penguin pigeon pirate planet potato pumpkin rabbit raccoon ' +
  'rat reindeer robot samurai santa shark skeleton slime snail snake snowman space spider squid star ' +
  'tiger toaster turtle unicorn vampire walrus witch wizard wolf yeti zombie ' +
  'armored crown flame fluffy frosty glasses glowing goggles hat horns icy little neon round scarf ' +
  'spiky striped tiny wings ' +
  'black blue brown gold gray green orange pink purple rainbow red silver teal white yellow'
).split(' '));

function objectSchema(properties) {
  return { type: 'object', properties, required: Object.keys(properties), additionalProperties: false };
}

const fighterSchema = objectSchema({
  name: { type: 'string' },
  power: { type: 'string', enum: powers },
  pixels: { type: 'array', items: { type: 'string' } },
});

function runCli(cwd, schemaPath, prompt, timeout) {
  const detached = process.platform !== 'win32';
  const args = [
    'exec', '--ephemeral', '--ignore-user-config', '--ignore-rules', '--skip-git-repo-check',
    '--sandbox', 'read-only', '--color', 'never', '--output-schema', schemaPath,
    '-c', 'approval_policy="never"', '-c', 'web_search="disabled"',
    '-c', 'model_reasoning_effort="low"',
    '--disable', 'apps', '--disable', 'hooks', '--disable', 'plugins',
    '--disable', 'shell_tool', '--disable', 'unified_exec', '--disable', 'multi_agent',
    '--disable', 'browser_use', '--disable', 'computer_use', '--disable', 'code_mode_host',
    '--disable', 'js_repl', '--disable', 'artifact', '--disable', 'image_generation',
    '--enable', 'skip_host_skill_discovery', prompt,
  ];

  return new Promise((resolve) => {
    const child = spawn('codex', args, {
      cwd,
      detached,
      env: {
        HOME: homedir(),
        PATH: [process.env.PATH, dirname(process.execPath)].filter(Boolean).join(delimiter),
        CODEX_HOME: process.env.CODEX_HOME,
        TMPDIR: tmpdir(),
      },
      stdio: ['ignore', 'pipe', 'ignore'],
    });

    let stdout = '';
    const end = (value) => {
      clearTimeout(timer);
      resolve(value);
    };
    const kill = () => {
      try {
        // The npm launcher runs Codex as a child process of its own.
        if (detached && child.pid) process.kill(-child.pid, 'SIGKILL');
        else child.kill('SIGKILL');
      } catch {}
      end(null);
    };
    const timer = setTimeout(kill, timeout);
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
      if (stdout.length > 8192) kill();
    });
    child.once('error', () => end(null));
    child.once('close', (code) => end(code === 0 ? stdout : null));
  });
}

async function askCodex(prompt, schema, timeout, reserveLaunch) {
  let cwd;
  try {
    cwd = await mkdtemp(join(tmpdir(), 'wristmas-codex-'));
    const schemaPath = join(cwd, 'schema.json');
    await writeFile(schemaPath, JSON.stringify(schema), { mode: 0o600 });
    if (reserveLaunch && !reserveLaunch()) return null;
    const answer = await runCli(cwd, schemaPath, prompt, timeout);
    return answer ? JSON.parse(answer) : null;
  } catch {
    return null;
  } finally {
    if (cwd) void rm(cwd, { recursive: true, force: true }).catch(() => {});
  }
}

function number(value, min, max, fallback = min) {
  return Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;
}

function cleanText(value, length) {
  if (typeof value !== 'string') return '';
  return value.replace(/\s+/g, ' ').replace(/[\p{C}<>]/gu, '').trim().slice(0, length).trim();
}

export async function direct({ hp, seconds, votes, previous, round } = {}) {
  const state = {
    hp: [number(hp?.[0], 0, 999), number(hp?.[1], 0, 999)],
    seconds: Math.ceil(number(seconds, 0, 3600)),
    votes: Object.fromEntries(modeIds.map((id) => [id, Math.floor(number(votes?.[id], 0, 10000))])),
    previous: modeIds.includes(previous) ? previous : '',
    round: Math.floor(number(round, 1, 100)),
  };
  const highest = Math.max(...Object.values(state.votes));
  const leaders = modeIds.filter((id) => state.votes[id] === highest);
  const winner = leaders.length === 1 ? leaders[0] : '';
  const eligible = winner ? [winner] : modeIds.filter((id) => id !== state.previous);
  const candidates = leaders.filter((id) => id !== state.previous);
  const fallbackId = winner || candidates[Math.floor(Math.random() * candidates.length)];
  const [fallbackTitle, fallbackComment] = modes[fallbackId];

  const answer = await askCodex(
    'You are the announcer and physics director of a silly arcade fight. Reply directly with JSON. ' +
    'Choose one event: gravity reverses gravity, bounce causes projectile ricochets, storm drops meteors, ' +
    'giant makes fighters big, wind blows gusts, or ice makes the floor slippery. ' +
    'Respect a clear vote winner. Otherwise pick an entertaining event for this moment and avoid the previous event. ' +
    'Strength is 0.7 to 1.5. Give it a punchy title (24 characters max) and one witty commentary line ' +
    '(80 characters max) that reflects the fight or votes. Keep it family-friendly. State: ' + JSON.stringify(state),
    objectSchema({
      id: { type: 'string', enum: eligible },
      strength: { type: 'number' },
      title: { type: 'string' },
      comment: { type: 'string' },
    }),
    12500,
  );

  const title = cleanText(answer?.title, 24);
  const comment = cleanText(answer?.comment, 80);
  if (eligible.includes(answer?.id) && Number.isFinite(answer.strength) && title && comment) {
    return { id: answer.id, strength: number(answer.strength, 0.7, 1.5), title, comment, live: true };
  }
  return { id: fallbackId, strength: 1, title: fallbackTitle, comment: fallbackComment, live: false };
}

export async function design({ description, player } = {}) {
  const words = typeof description === 'string' ? description.slice(0, 700).toLowerCase().match(/\b[a-z]+\b/g) : [];
  const traits = [...new Set((words ?? []).filter((word) => designWords.has(word)))].slice(0, 8);
  const pigeon = traits.includes('pigeon') || (!traits.includes('potato') && player === 1);
  const art = pigeon ? 'pigeon' : 'potato';
  const fallback = { ...roster[art], pixels: [...fallbackPixels[art]], live: false };
  if (!words?.length) return fallback;

  const answer = await askCodex(
    'Design one original, funny arcade fighter. Reply directly with JSON. ' +
    'Give it a descriptive name under 18 characters and pick a matching power from ' + powers.join(', ') + '. ' +
    'Draw the right-facing fighter in exactly 16 rows, each a string of exactly 16 digits. ' +
    'Pixel palette: 0 transparent, 1 black, 2 white, 3 red, 4 gold, 5 blue, 6 brown, 7 green, 8 purple, 9 pink. ' +
    'Use a bold silhouette with an outline, a visible eye near the right, and a transparent margin. ' +
    'Use these visual traits: ' + (traits.length ? traits.join(', ') : 'a goofy festive creature'),
    fighterSchema,
    21000,
    takeDesignSlot,
  );

  const name = cleanText(answer?.name, 18);
  const pixels = answer?.pixels;
  if (name && powers.includes(answer?.power) && Array.isArray(pixels) && pixels.length === 16 &&
      pixels.every((row) => typeof row === 'string' && /^[0-9]{16}$/.test(row)) && pixels.some((row) => /[1-9]/.test(row))) {
    return { name, art: 'custom', power: answer.power, pixels, live: true };
  }
  return fallback;
}
