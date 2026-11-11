-- Add the requested fleet without changing an existing equipment.
INSERT INTO equipment (
  id, model, icon, hours, status, tone, location, last_maintenance,
  series_number, acquisition_date, manufacturer, created_at, updated_at
)
VALUES (
  'FR-122', 'KOMBI', 'directions_car', 0, 'Operação', 'success', '', '',
  '', '', '', strftime('%Y-%m-%dT%H:%M:%fZ','now'), strftime('%Y-%m-%dT%H:%M:%fZ','now')
)
ON CONFLICT(id) DO NOTHING;
