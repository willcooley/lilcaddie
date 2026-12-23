-- Only the latest record of each run keeps its body: a run sent n times held n bodies, each longer than the last.
-- An earlier record keeps its digest, by which it is known when it is received again.
alter table records alter column body drop not null;

update records r set body = null
from runs u
where u.checkout_id = r.checkout_id and u.id = r.run_id and u.digest <> r.digest;

create unique index records_one_body_a_run on records (checkout_id, run_id) where body is not null;
