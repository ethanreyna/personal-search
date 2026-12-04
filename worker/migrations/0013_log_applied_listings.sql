-- Listings marked Applied before the work search log existed go into the log
-- once, for review: the day they were applied wasn't recorded, so the date
-- is the day the listing was first found.
INSERT OR IGNORE INTO work_activities
  (id, user_id, date, employer, job_title, method, result, source, status, listing_id, evidence)
SELECT
  l.user_id || ':listing:' || l.id,
  l.user_id,
  date(coalesce(l.first_seen, l.fetched_at), '-6 hours'),
  coalesce(l.company, ''),
  l.title,
  'online',
  'Submitted application',
  'listing',
  'needs-review',
  l.id,
  substr('Marked Applied on ' || l.url || ' (check the date: it is the day the listing was found)', 1, 400)
FROM listings l
WHERE l.status = 'applied'
  AND NOT EXISTS (SELECT 1 FROM work_activities w WHERE w.listing_id = l.id);
