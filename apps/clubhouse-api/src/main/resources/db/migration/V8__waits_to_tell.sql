-- The waits for a person that are still to be told to the place this server posts to, one row to a run: a later wait
-- of a run takes the place of the earlier one. A row goes once its message was taken or given up, or its wait is
-- over. Only a server that was given such a place writes any.
create table waits_to_tell (
  checkout_id text collate "C" not null,
  run_id text collate "C" not null,
  -- The number of the event that began the wait, which tells it from every other wait of the run.
  event bigint not null check (event >= 1),
  -- The phase the run waits in, as a message writes a name; null where the record names none.
  phase text check (char_length(phase) <= 100),
  -- How often the message was posted and not taken.
  tries integer not null check (tries >= 0),
  due_at timestamptz not null,
  primary key (checkout_id, run_id),
  foreign key (checkout_id, run_id) references runs (checkout_id, id)
);

create index waits_to_tell_by_time on waits_to_tell (due_at);
