// node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import '../js/core.js';
const C = globalThis.Core;

const at = (s, h = 9, m = 0) => { const [y, mo, d] = s.split('-').map(Number); return new Date(y, mo - 1, d, h, m).getTime(); };
const days = (from, n, h = 9) => Array.from({ length: n }, (_, i) => at(C.ymd(C.addDays(C.parse(from), i)), h));

test('period keys', () => {
  const d = C.today(at('2026-11-13')); // a Friday
  assert.equal(C.keyOf('day', d), 'day:2026-11-13');
  assert.equal(C.keyOf('week', d), 'week:2026-11-09');
  assert.equal(C.keyOf('month', d), 'month:2026-11');
  assert.equal(C.keyOf('quarter', d), 'quarter:2026-Q4');
  assert.equal(C.keyOf('half', d), 'half:2026-H2');
  assert.equal(C.keyOf('year', d), 'year:2026');
  assert.equal(C.keyOf('week', C.parse('2026-11-09')), 'week:2026-11-09');
  assert.equal(C.keyOf('week', C.parse('2026-11-15')), 'week:2026-11-09');
  assert.equal(C.ymd(C.prevStart('quarter', d)), '2026-07-01');
  assert.equal(C.ymd(C.nextStart('half', d)), '2027-01-01');
});

test('the day turns over at 3 AM', () => {
  assert.equal(C.ymd(C.today(at('2026-11-14', 1, 30))), '2026-11-13');
  assert.equal(C.ymd(C.today(at('2026-11-14', 3, 0))), '2026-11-14');
});

test('ticking, streaks and the unfinished current day', () => {
  const s = C.emptyState();
  const t = C.addTask(s, 'Laundry', 'day', at('2026-11-01'));
  for (const ts of days('2026-11-01', 7)) C.toggleTask(s, t.id, ts);
  assert.equal(C.streakOf(t, at('2026-11-07', 20)), 7);
  assert.equal(C.streakOf(t, at('2026-11-08', 9)), 7, 'today not done yet keeps the streak');
  assert.equal(C.streakOf(t, at('2026-11-09', 9)), 0, 'a missed day breaks it');
  assert.equal(C.bestStreakOf(t, at('2026-11-09', 9)), 7);
  const r = C.toggleTask(s, t.id, at('2026-11-09'));
  assert.equal(r.done, true);
  assert.equal(C.toggleTask(s, t.id, at('2026-11-09', 10)).done, false, 'second tap unticks');
});

test('milestone and clean-sweep messages', () => {
  const s = C.emptyState();
  const a = C.addTask(s, 'Laundry', 'day', at('2026-11-01'));
  const b = C.addTask(s, 'Dishes', 'day', at('2026-11-01'));
  C.toggleTask(s, a.id, at('2026-11-01')); C.toggleTask(s, a.id, at('2026-11-02'));
  const r = C.toggleTask(s, a.id, at('2026-11-03'));
  assert.match(r.message, /Laundry: 3 days in a row/);
  const r2 = C.toggleTask(s, b.id, at('2026-11-03'));
  assert.equal(r2.cleared, true);
  assert.match(r2.message, /crushed your daily list/);
});

test('slipping 4 of the last 5 days asks for a rethink', () => {
  const s = C.emptyState();
  const t = C.addTask(s, 'Dishes', 'day', at('2026-11-01'));
  C.toggleTask(s, t.id, at('2026-11-02'));
  assert.equal(C.reflectionFor(t, at('2026-11-05')), null, 'not enough days yet');
  const r = C.reflectionFor(t, at('2026-11-06'));
  assert.ok(r);
  assert.equal(r.misses, 4);
  assert.equal(r.title, 'Dishes');
  assert.equal(r.text, 'Done 1 of the last 5 days.');
  // Neutral: no verdicts, no advice.
  assert.doesNotMatch(r.title + r.text, /slip|should|try|smaller|weekly|\?/i);
  const later = C.reflectionFor(t, at('2026-11-09'));
  assert.equal(later.text, 'Done 0 of the last 5 days. 1 of 8 since you added it.');
  C.snoozeReflection(s, t.id, at('2026-11-06'));
  assert.equal(C.reflectionFor(t, at('2026-11-07')), null, 'kept: quiet for a while');
  assert.ok(C.reflectionFor(t, at('2026-11-12')), 'and asks again later');
});

