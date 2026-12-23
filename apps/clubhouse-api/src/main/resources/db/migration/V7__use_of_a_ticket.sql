-- What the record of use says of one ticket is read by the ticket's key: a row is about the ticket where its "what" is
-- the key, or begins with the key and ", ". The record only grows, and most of it is about other things, so the rows
-- about tickets are found through this index, compared byte by byte as a start of a text is. A row that a ticket was
-- deleted is left out: nothing is read of a ticket that is gone.
create index use_record_of_tickets on use_record (what collate "C", id desc)
  where kind in ('ticket-made', 'ticket-changed', 'ticket-assigned', 'ticket-run-added', 'ticket-run-removed');
