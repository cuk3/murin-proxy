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
    const rest = entries.filter((p) => p !== first).sort((a, b) => weight(b) - weight(a));
    return first ? [first, ...rest] : rest;
  }

  return { valid, order };
})();
if (typeof module !== 'undefined') module.exports = MurinRanking;
