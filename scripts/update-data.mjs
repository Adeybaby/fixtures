// Fetches fixtures from sources that do not allow browser (CORS) calls and writes data/extra.json.
// Run by .github/workflows/update-data.yml on a schedule. Needs Node 20+, no dependencies.
// The page (index.html) merges these with what it loads live from ESPN, and drops any that ESPN already has.
import { readFile, writeFile, mkdir } from 'node:fs/promises';

const OUT = new URL('../data/extra.json', import.meta.url);
const RESULTS_PER_TEAM = 6;
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function getJson(url) {
  const r = await fetch(url, { headers: { 'user-agent': 'fixtures-page (personal use)' } });
  if (!r.ok) throw new Error(r.status + ' ' + url);
  return r.json();
}

const side = (name, score, winner, mine) => ({ id: '', name, score: score == null ? '' : String(score), winner, mine });

// --- England men, Six Nations: fixturedownload.com ---
async function sixNations() {
  const y = new Date().getUTCFullYear();
  const out = [];
  let ok = 0;
  for (const yr of [y, y + 1]) {
    let rows;
    try { rows = await getJson('https://fixturedownload.com/feed/json/6-nations-' + yr); ok++; } catch (e) { console.warn('six nations ' + yr + ': ' + e.message); continue; }
    for (const m of rows) {
      if (m.HomeTeam !== 'England' && m.AwayTeam !== 'England') continue;
      const done = m.HomeTeamScore != null && m.AwayTeamScore != null;
      out.push({
        id: 'x:6n-' + yr + '-' + m.MatchNumber, src: 'sixnations', sport: 'rugby', teams: ['rug'],
        date: String(m.DateUtc).replace(' ', 'T'), end: '', league: 'Six Nations', venue: m.Location || '',
        state: done ? 'post' : 'pre', detail: '',
        home: side(m.HomeTeam, m.HomeTeamScore, done && m.Winner === m.HomeTeam, m.HomeTeam === 'England'),
        away: side(m.AwayTeam, m.AwayTeamScore, done && m.Winner === m.AwayTeam, m.AwayTeam === 'England')
      });
    }
  }
  if (!ok) throw new Error('no six nations feed available');
  return out;
}

// --- England women: TheSportsDB free key (small limits, so go slowly) ---
const TSDB = 'https://www.thesportsdb.com/api/v1/json/123/';
const WOMEN_ID = '150799';
const WOMEN_LEAGUES = ['5563', '5682']; // Six Nations Women, Womens Rugby World Cup

async function englandWomen() {
  const y = new Date().getUTCFullYear();
  const urls = [TSDB + 'eventsnext.php?id=' + WOMEN_ID, TSDB + 'eventslast.php?id=' + WOMEN_ID];
  for (const lg of WOMEN_LEAGUES) for (const yr of [y, y + 1]) urls.push(TSDB + 'eventsseason.php?id=' + lg + '&s=' + yr);
  const raw = new Map();
  let ok = 0;
  for (const u of urls) {
    try {
      const j = await getJson(u);
      ok++;
      for (const ev of [].concat(j.events || [], j.results || [])) if (ev && ev.idEvent) raw.set(ev.idEvent, ev);
    } catch (e) { console.warn('tsdb: ' + e.message); }
    await sleep(4000);
  }
  if (!ok) throw new Error('TheSportsDB unavailable');
  const clean = n => String(n || '').replace(/ Rugby Women$| Women Rugby$| Rugby$/, '');
  const out = [];
  for (const ev of raw.values()) {
    const homeMine = ev.idHomeTeam === WOMEN_ID, awayMine = ev.idAwayTeam === WOMEN_ID;
    if (!homeMine && !awayMine) continue;
    const stamp = ev.strTimestamp || (ev.dateEvent ? ev.dateEvent + 'T' + (ev.strTime || '00:00:00') : '');
    if (!stamp) continue;
    const hs = ev.intHomeScore, as = ev.intAwayScore;
    const done = hs != null && as != null && hs !== '' && as !== '';
    out.push({
      id: 'x:tsdb-' + ev.idEvent, src: 'englandwomen', sport: 'rugby', teams: ['rgw'],
      date: /Z$|[+-]\d\d:?\d\d$/.test(stamp) ? stamp : stamp + 'Z', end: '', league: ev.strLeague || '', venue: ev.strVenue || '',
      state: done ? 'post' : 'pre', detail: '',
      home: side(clean(ev.strHomeTeam), hs, done && Number(hs) > Number(as), homeMine),
      away: side(clean(ev.strAwayTeam), as, done && Number(as) > Number(hs), awayMine)
    });
  }
  return out;
}

function trim(list) {
  const results = list.filter(e => e.state === 'post').sort((a, b) => b.date.localeCompare(a.date)).slice(0, RESULTS_PER_TEAM);
  const upcoming = list.filter(e => e.state !== 'post').sort((a, b) => a.date.localeCompare(b.date));
  return results.concat(upcoming);
}

const SOURCES = { sixnations: sixNations, englandwomen: englandWomen };

let previous = { events: [] };
try { previous = JSON.parse(await readFile(OUT, 'utf8')); } catch (e) { /* first run */ }

const events = [];
for (const [name, fn] of Object.entries(SOURCES)) {
  try {
    const got = trim(await fn());
    console.log(name + ': ' + got.length + ' events');
    events.push(...got);
  } catch (e) {
    // Keep what we had for this source so one outage does not empty the page
    const kept = (previous.events || []).filter(x => x.src === name);
    console.warn(name + ' failed (' + e.message + '), keeping ' + kept.length + ' previous events');
    events.push(...kept);
  }
}
events.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));

if (JSON.stringify(events) === JSON.stringify(previous.events || [])) {
  console.log('no change');
} else {
  await mkdir(new URL('../data/', import.meta.url), { recursive: true });
  await writeFile(OUT, JSON.stringify({ generated: new Date().toISOString(), events }, null, 1) + '\n');
  console.log('wrote data/extra.json with ' + events.length + ' events');
}
