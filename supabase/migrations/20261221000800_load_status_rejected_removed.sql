-- Two more manual load statuses (set by dispatchers on the Edit load form):
--   rejected : the load was rejected
--   removed  : the load was removed from the driver
-- New enum values cannot be used in the transaction that adds them, so everything that
-- uses them lives in the next migration.
alter type public.load_status add value if not exists 'rejected';
alter type public.load_status add value if not exists 'removed';
