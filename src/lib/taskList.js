// Deadlines follow the local calendar, including short and long DST days.
function deadline(task) {
  if (!task.due_at) return Infinity;
  const time = new Date(task.due_at).getTime();
  return Number.isFinite(time) ? time : Infinity;
}
export function taskBucket(task, now = new Date()) {
  const day = offset => new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset).getTime();
  const due = deadline(task);
  if (due < day(0)) return "overdue";
  if (due < day(1)) return "today";
  return due < day(8) ? "week" : "later";
}
const rank = t => t.priority === "high" ? 0 : t.priority === "low" ? 2 : 1;
export function taskList(tasks, type = "all", now = new Date()) {
  const selected = tasks.filter(t => type === "all" || t.type === type);
  const open = selected.filter(t => t.status === "open").sort((a,b) =>
    deadline(a) - deadline(b) || rank(a) - rank(b) || String(a.id).localeCompare(String(b.id)));
  const groups = { overdue: [], today: [], week: [], later: [] };
  for (const task of open) groups[taskBucket(task, now)].push(task);
  const done = selected.filter(t => {
    if (t.status !== "done" || !t.done_at) return false;
    const age = now.getTime() - Date.parse(t.done_at);
    return age >= 0 && age < 14 * 86400000;
  }).sort((a,b) => Date.parse(b.done_at) - Date.parse(a.done_at));
  return { open, groups, done };
}
