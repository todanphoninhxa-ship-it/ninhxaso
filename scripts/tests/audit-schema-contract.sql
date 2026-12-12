\set ON_ERROR_STOP on
BEGIN READ ONLY;

DO $test$
DECLARE
  v_missing text;
BEGIN
  SELECT string_agg(
    format(
      '%s expected %s, found %s',
      e.column_name,
      e.data_type,
      coalesce(c.data_type, '<missing>')
    ),
    '; '
  )
  INTO v_missing
  FROM (
    VALUES
      ('id', 'uuid'),
      ('actor_email', 'text'),
      ('actor_user_id', 'uuid'),
      ('request_id', 'uuid'),
      ('action', 'text'),
      ('detail', 'text'),
      ('module', 'text'),
      ('entity_type', 'text'),
      ('entity_id', 'text'),
      ('before_data', 'jsonb'),
      ('after_data', 'jsonb'),
      ('reason', 'text'),
      ('result', 'text'),
      ('source', 'text'),
      ('created_at', 'timestamp with time zone')
  ) AS e(column_name, data_type)
  LEFT JOIN information_schema.columns c
    ON c.table_schema = 'public'
   AND c.table_name = 'audit_logs'
   AND c.column_name = e.column_name
  WHERE c.column_name IS NULL
     OR c.data_type <> e.data_type;

  IF v_missing IS NOT NULL THEN
    RAISE EXCEPTION
      'audit_logs schema contract mismatch: %',
      v_missing;
  END IF;
END
$test$;

ROLLBACK;
