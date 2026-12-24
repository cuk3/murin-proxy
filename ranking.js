'use strict';

const MurinRanking = (() => {
  const maxAge = 60 * 60 * 1000;
  const proxy = /^https:\/\/t\.me\/proxy\?server=([a-z0-9.-]+)&port=([1-9][0-9]{0,4})&secret=([a-f0-9]{32,540})$/;
  function blocked(id, host) {
    return id === 'mt3' || host?.toLowerCase().replace(/\.+$/, '') === 'mt3.vormx.xyz';
  }

  // murin_fresh returns one tuple per address. The RPC verifies the cycle
  // and distinct point IDs, then serializes points 1, 2 and 3 in that order.
  function confirmed(entry, now) {
    const { ru, checked } = entry || {};
    if (typeof checked !== 'string' ||
        !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(checked)) return false;
    const age = now - Date.parse(checked);
    return age >= 0 && age < maxAge && Array.isArray(ru) && ru.length === 3 &&
      [0, 1, 2].every((i) => ru[i] === 9 || ru[i] === 10);
  }

  function decodeCatalog(batch, seeds, now = batch?.at) {
    if (!Number.isSafeInteger(batch?.at) || !Array.isArray(batch.entries) || batch.entries.length > 12)
      throw new Error('Invalid catalog');
    const hosts = new Set(), ids = new Set(), positions = new Set(), entries = [];
    for (const p of batch.entries) {
      // Neither a legacy listing, a source timestamp nor votes constitute a check.
      if (!confirmed(p, batch.at) || !confirmed(p, now)) continue;
      const { id, position, url, checked, ru } = p;
      if (typeof id !== 'string' || typeof url !== 'string' || url.length > 1024 ||
          !Number.isSafeInteger(position) || position < 1 || position > 999999) continue;
      const match = proxy.exec(url);
      if (!match || match[0] !== url || blocked(id, match[1]) || Number(match[2]) > 65535 ||
          match[3].length % 2 || !match[1].split('.').every(part => /^[a-z0-9-]{1,63}$/.test(part))) continue;
      const host = match[1];
      const seed = seeds.find(s => s.id === id);
      if (seed ? seed.url !== url || seed.position !== position : !/^p[0-9a-f]{24}$/.test(id)) continue;
      if (ids.has(id) || hosts.has(host) || positions.has(position)) throw new Error('Duplicate catalog entry');
      hosts.add(host);
      ids.add(id);
      positions.add(position);
      entries.push({ id, position, name: 'Прокси №' + position, kind: 'MTProto', url, checked, ru,
        isNew: p.is_new === true });
    }
    return entries;
  }

  function valid(snapshot, entries) {
    if (!Number.isSafeInteger(snapshot?.at) || !snapshot.votes) return false;
    return entries.every(({ id }) => {
      const v = snapshot.votes[id];
      return v && [v.yes, v.no].every((n) => Number.isSafeInteger(n) && n >= 0);
    });
  }

  function order(entries, snapshot) {
    // Rank the weakest point first, then total successful probes.
    // Reviews break ties with a neutral prior for small samples.
    const weight = ({ id }) => {
      const v = snapshot?.votes[id];
      return v ? (v.yes + 2) / (v.yes + v.no + 4) : 0.5;
    };
    const total = p => p.ru[0] + p.ru[1] + p.ru[2];
    return entries.slice().sort((a, b) =>
      Math.min(...b.ru) - Math.min(...a.ru) || total(b) - total(a) ||
      weight(b) - weight(a) || Date.parse(b.checked) - Date.parse(a.checked) ||
      a.position - b.position);
  }
  return { valid, order, decodeCatalog, confirmed, maxAge, blocked };
})();
if (typeof module !== 'undefined') module.exports = MurinRanking;
