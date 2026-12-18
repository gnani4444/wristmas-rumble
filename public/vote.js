import {twists,relayUrl} from './roster.js';
import {SiteSocket} from './site-transport.js';

const get = id => document.getElementById(id);
const hosted = location.protocol === 'https:' && location.hostname.endsWith('.chatgpt.site');
const validTwist = id => typeof id === 'string' && Object.hasOwn(twists,id);
const validCount = count => Number.isSafeInteger(count) && count >= 0;
let socket;
const buttons = Object.entries(twists).map(([id,[name,desc]]) => {
  const button = document.createElement('button');
  button.innerHTML = '<i></i><output>0</output><b></b><small></small>';
  button.querySelector('b').textContent = name;
  button.querySelector('small').textContent = desc;
  button.disabled = true;
  button.onclick = () => {
    if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({vote:id}));
  };
  get('choices').append(button);
  return {button,id};
});

function connect() {
  socket = hosted || new URLSearchParams(location.search).get('room') === '1'
    ? new SiteSocket('audience', location.hash.slice(1))
    : new WebSocket(relayUrl('/audience'));
  socket.onopen = () => socket.send(JSON.stringify({key:location.hash.slice(1)}));
  socket.onmessage = event => {
    let message;
    try { message = JSON.parse(event.data); } catch { return; }
    if (message?.type !== 'tally') return;
    const {votes, vote: legacyVote, ballots, closed, previous, viewers} = message;
    if (!validCount(viewers) || typeof closed !== 'boolean' ||
        (previous !== '' && !validTwist(previous)) ||
        (ballots !== undefined && (!ballots || typeof ballots !== 'object' || Array.isArray(ballots))) ||
        !votes || !buttons.every(({id}) => validCount(votes[id]))) return;
    const vote = ballots ? ballots[socket.clientId] ?? null : legacyVote;
    if (vote != null && !validTwist(vote)) return;
    const total = buttons.reduce((sum,{id}) => sum + votes[id],0);
    if (total > viewers) return;
    get('count').textContent = viewers + ' watching';
    get('last').textContent = previous ? 'Last twist · ' + twists[previous][0] : '';
    get('note').textContent = closed ? 'Votes locked. The next twist is coming…'
      : vote ? 'You voted for ' + twists[vote][0] + '. Tap to change your vote.'
      : 'Vote for the next arena twist. The crowd decides what happens to both fighters.';
    for (const {button,id} of buttons) {
      button.disabled = closed;
      button.setAttribute('aria-pressed',String(vote === id));
      button.querySelector('output').textContent = votes[id];
      button.querySelector('i').style.width = 100 * votes[id] / Math.max(1,total) + '%';
    }
  };
  socket.onclose = e => {
    for (const {button} of buttons) button.disabled = true;
    get('count').textContent = 'Offline';
    if (e.code === 4002) get('note').textContent = 'Scan the current audience code to rejoin.';
    else {
      get('note').textContent = 'Reconnecting… If this continues, rescan the audience code.';
      setTimeout(connect,1500);
    }
  };
}
connect();
