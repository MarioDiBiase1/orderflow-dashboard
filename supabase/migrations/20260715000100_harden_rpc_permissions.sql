revoke all
on function public.save_order_with_items(
  uuid,
  uuid,
  text,
  text,
  jsonb
)
from public;

revoke all
on function public.save_order_with_items(
  uuid,
  uuid,
  text,
  text,
  jsonb
)
from anon;

grant execute
on function public.save_order_with_items(
  uuid,
  uuid,
  text,
  text,
  jsonb
)
to authenticated;

grant execute
on function public.save_order_with_items(
  uuid,
  uuid,
  text,
  text,
  jsonb
)
to service_role;