test('weekly slip and praise', () => {
  const s = C.emptyState();
  const t = C.addTask(s, 'Vacuum', 'week', at('2026-10-05'));
  assert.ok(C.reflectionFor(t, at('2026-10-27')), '3 weeks missed');
  const u = C.addTask(s, 'Meal prep', 'week', at('2026-10-05'));
  for (const d of ['2026-10-06', '2026-10-13', '2026-10-20']) C.toggleTask(s, u.id, at(d));
  const p = C.praiseFor(u, at('2026-10-27'));
  assert.equal(p.title, 'Meal prep: 3 weeks in a row');
  assert.doesNotMatch(p.text, /good job|keep it up/i);
});

test('moving a task keeps its old history honest', () => {
  const s = C.emptyState();
  const t = C.addTask(s, 'Read', 'day', at('2026-11-01'));
  C.toggleTask(s, t.id, at('2026-11-01'));
  C.toggleTask(s, t.id, at('2026-11-04'));
  C.moveTask(s, t.id, 'week', at('2026-11-04', 12), 'reflection');
  assert.equal(t.cycle, 'week');
  assert.equal(t.spans.length, 2);
  assert.equal(t.spans[0].to, '2026-11-04');
  assert.ok(C.isDone(t, at('2026-11-05')), 'today\'s tick carries to this week');
  assert.equal(C.dayStats(s, '2026-11-01').total, 1);
  assert.equal(C.dayStats(s, '2026-11-05').total, 0, 'no longer on the daily list');
  assert.equal(C.earned(s, at('2026-11-05')).honest, true);
});

test('retire and restore', () => {
  const s = C.emptyState();
  const t = C.addTask(s, 'Run', 'day', at('2026-11-01'));
  C.retireTask(s, t.id, at('2026-11-03'));
  assert.equal(C.tasksIn(s, 'day').length, 0);
  assert.equal(C.dayStats(s, '2026-11-02').total, 1);
  assert.equal(C.dayStats(s, '2026-11-03').total, 0);
  C.restoreTask(s, t.id, at('2026-11-10'));
  assert.equal(C.tasksIn(s, 'day').length, 1);
  assert.equal(C.dayStats(s, '2026-11-05').total, 0, 'the gap stays a gap');
  assert.equal(C.dayStats(s, '2026-11-10').total, 1);
});

test('perfect days and achievements', () => {
  const s = C.emptyState();
  const a = C.addTask(s, 'Bed', 'day', at('2026-11-01'));
  const b = C.addTask(s, 'Walk', 'day', at('2026-11-01'));
  for (const ts of days('2026-11-01', 7, 10)) { C.toggleTask(s, a.id, ts); C.toggleTask(s, b.id, ts); }
  assert.equal(C.perfectRun(s, at('2026-11-07', 20)), 7);
  assert.equal(C.perfectRun(s, at('2026-11-08', 9)), 7);
  const fresh = C.unlock(s, at('2026-11-07', 20)).map(x => x.id);
  for (const id of ['first', 'sweep', 'early', 'hattrick', 'flawless', 'streak7']) assert.ok(fresh.includes(id), id);
  assert.ok(!fresh.includes('streak30'));
  assert.equal(C.unlock(s, at('2026-11-07', 21)).length, 0, 'each one only once');
});

