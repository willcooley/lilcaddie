-- Since V2 a record is no longer kept whole once a later record of its run continues it: only the latest record of
-- each run keeps its body, and an earlier one keeps nothing but its digest. Where V1 says of records "Every record as
-- it arrived, byte for byte. Never changed.", that holds of the latest record of each run only.

-- The bytes of the bodies a checkout holds, which its quota bounds: those of the latest record of each of its runs.
alter table checkouts add column stored_bytes bigint not null default 0 check (stored_bytes >= 0);

update checkouts c set stored_bytes = held.bytes
from (select checkout_id, sum(octet_length(body)) as bytes from records where body is not null group by checkout_id) held
where held.checkout_id = c.id;

-- Where a refusal has a code, a checkout keeps at most one of that code a minute.
alter table refusals add column code text;

create index refusals_by_code on refusals (checkout_id, code, refused_at) where code is not null;
