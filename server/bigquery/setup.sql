-- 점핑볼 events in BigQuery. Run once in the BigQuery console (replace YOUR_PROJECT).
-- Region: asia-northeast3 (Seoul). Raw rows expire after 180 days.
CREATE SCHEMA IF NOT EXISTS `YOUR_PROJECT.jumpingball` OPTIONS (location = 'asia-northeast3');

CREATE TABLE IF NOT EXISTS `YOUR_PROJECT.jumpingball.events` (
  eid         STRING    NOT NULL OPTIONS (description = 'event id: TTLog eid, or a hash of user + event, so resends collapse'),
  user_id     STRING    NOT NULL OPTIONS (description = 'server pseudonymous id (never the Toss hash)'),
  sid         STRING,
  e           STRING    NOT NULL,
  ts          TIMESTAMP NOT NULL OPTIONS (description = 'device time of the event'),
  received_at TIMESTAMP NOT NULL,
  stage       INT64,
  app_version STRING,
  os          STRING,
  props       JSON      OPTIONS (description = 'every other TTLog field, unchanged')
)
PARTITION BY DATE(ts)
CLUSTER BY e, user_id
OPTIONS (partition_expiration_days = 180, require_partition_filter = false);

-- one row per event even if a batch was sent twice, with props spread into the columns the dashboard reads
CREATE OR REPLACE VIEW `YOUR_PROJECT.jumpingball.events_flat` AS
SELECT
  e, UNIX_MILLIS(ts) AS ts, user_id AS uid, sid, stage,
  LAX_FLOAT64(props.t) AS t, LAX_INT64(props.score) AS score, LAX_INT64(props.bonus) AS bonus,
  LAX_INT64(props.got) AS got, LAX_INT64(props.total) AS total, LAX_INT64(props.blue) AS blue,
  LAX_INT64(props.hid) AS hid, LAX_INT64(props.hidN) AS hidN, LAX_STRING(props.reason) AS reason,
  LAX_INT64(props.speed) AS speed, LAX_INT64(props.dur) AS dur, LAX_STRING(props.src) AS src,
  LAX_INT64(props.n) AS n, LAX_INT64(props.rank) AS rank, LAX_INT64(props.of) AS `of`, LAX_BOOL(props.sample) AS sample,
  app_version, os
FROM `YOUR_PROJECT.jumpingball.events`
WHERE TRUE
QUALIFY ROW_NUMBER() OVER (PARTITION BY eid ORDER BY received_at) = 1;
