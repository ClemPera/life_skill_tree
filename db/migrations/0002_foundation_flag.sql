-- Foundation atoms (safety, recovery, child development) default to assumed
-- for adults; content lint uses the flag for the atom-rule-4 exemption.
alter table capability add column foundation boolean not null default false;
