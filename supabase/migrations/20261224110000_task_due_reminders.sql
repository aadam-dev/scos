-- Due and overdue reminders for planning tasks (gap G-23).
-- The daily job claims a task for today before reminding, so a retried run
-- never reminds twice.
alter table public.planning_items add column if not exists due_reminded_on date;
create index if not exists idx_planning_items_due on public.planning_items (target_date)
  where target_date is not null and status in ('planned', 'scheduled', 'active');
