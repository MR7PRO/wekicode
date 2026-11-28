CREATE OR REPLACE FUNCTION public.guard_order_completion()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.status = 'completed' AND OLD.status IS DISTINCT FROM 'completed' THEN
    IF (OLD.status = 'submitted' AND (select auth.uid()) = OLD.buyer_id)
       OR (OLD.status = 'disputed' AND
           (select public.has_role((select auth.uid()), 'admin'))) THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'order_completion_forbidden' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER guard_order_completion
BEFORE UPDATE ON public.marketplace_orders
FOR EACH ROW EXECUTE FUNCTION public.guard_order_completion();