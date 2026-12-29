-- Una vivienda se identifica por edificio y departamento.
ALTER TABLE houses ADD COLUMN building text, ADD COLUMN apartment text;
ALTER TABLE houses ADD CHECK ((building IS NULL) = (apartment IS NULL));
CREATE UNIQUE INDEX houses_location_key ON houses (building, apartment);
