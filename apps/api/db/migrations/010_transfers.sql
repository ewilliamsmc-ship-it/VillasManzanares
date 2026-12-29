-- El vecino puede ligar periodos a su propia transferencia; el efectivo sigue siendo del guardia.
DROP POLICY submit ON payment_charges;
CREATE POLICY submit ON payment_charges FOR INSERT TO app_user
  WITH CHECK (app_role() IN ('guard', 'resident') AND EXISTS (
    SELECT 1 FROM payments p JOIN charges c ON c.house_id = p.house_id
    WHERE p.id = payment_charges.payment_id AND c.id = payment_charges.charge_id AND c.status = 'pending'
      AND c.amount = payment_charges.amount AND p.status = 'submitted' AND p.submitted_by = app_user_id()
      AND (app_role() = 'guard' OR p.method = 'transfer')));

ALTER TABLE payments ADD CONSTRAINT payments_transfer_receipt CHECK (method <> 'transfer' OR receipt_path IS NOT NULL);
