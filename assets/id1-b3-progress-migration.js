/* Block 3 (virology) one-time carry-over, December 2026.
   The 108-question book replaced 50 of the old Block 3 questions with reworded
   versions, which gave them new ids, and dropped 43 more. This moves a saved
   answer from an old id to its new id where the right answer is still the same
   fact: the old pick is re-pointed at the option that now carries that fact.
   An answer whose option no longer exists is removed rather than credited to
   the wrong option, and answers to questions the book no longer has are removed
   too, so the answered count stops counting questions that are gone.
   Runs once per browser, then sets a flag. */
(function () {
  var KEY = 'nexamed.id1.quiz.progress.v1';
  var FLAG = 'nexamed.id1.b3.migration.v1';
  /* old id: [new id, the new correct label, {old label: new label or null}] */
  var MAP = {
    'id1-b3-l06-q01': ['id1-b3-c05-q01', 'B', { A: 'B', B: null, C: null, D: null }],
    'id1-b3-l06-q03': ['id1-b3-c05-q03', 'D', { A: null, B: null, C: null, D: 'D' }],
    'id1-b3-l06-q07': ['id1-b3-c05-q05', 'A', { A: null, B: null, C: 'A', D: null }],
    'id1-b3-l06-q10': ['id1-b3-c05-q08', 'D', { A: 'D', B: null, C: null, D: null }],
    'id1-b3-l06-q12': ['id1-b3-c05-q11', 'C', { A: null, B: null, C: null, D: 'C' }],
    'id1-b3-l06-q13': ['id1-b3-c05-q12', 'A', { A: 'A', B: null, C: null, D: null }],
    'id1-b3-l06-q15': ['id1-b3-c05-q13', 'D', { A: null, B: null, C: 'D', D: null }],
    'id1-b3-l07-q02': ['id1-b3-c05-q18', 'A', { A: null, B: null, C: null, D: 'A' }],
    'id1-b3-l07-q06': ['id1-b3-c05-q20', 'B', { A: null, B: null, C: null, D: 'B' }],
    'id1-b3-l07-q04': ['id1-b3-c05-q21', 'C', { A: 'C', B: null, C: null, D: null }],
    'id1-b3-l07-q11': ['id1-b3-c05-q22', 'B', { A: null, B: 'B', C: null, D: null }],
    'id1-b3-l08-q01': ['id1-b3-c05-q23', 'A', { A: null, B: null, C: 'A', D: null }],
    'id1-b3-l08-q03': ['id1-b3-c05-q25', 'C', { A: null, B: 'C', C: null, D: null }],
    'id1-b3-l09-q02': ['id1-b3-c17-l1-q01', 'A', { A: 'A', B: null, C: null, D: null }],
    'id1-b3-l10-q05': ['id1-b3-c17-l1-q03', 'B', { A: null, B: 'B', C: null, D: null }],
    'id1-b3-l10-q08': ['id1-b3-c17-l1-q04', 'C', { A: null, B: 'C', C: null, D: null }],
    'id1-b3-l10-q10': ['id1-b3-c17-l1-q05', 'D', { A: 'D', B: null, C: null, D: null }],
    'id1-b3-l10-q18': ['id1-b3-c17-l1-q10', 'C', { A: null, B: 'C', C: null, D: null }],
    'id1-b3-l10-q11': ['id1-b3-c17-l1-q11', 'D', { A: null, B: 'D', C: null, D: null }],
    'id1-b3-l11-q04': ['id1-b3-c17-l2-q01', 'D', { A: null, B: null, C: 'D', D: null }],
    'id1-b3-l12-q01': ['id1-b3-c17-l3-q01', 'B', { A: null, B: 'B', C: null, D: null }],
    'id1-b3-l12-q07': ['id1-b3-c17-l3-q02', 'C', { A: 'C', B: null, C: null, D: null }],
    'id1-b3-l12-q10': ['id1-b3-c17-l3-q05', 'C', { A: null, B: 'C', C: null, D: null }],
    'id1-b3-l12-q04': ['id1-b3-c17-l3-q06', 'B', { A: null, B: null, C: null, D: 'B' }],
    'id1-b3-l13-q07': ['id1-b3-c17-l4-q02', 'B', { A: null, B: null, C: null, D: 'B' }],
    'id1-b3-l13-q10': ['id1-b3-c17-l4-q05', 'B', { A: 'B', B: null, C: null, D: null }],
    'id1-b3-l13-q11': ['id1-b3-c17-l4-q06', 'D', { A: null, B: 'D', C: null, D: null }],
    'id1-b3-l13-q12': ['id1-b3-c17-l4-q07', 'C', { A: 'C', B: null, C: null, D: null }]
  };
  /* old Block 3 ids whose answer cannot be carried: the 43 questions the book
     dropped, and the 22 reworded ones whose old options cannot be placed */
  var GONE = [
    'id1-b3-l06-q02', 'id1-b3-l06-q04', 'id1-b3-l06-q05', 'id1-b3-l06-q06',
    'id1-b3-l06-q08', 'id1-b3-l06-q09', 'id1-b3-l06-q11', 'id1-b3-l06-q14',
    'id1-b3-l06-q16', 'id1-b3-l07-q01', 'id1-b3-l07-q03', 'id1-b3-l07-q05',
    'id1-b3-l07-q07', 'id1-b3-l07-q08', 'id1-b3-l07-q09', 'id1-b3-l07-q10',
    'id1-b3-l07-q12', 'id1-b3-l08-q02', 'id1-b3-l08-q04', 'id1-b3-l08-q05',
    'id1-b3-l08-q06', 'id1-b3-l08-q07', 'id1-b3-l08-q08', 'id1-b3-l09-q01',
    'id1-b3-l09-q03', 'id1-b3-l09-q04', 'id1-b3-l09-q05', 'id1-b3-l09-q06',
    'id1-b3-l10-q01', 'id1-b3-l10-q02', 'id1-b3-l10-q03', 'id1-b3-l10-q04',
    'id1-b3-l10-q06', 'id1-b3-l10-q07', 'id1-b3-l10-q09', 'id1-b3-l10-q12',
    'id1-b3-l10-q13', 'id1-b3-l10-q14', 'id1-b3-l10-q15', 'id1-b3-l10-q16',
    'id1-b3-l10-q17', 'id1-b3-l11-q01', 'id1-b3-l11-q02', 'id1-b3-l11-q03',
    'id1-b3-l11-q05', 'id1-b3-l11-q06', 'id1-b3-l11-q07', 'id1-b3-l11-q08',
    'id1-b3-l11-q09', 'id1-b3-l11-q10', 'id1-b3-l12-q02', 'id1-b3-l12-q03',
    'id1-b3-l12-q05', 'id1-b3-l12-q06', 'id1-b3-l12-q08', 'id1-b3-l12-q09',
    'id1-b3-l12-q11', 'id1-b3-l13-q01', 'id1-b3-l13-q02', 'id1-b3-l13-q03',
    'id1-b3-l13-q04', 'id1-b3-l13-q05', 'id1-b3-l13-q06', 'id1-b3-l13-q08',
    'id1-b3-l13-q09'
  ];

  function run() {
    if (localStorage.getItem(FLAG)) return;
    var raw = localStorage.getItem(KEY);
    var store = raw ? (JSON.parse(raw) || {}) : null;
    var answered = store && store.answered ? store.answered : null;
    if (answered) {
      var changed = false;
      Object.keys(MAP).forEach(function (oldId) {
        if (!Object.prototype.hasOwnProperty.call(answered, oldId)) return;
        var entry = answered[oldId];
        var row = MAP[oldId];
        var mapped = entry && row[2][entry.selected];
        if (mapped && !answered[row[0]]) {
          answered[row[0]] = { selected: mapped, correct: mapped === row[1], at: entry.at };
        }
        delete answered[oldId];
        changed = true;
      });
      GONE.forEach(function (id) {
        if (!Object.prototype.hasOwnProperty.call(answered, id)) return;
        delete answered[id];
        changed = true;
      });
      if (changed) {
        store.answered = answered;
        localStorage.setItem(KEY, JSON.stringify(store));
      }
    }
    localStorage.setItem(FLAG, '1');
  }

  try { run(); } catch (err) { /* storage unavailable: nothing to carry */ }
})();
