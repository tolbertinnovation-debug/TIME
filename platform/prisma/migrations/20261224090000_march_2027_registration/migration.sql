-- TIME: registration for the March 2027 intake runs from 4 January to 8 March 2027.
-- An intake already opened early waits until 4 January, then opens by itself.
UPDATE "intake" SET
  "opensOn" = DATE '2027-01-04',
  "registerBy" = DATE '2027-03-08',
  "status" = CASE WHEN "status" = 'OPEN' AND CURRENT_DATE < DATE '2027-01-04' THEN 'PLANNED' ELSE "status" END
WHERE "name" = 'March 2027';