test('weekly sweep and comeback', () => {
  const s = C.emptyState();
  const t = C.addTask(s, 'Floss', 'day', at('2026-11-01'));
  C.toggleTask(s, t.id, at('2026-11-01'));
  const r = C.toggleTask(s, t.id, at('2026-11-05'));
  assert.equal(r.comeback, true);
  assert.equal(C.earned(s, at('2026-11-05')).comeback, true);
  const w = C.addTask(s, 'Plants', 'week', at('2026-11-02'));
  assert.equal(C.everSwept(s, 'week', at('2026-11-03')), false);
  C.toggleTask(s, w.id, at('2026-11-03'));
  assert.equal(C.everSwept(s, 'week', at('2026-11-03')), true);
});

test('free lists and brain dump', () => {
  const s = C.emptyState();
  assert.equal(s.lists.length, 0);
  const a = C.addList(s, 'Brain dump', '💭', at('2026-11-01')).id;
  const b = C.addList(s, 'Wish list', '🎁', at('2026-11-01')).id;
  const it = C.addItem(s, a, 'Renew passport', at('2026-11-01'));
  C.addItem(s, a, 'Water plants', at('2026-11-01'));
  const t = C.itemToTask(s, a, C.findList(s, a).items[1].id, 'week', at('2026-11-01'));
  assert.equal(t.title, 'Water plants');
  assert.equal(C.findList(s, a).items.length, 1);
  C.moveItem(s, a, it.id, b);
  assert.equal(C.findList(s, b).items[0].title, 'Renew passport');
  C.toggleItem(s, b, it.id, at('2026-11-02'));
  assert.equal(s.counters.itemsChecked, 1);
  C.clearDone(s, b);
  assert.equal(C.findList(s, b).items.length, 0);
});

test('unused starter lists from early versions are dropped, used ones kept', () => {
  const s = C.normalize({ tasks: [], lists: [
    { id: 'inbox', name: 'Brain dump', icon: '💭', items: [] },
    { id: 'groceries', name: 'Groceries', icon: '🛒', items: [{ id: 'x', title: 'Milk' }] },
    { id: 'wishes', name: 'Wish list', icon: '🎁', items: [] },
  ] });
  assert.deepEqual(s.lists.map(l => l.id), ['groceries']);
});

test('reminder briefs', () => {
  const s = C.emptyState();
  const a = C.addTask(s, 'Dishes', 'day', at('2026-11-09'));
  const b = C.addTask(s, 'Laundry', 'day', at('2026-11-09'));
  C.addTask(s, 'Vacuum', 'week', at('2026-11-09'));
  b.star = true;
  const m = C.brief(s, 'morning', at('2026-11-09', 7, 30)); // Monday
  assert.equal(m.title, "Good morning · 2 on today's list");
  assert.match(m.body, /^Laundry, Dishes\./, 'priorities first');
  assert.match(m.body, /New week: 1 weekly task/);
  C.toggleTask(s, a.id, at('2026-11-09', 10));
  const mid = C.brief(s, 'midday', at('2026-11-09', 12, 30));
  assert.equal(mid.title, 'Midday check-in · 1 of 2 done');
  assert.equal(mid.body, 'Still to go: Laundry.');
  const eve = C.brief(s, 'evening', at('2026-11-15', 18)); // Sunday
  assert.match(eve.body, /2 left/);
  assert.match(eve.body, /Weekly ends today: Vacuum/);
  C.toggleTask(s, a.id, at('2026-11-15', 18)); C.toggleTask(s, b.id, at('2026-11-15', 18));
  assert.equal(C.brief(s, 'evening', at('2026-11-15', 19)).title, 'All done today');
  assert.equal(C.slotFor(at('2026-11-15', 7)), 'morning');
  assert.equal(C.slotFor(at('2026-11-15', 12)), 'midday');
  assert.equal(C.slotFor(at('2026-11-15', 18)), 'evening');
});

test('normalize keeps data and fills gaps', () => {
  assert.equal(C.normalize(null).lists.length, 0);
  const s = C.normalize({ tasks: [{ id: 'x', title: 'A', cycle: 'day', created: '2026-11-01' }], settings: {} });
  assert.equal(s.tasks[0].spans[0].from, '2026-11-01');
  assert.equal(s.settings.reminders.morning, '07:30');
});

