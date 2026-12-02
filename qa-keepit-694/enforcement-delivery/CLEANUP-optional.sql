-- Optional database-owner housekeeping, suitable for a daily scheduled SQL job.
-- Removes replay output only; does not remove usage counters or grants.
update keepit_admin.usage_jobs set result=null
where created_at<clock_timestamp()-interval '1 day' and result is not null;
