'use strict';

const MurinRanking = (() => {
  function valid(snapshot, entries) {
    if (!Number.isSafeInteger(snapshot?.at) || !snapshot.votes) return false;
    return entries.every(({ id }) => {
      const v = snapshot.votes[id];
      return v && [v.yes, v.no].every((n) => Number.isSafeInteger(n) && n >= 0);
    });
  }

  function order(entries, snapshot) {
    // Two successes and two failures as a neutral prior for sparse samples.
    const weight = ({ id }) => {
      const v = snapshot?.votes[id];
      return v ? (v.yes + 2) / (v.yes + v.no + 4) : 0.5;
    };
    const first = entries.find((p) => p.id === 'mt3');
    const rest = entries.filter((p) => p !== first).sort((a, b) =>
      Number(a.stage === 'trial') - Number(b.stage === 'trial') || weight(b) - weight(a),
    );
    return first ? [first, ...rest] : rest;
  }

  // Only accept complete revisions. Never interpolate feed-provided text as HTML.
  function decodeCatalog(batch, seeds) {
    if (!/^[a-f0-9]{64}$/.test(batch?.version) || !Array.isArray(batch.entries) ||
        batch.entries.length < seeds.length || batch.entries.length > 12) throw new Error('incomplete catalog');
    if (batch.votes && Object.keys(batch.votes).length !== batch.entries.length)
      throw new Error('inconsistent catalog');
    const hosts = new Set(), ids = new Set();
    let trials = 0, lastPosition = -1;
    return batch.entries.map((p, index) => {
      if (!Number.isSafeInteger(p.position) || p.position < 0 || p.position > 999999 ||
          !Number.isFinite(Date.parse(p.checked)) || typeof p.url !== 'string' || p.url.length > 1024 ||
          typeof p.id !== 'string' || ids.has(p.id) || p.position <= lastPosition) throw new Error('bad catalog item');
      const m = /^https:\/\/t\.me\/proxy\?server=([a-z0-9.-]+)&port=([1-9][0-9]{0,4})&secret=([a-f0-9]{32,540})$/.exec(p.url);
      if (!m || m[0] !== p.url || Number(m[2]) > 65535 || hosts.has(m[1])) throw new Error('invalid proxy');
      hosts.add(m[1]); ids.add(p.id); lastPosition = p.position;
      // Original positions may have gaps. Returning originals keep their ID and URL.
      const seed = seeds[p.position];
      if (index === 0 && (p.id !== 'mt3' || p.position !== 0 || p.stage !== 'seed'))
        throw new Error('missing MT3');
      if (seed && (p.id !== seed.id || p.url !== seed.url)) throw new Error('unexpected seed');
      if (!seed && !/^p[0-9a-f]{24}$/.test(p.id)) throw new Error('bad imported ID');
      if (p.stage !== 'seed' || !seed) {
        if (!['ru', 'iw'].includes(p.provider) ||
            !['trial', 'active'].includes(p.stage) || (p.stage === 'trial' && ++trials > 1))
          throw new Error('invalid imported item');
      }
      return {
        id: p.id, name: p.position ? 'Прокси ' + String(p.position).padStart(2, '0') : 'MT3',
        kind: 'MTProto', stage: p.stage, url: p.url, checked: p.checked,
        note: p.stage === 'seed' ? seed.note : p.provider === 'ru'
          ? 'Внешняя проверка из России по данным «ВнеСписка».'
          : 'Проверка по данным iwizard7. Доступность из России не подтверждена.',
      };
    });
  }
  return { valid, order, decodeCatalog };
})();
if (typeof module !== 'undefined') module.exports = MurinRanking;
