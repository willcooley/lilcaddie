-- The documents a checkout sent of a run, the latest set alone. Its checkout chose to send them, apart from the level
-- of its records. A set counts against the bytes its checkout may keep, as a record does.
create table document_sets (
  checkout_id text collate "C" not null,
  run_id text collate "C" not null,
  received_at timestamptz not null,
  -- The bytes of the set as it arrived, by which it counts.
  bytes bigint not null check (bytes > 0),
  -- A list of what was left out, each with "file" and "why", in the order sent.
  left_out jsonb not null,
  primary key (checkout_id, run_id),
  foreign key (checkout_id, run_id) references runs (checkout_id, id)
);

create table run_documents (
  checkout_id text collate "C" not null,
  run_id text collate "C" not null,
  -- Its place in the set as it was sent, from 0.
  position integer not null check (position >= 0),
  file text collate "C" not null check (char_length(file) between 1 and 400),
  body text not null,
  -- The bytes of the text as UTF-8.
  bytes integer not null check (bytes >= 0),
  primary key (checkout_id, run_id, file),
  foreign key (checkout_id, run_id) references document_sets (checkout_id, run_id) on delete cascade
);
