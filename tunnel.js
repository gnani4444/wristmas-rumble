import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';

let active;

async function reachable(origin) {
  const response = await fetch(origin + '/play', {
    signal: AbortSignal.timeout(9000),
    cache: 'no-store',
  });
  return response.ok && (await response.text()).includes('Wristmas Rumble');
}

export function closeTunnel() {
  active?.kill();
  active = undefined;
}

// An anonymous, temporary HTTPS relay for the controller port only.
// Keep SSH independent of the user's personal config, keys and agent.
export function openTunnel(port, onDisconnect) {
  const child = spawn('ssh', [
    '-F', '/dev/null', '-T',
    '-o', 'ExitOnForwardFailure=yes', '-o', 'BatchMode=yes',
    '-o', 'ServerAliveInterval=20', '-o', 'ServerAliveCountMax=3',
    '-o', 'IdentitiesOnly=yes', '-o', 'IdentityFile=none', '-o', 'IdentityAgent=none',
    '-o', 'StrictHostKeyChecking=accept-new', '-o', 'UserKnownHostsFile=.wristmas_hosts',
    '-R', '80:127.0.0.1:' + port, 'nokey@localhost.run', '--', '--output', 'json',
  ], { stdio: ['ignore', 'pipe', 'pipe'] });
  active = child;
  return new Promise((resolve, reject) => {
    let ready = false;
    let check;
    let failures = 0;
    const timeout = setTimeout(() => {
      child.kill();
      reject(new Error('Could not reach the phone relay within 45 seconds.'));
    }, 45000);
    const lines = createInterface({ input: child.stdout });
    lines.on('line', async line => {
      if (!line.startsWith('{')) return;
      let event;
      try { event = JSON.parse(line); } catch { return; }
      if (event.type !== 'run.localhost.tunnel.registered') return;
      if (ready) {
        child.kill();
        return;
      }
      const origin = 'https://' + event.data.address;
      try {
        if (!await reachable(origin)) {
          throw new Error('The phone relay could not load the controller.');
        }
        if (active !== child) return;
        clearTimeout(timeout);
        ready = true;
        resolve(origin);
        // The relay can retire the public hostname while SSH is still up.
        check = setInterval(async () => {
          const online = await reachable(origin).catch(() => false);
          failures = online ? 0 : failures + 1;
          if (failures === 2) child.kill();
        }, 10000);
      } catch (error) {
        child.kill();
        reject(error);
      }
    });
    child.stderr.on('data', data => {
      if (/forwarding failed|^Permission denied|Connection refused/i.test(data)) console.error(data.toString().trim());
    });
    child.on('error', reject);
    child.once('close', () => {
      clearTimeout(timeout);
      clearInterval(check);
      if (active !== child) return;
      active = undefined;
      if (ready) onDisconnect();
      else reject(new Error('Phone relay closed. Retry from the arena.'));
    });
  });
}
