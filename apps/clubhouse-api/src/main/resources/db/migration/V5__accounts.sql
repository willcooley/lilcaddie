-- The accounts of a server without company sign-in, one for each email address. Neither a password nor the secret of a
-- setup link is kept, only a hash of each.
create table accounts (
  id text collate "C" primary key,
  -- In lower case, as a project names its people.
  email text not null unique check (email = lower(email) and char_length(email) between 3 and 254),
  name text not null check (char_length(name) between 1 and 100),
  is_on boolean not null,
  -- Slow and salted, behind the name of the scheme that made it; null until a password is set.
  password_hash text,
  -- How often the account's sign-ins were ended: a session opened at another count is no longer good.
  sign_ins_ended integer not null check (sign_ins_ended >= 0),
  -- The SHA-256 of the secret of the one setup link that may work; one too old to work stays until another
  -- replaces it, the account is switched off or its password is changed.
  setup_hash text unique,
  setup_made_at timestamptz,
  -- Who made that link, as the record of use names them: an email address in lower case, or the name of a key. When
  -- that person's account is switched off, the links they made that were never used end.
  setup_made_by text,
  added_at timestamptz not null,
  last_signed_in_at timestamptz,
  check ((setup_hash is null) = (setup_made_at is null) and (setup_hash is null) = (setup_made_by is null)),
  -- Switching an account off ends its setup link.
  check (is_on or setup_hash is null)
);

-- The record of use holds changes to accounts too, beside what V4 says of it.
-- Every row held meets the narrower check this one replaces, so none is read again ("not valid") while the table is
-- locked. Rows added from now on are checked.
alter table use_record
  drop constraint use_record_kind_check,
  add constraint use_record_kind_check check (
    kind in (
      'signed-in', 'sign-in-refused', 'project-made', 'repository-added', 'repository-removed', 'person-added',
      'person-removed', 'refused', 'account-added', 'account-switched-on', 'account-switched-off', 'setup-link-made',
      'password-set', 'password-changed'
    )
  ) not valid;