test('one-off to-dos', () => {
  const s = C.emptyState();
  assert.deepEqual(s.todos, []);
  assert.deepEqual(C.normalize({ tasks: [] }).todos, [], 'older saves get an empty to-do list');
  const a = C.addTodo(s, 'Return library books', 15, at('2026-11-01'));
  const b = C.addTodo(s, 'Fix the gate', 60, at('2026-11-01'));
  C.addTodo(s, 'Email the landlord', 0, at('2026-11-01'));
  assert.equal(C.addTodo(s, 'x', 7, at('2026-11-01')).size, 0, 'only preset sizes');
  C.deleteTodo(s, s.todos[3].id);
  assert.deepEqual(C.todoSummary(s), { open: 3, minutes: 75, unsized: 1 });
  assert.equal(C.minutesText(75), '1 h 15 min');
  C.toggleTodo(s, a.id, at('2026-11-02'));
  assert.equal(s.counters.todosDone, 1);
  assert.deepEqual(C.todoSummary(s), { open: 2, minutes: 60, unsized: 1 });
  C.setTodoSize(s, b.id, 30);
  assert.equal(C.findTodo(s, b.id).size, 30);
  C.clearDoneTodos(s);
  assert.equal(s.todos.length, 2);
  const t = C.todoToTask(s, b.id, 'month', at('2026-11-03'));
  assert.equal(t.cycle, 'month');
  assert.equal(s.todos.length, 1);
  const l = C.addList(s, 'Brain dump', '', at('2026-11-01'));
  const it = C.addItem(s, l.id, 'Book a plumber', at('2026-11-01'));
  C.itemToTodo(s, l.id, it.id, at('2026-11-02'));
  assert.equal(l.items.length, 0);
  assert.equal(s.todos.at(-1).title, 'Book a plumber');
  assert.match(C.brief(s, 'morning', at('2026-11-03')).body, /To do: 2\./);
});

test('list items reorder; done items stay after the open ones', () => {
  const s = C.emptyState();
  const l = C.addList(s, 'Hardware store', '', 1);
  const [a, b, c, d] = ['Hinges', 'Screws', 'Paint', 'Tape'].map((t, i) => C.addItem(s, l.id, t, 10 + i));
  C.toggleItem(s, l.id, b.id, 20);
  C.reorderItems(s, l.id, [d.id, a.id, c.id]);
  assert.deepEqual(l.items.map(i => i.title), ['Tape', 'Hinges', 'Paint', 'Screws']);
  C.reorderItems(s, l.id, [c.id]); // ids it wasn't told about keep their order after
  assert.deepEqual(l.items.map(i => i.title), ['Paint', 'Tape', 'Hinges', 'Screws']);
});

test('to-dos: dragged order wins within priority, new ones follow by time, Sort by time resets', () => {
  const s = C.emptyState();
  const a = C.addTodo(s, 'Return the drill', 60, 1);
  const b = C.addTodo(s, 'Reply to the landlord', 5, 2);
  const c = C.addTodo(s, 'Book a haircut', 15, 3);
  const titles = () => C.sortedTodos(s).map(t => t.title);
  assert.deepEqual(titles(), ['Reply to the landlord', 'Book a haircut', 'Return the drill']);
  C.reorderTodos(s, [a.id, b.id, c.id]);
  assert.deepEqual(titles(), ['Return the drill', 'Reply to the landlord', 'Book a haircut']);
  assert.ok(C.todoOrdered(s));
  C.addTodo(s, 'Water the plants', 5, 4);
  assert.equal(titles().at(-1), 'Water the plants');
  c.star = true;
  assert.equal(titles()[0], 'Book a haircut');
  C.clearTodoOrder(s);
  assert.ok(!C.todoOrdered(s));
  assert.deepEqual(titles(), ['Book a haircut', 'Reply to the landlord', 'Water the plants', 'Return the drill']);
});
