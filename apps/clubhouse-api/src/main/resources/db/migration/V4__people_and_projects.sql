-- Who has signed in with a company account: what the sign-in itself gives and when, and nothing else. No password is
-- kept, nor any token of the identity provider.
create table people (
  -- The identity provider's own identifier of the person, which stays when their address or name changes.
  subject text collate "C" primary key check (char_length(subject) between 1 and 255),
  -- In lower case, as a project names its people.
  email text not null check (email = lower(email) and char_length(email) between 3 and 254),
  name text not null check (char_length(name) <= 200),
  first_signed_in_at timestamptz not null,
  last_signed_in_at timestamptz not null
);

create table projects (
  id text collate "C" primary key,
  name text not null unique check (char_length(name) between 1 and 100)
);

-- A repository is in at most one project: its name is the key.
create table project_repositories (
  repository text primary key check (char_length(repository) between 1 and 200),
  project_id text collate "C" not null references projects (id)
);

create index project_repositories_by_project on project_repositories (project_id, repository);

-- A project's people by email address, so that a person can be named before they first sign in.
create table project_people (
  project_id text collate "C" not null references projects (id),
  email text not null check (email = lower(email) and char_length(email) between 3 and 254),
  primary key (project_id, email)
);

create index project_people_by_email on project_people (email, project_id);

-- The record of use: sign-ins, refused sign-ins, changes to projects and requests refused to a signed-in caller.
-- Rows are only ever added. Nothing trims it.
create table use_record (
  id bigint generated always as identity primary key,
  happened_at timestamptz not null,
  -- The person's email address, or which key; null where nobody is known, as for a refused sign-in.
  who text check (char_length(who) <= 254),
  kind text not null check (
    kind in (
      'signed-in', 'sign-in-refused', 'project-made', 'repository-added', 'repository-removed', 'person-added',
      'person-removed', 'refused'
    )
  ),
  what text not null check (char_length(what) <= 500)
);
