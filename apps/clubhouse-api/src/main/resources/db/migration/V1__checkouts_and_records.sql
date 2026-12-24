create table link_codes (
  -- The SHA-256 of the code, which is itself shown once and never kept.
  code_hash text primary key,
  repository text not null,
  made_at timestamptz not null,
  used_at timestamptz
);

create table checkouts (
  id text collate "C" primary key,
  repository text not null,
  public_key text not null unique,
  revoked_at timestamptz,
  last_level text check (last_level in ('results', 'full')),
  last_record_at timestamptz,
  check ((last_level is null) = (last_record_at is null))
);

create index checkouts_by_repository on checkouts (repository, id);

-- What the latest record of each run says, so that a list reads no record.
create table runs (
  checkout_id text collate "C" not null references checkouts (id),
  id text collate "C" not null,
  loop text not null,
  state text not null,
  level text not null check (level in ('results', 'full')),
  mark text not null check (mark in ('verified', 'signed', 'not verified')),
  received_at timestamptz not null,
  checked_at timestamptz not null,
  -- Which of the run's records is the latest.
  digest text not null,
  events integer not null check (events > 0),
  -- Over the number and hash of each event: what a later record has to begin with.
  events_digest text not null,
  primary key (checkout_id, id)
);

create index runs_by_time on runs (checkout_id, received_at desc, id desc);

-- Every record as it arrived, byte for byte. Never changed.
create table records (
  checkout_id text collate "C" not null,
  run_id text collate "C" not null,
  -- The SHA-256 of the body as it arrived.
  digest text not null,
  body bytea not null,
  received_at timestamptz not null,
  primary key (checkout_id, run_id, digest),
  foreign key (checkout_id, run_id) references runs (checkout_id, id)
);

create table refusals (
  id bigint generated always as identity primary key,
  checkout_id text collate "C" not null references checkouts (id),
  refused_at timestamptz not null,
  reason text not null
);

create index refusals_by_checkout on refusals (checkout_id, id);
