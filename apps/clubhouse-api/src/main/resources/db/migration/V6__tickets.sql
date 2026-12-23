-- The tickets of the server's projects. A ticket's key is "T-" and its number, counted for the whole server, so that
-- a run can name a ticket without knowing its project.
create table tickets (
  -- Taken from ticket_counter by whoever makes the ticket, and never given twice.
  number bigint primary key check (number >= 1),
  project_id text collate "C" not null references projects (id),
  title text not null check (char_length(title) between 1 and 200),
  description text not null check (char_length(description) <= 10000),
  state text not null check (state in ('open', 'in progress', 'done')),
  -- In lower case, as a project names its people; null where the ticket is nobody's. It stays when the project no
  -- longer names that person.
  assignee text check (assignee = lower(assignee) and char_length(assignee) between 3 and 254),
  -- Raised by every change of the title, description or state, so that a change made from an older reading is told.
  version integer not null check (version >= 1),
  -- As the record of use names a caller: an email address in lower case, or the name of a key.
  made_by text not null check (char_length(made_by) between 1 and 254),
  made_at timestamptz not null,
  changed_at timestamptz not null
);

-- A project's list, newest number first.
create index tickets_by_project on tickets (project_id, number desc);

-- The runs that work on a ticket. A row stays when its repository leaves the ticket's project: whoever reads the
-- runs of a ticket reads them through the repositories its project lists now.
create table ticket_runs (
  ticket_number bigint not null references tickets (number),
  checkout_id text collate "C" not null,
  run_id text collate "C" not null,
  added_at timestamptz not null,
  primary key (ticket_number, checkout_id, run_id),
  foreign key (checkout_id, run_id) references runs (checkout_id, id)
);

-- The tickets of a run.
create index ticket_runs_by_run on ticket_runs (checkout_id, run_id);

-- The number of the ticket made last, in one row that the first ticket makes. Raising it locks the row until the
-- transaction ends, so no number is given twice, and a transaction that fails gives its number back, which a
-- sequence would not.
create table ticket_counter (
  id integer primary key check (id = 1),
  last bigint not null check (last >= 0)
);

-- The record of use holds changes to tickets too, beside what V4 and V5 say of it.
-- Every row held meets the narrower check this one replaces, so none is read again ("not valid") while the table is
-- locked. Rows added from now on are checked.
alter table use_record
  drop constraint use_record_kind_check,
  add constraint use_record_kind_check check (
    kind in (
      'signed-in', 'sign-in-refused', 'project-made', 'repository-added', 'repository-removed', 'person-added',
      'person-removed', 'refused', 'account-added', 'account-switched-on', 'account-switched-off', 'setup-link-made',
      'password-set', 'password-changed', 'ticket-made', 'ticket-changed', 'ticket-assigned', 'ticket-deleted',
      'ticket-run-added', 'ticket-run-removed'
    )
  ) not valid;
