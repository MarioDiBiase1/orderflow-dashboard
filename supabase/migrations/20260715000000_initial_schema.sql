


SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;


CREATE SCHEMA IF NOT EXISTS "public";


ALTER SCHEMA "public" OWNER TO "pg_database_owner";


COMMENT ON SCHEMA "public" IS 'standard public schema';



CREATE OR REPLACE FUNCTION "public"."prevent_processed_order_deletion"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
begin
  if old.payment_status <> 'PENDING' then
    raise exception
      'Non è possibile eliminare un ordine con pagamento già elaborato.';
  end if;

  return old;
end;
$$;


ALTER FUNCTION "public"."prevent_processed_order_deletion"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."recalculate_order_total"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  target_order_id uuid;
begin
  if tg_op = 'DELETE' then
    target_order_id := old.order_id;
  else
    target_order_id := new.order_id;
  end if;

  update public.orders
  set total_amount = coalesce(
    (
      select sum(order_items.line_total)
      from public.order_items
      where order_items.order_id = target_order_id
    ),
    0
  )
  where orders.id = target_order_id;

  if (
    tg_op = 'UPDATE'
    and old.order_id is distinct from new.order_id
  ) then
    update public.orders
    set total_amount = coalesce(
      (
        select sum(order_items.line_total)
        from public.order_items
        where order_items.order_id = old.order_id
      ),
      0
    )
    where orders.id = old.order_id;
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;

  return new;
end;
$$;


ALTER FUNCTION "public"."recalculate_order_total"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."save_order_with_items"("p_order_id" "uuid", "p_customer_id" "uuid", "p_status" "text", "p_notes" "text", "p_items" "jsonb") RETURNS "uuid"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare
  v_order_id uuid;
  v_payment_status text;
  v_item jsonb;
  v_product_id uuid;
  v_quantity integer;
  v_product_name text;
  v_unit_price numeric(12, 2);
begin
  if auth.uid() is null then
    raise exception 'Utente non autenticato';
  end if;

  if p_status not in (
    'DRAFT',
    'CONFIRMED',
    'PROCESSING',
    'COMPLETED',
    'CANCELLED'
  ) then
    raise exception 'Stato ordine non valido';
  end if;

  if (
    p_items is null
    or jsonb_typeof(p_items) <> 'array'
    or jsonb_array_length(p_items) = 0
  ) then
    raise exception
      'L''ordine deve contenere almeno un prodotto';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_items) as elements(value)
    group by value ->> 'product_id'
    having count(*) > 1
  ) then
    raise exception
      'Lo stesso prodotto non può comparire più volte';
  end if;

  if not exists (
    select 1
    from public.customers
    where customers.id = p_customer_id
      and customers.user_id = auth.uid()
  ) then
    raise exception
      'Cliente inesistente o non appartenente all''utente';
  end if;

  if p_order_id is null then
    insert into public.orders (
      customer_id,
      status,
      payment_status,
      total_amount,
      notes
    )
    values (
      p_customer_id,
      p_status,
      'PENDING',
      0,
      nullif(btrim(p_notes), '')
    )
    returning id into v_order_id;
  else
    select orders.payment_status
    into v_payment_status
    from public.orders
    where orders.id = p_order_id
      and orders.user_id = auth.uid();

    if not found then
      raise exception
        'Ordine inesistente o non appartenente all''utente';
    end if;

    if v_payment_status <> 'PENDING' then
      raise exception
        'Non puoi modificare i prodotti di un ordine già pagato o rimborsato';
    end if;

    v_order_id := p_order_id;

    update public.orders
    set
      customer_id = p_customer_id,
      status = p_status,
      notes = nullif(btrim(p_notes), '')
    where orders.id = v_order_id;

    delete from public.order_items
    where order_items.order_id = v_order_id;
  end if;

  for v_item in
    select value
    from jsonb_array_elements(p_items) as elements(value)
  loop
    if coalesce(v_item ->> 'product_id', '') = '' then
      raise exception
        'Uno degli elementi non contiene il prodotto';
    end if;

    begin
      v_product_id :=
        (v_item ->> 'product_id')::uuid;

      v_quantity :=
        (v_item ->> 'quantity')::integer;
    exception
      when invalid_text_representation
        or numeric_value_out_of_range
      then
        raise exception
          'Prodotto o quantità non validi';
    end;

    if v_quantity <= 0 then
      raise exception
        'La quantità deve essere maggiore di zero';
    end if;

    select
      products.name,
      products.price
    into
      v_product_name,
      v_unit_price
    from public.products
    where products.id = v_product_id
      and products.user_id = auth.uid()
      and products.active = true;

    if not found then
      raise exception
        'Prodotto inesistente, non autorizzato o disattivato';
    end if;

    insert into public.order_items (
      order_id,
      product_id,
      product_name,
      quantity,
      unit_price
    )
    values (
      v_order_id,
      v_product_id,
      v_product_name,
      v_quantity,
      v_unit_price
    );
  end loop;

  return v_order_id;
end;
$$;


ALTER FUNCTION "public"."save_order_with_items"("p_order_id" "uuid", "p_customer_id" "uuid", "p_status" "text", "p_notes" "text", "p_items" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."update_updated_at_column"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
begin
  new.updated_at = now();
  return new;
end;
$$;


ALTER FUNCTION "public"."update_updated_at_column"() OWNER TO "postgres";

SET default_tablespace = '';

SET default_table_access_method = "heap";


CREATE TABLE IF NOT EXISTS "public"."customers" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" DEFAULT "auth"."uid"() NOT NULL,
    "company_name" "text" NOT NULL,
    "contact_name" "text" NOT NULL,
    "email" "text" NOT NULL,
    "phone" "text",
    "vat_number" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."customers" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."order_items" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" DEFAULT "auth"."uid"() NOT NULL,
    "order_id" "uuid" NOT NULL,
    "product_id" "uuid" NOT NULL,
    "product_name" "text" NOT NULL,
    "quantity" integer DEFAULT 1 NOT NULL,
    "unit_price" numeric(12,2) NOT NULL,
    "line_total" numeric GENERATED ALWAYS AS ((("quantity")::numeric * "unit_price")) STORED,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "order_items_quantity_check" CHECK (("quantity" > 0)),
    CONSTRAINT "order_items_unit_price_check" CHECK (("unit_price" >= (0)::numeric))
);


ALTER TABLE "public"."order_items" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."orders" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "order_number" bigint NOT NULL,
    "user_id" "uuid" DEFAULT "auth"."uid"() NOT NULL,
    "customer_id" "uuid" NOT NULL,
    "status" "text" DEFAULT 'DRAFT'::"text" NOT NULL,
    "payment_status" "text" DEFAULT 'PENDING'::"text" NOT NULL,
    "total_amount" numeric(12,2) DEFAULT 0 NOT NULL,
    "notes" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "stripe_checkout_session_id" "text",
    "paid_at" timestamp with time zone,
    CONSTRAINT "orders_payment_status_check" CHECK (("payment_status" = ANY (ARRAY['PENDING'::"text", 'PAID'::"text", 'FAILED'::"text", 'REFUNDED'::"text"]))),
    CONSTRAINT "orders_status_check" CHECK (("status" = ANY (ARRAY['DRAFT'::"text", 'CONFIRMED'::"text", 'PROCESSING'::"text", 'COMPLETED'::"text", 'CANCELLED'::"text"]))),
    CONSTRAINT "orders_total_amount_check" CHECK (("total_amount" >= (0)::numeric))
);


ALTER TABLE "public"."orders" OWNER TO "postgres";


ALTER TABLE "public"."orders" ALTER COLUMN "order_number" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."orders_order_number_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."products" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" DEFAULT "auth"."uid"() NOT NULL,
    "name" "text" NOT NULL,
    "description" "text",
    "price" numeric(12,2) NOT NULL,
    "active" boolean DEFAULT true NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "products_price_check" CHECK (("price" >= (0)::numeric))
);


ALTER TABLE "public"."products" OWNER TO "postgres";


ALTER TABLE ONLY "public"."customers"
    ADD CONSTRAINT "customers_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."order_items"
    ADD CONSTRAINT "order_items_order_product_unique" UNIQUE ("order_id", "product_id");



ALTER TABLE ONLY "public"."order_items"
    ADD CONSTRAINT "order_items_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."orders"
    ADD CONSTRAINT "orders_order_number_key" UNIQUE ("order_number");



ALTER TABLE ONLY "public"."orders"
    ADD CONSTRAINT "orders_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."products"
    ADD CONSTRAINT "products_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."products"
    ADD CONSTRAINT "products_user_name_unique" UNIQUE ("user_id", "name");



CREATE INDEX "order_items_order_id_index" ON "public"."order_items" USING "btree" ("order_id");



CREATE INDEX "order_items_product_id_index" ON "public"."order_items" USING "btree" ("product_id");



CREATE INDEX "order_items_user_id_index" ON "public"."order_items" USING "btree" ("user_id");



CREATE INDEX "orders_created_at_index" ON "public"."orders" USING "btree" ("created_at" DESC);



CREATE INDEX "orders_customer_id_index" ON "public"."orders" USING "btree" ("customer_id");



CREATE UNIQUE INDEX "orders_stripe_checkout_session_id_unique" ON "public"."orders" USING "btree" ("stripe_checkout_session_id") WHERE ("stripe_checkout_session_id" IS NOT NULL);



CREATE INDEX "orders_user_id_index" ON "public"."orders" USING "btree" ("user_id");



CREATE INDEX "products_created_at_index" ON "public"."products" USING "btree" ("created_at" DESC);



CREATE INDEX "products_user_id_index" ON "public"."products" USING "btree" ("user_id");



CREATE OR REPLACE TRIGGER "prevent_processed_order_deletion_trigger" BEFORE DELETE ON "public"."orders" FOR EACH ROW EXECUTE FUNCTION "public"."prevent_processed_order_deletion"();



CREATE OR REPLACE TRIGGER "recalculate_order_total_trigger" AFTER INSERT OR DELETE OR UPDATE ON "public"."order_items" FOR EACH ROW EXECUTE FUNCTION "public"."recalculate_order_total"();



CREATE OR REPLACE TRIGGER "update_orders_updated_at" BEFORE UPDATE ON "public"."orders" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();



CREATE OR REPLACE TRIGGER "update_products_updated_at" BEFORE UPDATE ON "public"."products" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();



ALTER TABLE ONLY "public"."customers"
    ADD CONSTRAINT "customers_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."order_items"
    ADD CONSTRAINT "order_items_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."order_items"
    ADD CONSTRAINT "order_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."order_items"
    ADD CONSTRAINT "order_items_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."orders"
    ADD CONSTRAINT "orders_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."orders"
    ADD CONSTRAINT "orders_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."products"
    ADD CONSTRAINT "products_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE "public"."customers" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "customers_delete_own" ON "public"."customers" FOR DELETE TO "authenticated" USING ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



CREATE POLICY "customers_insert_own" ON "public"."customers" FOR INSERT TO "authenticated" WITH CHECK ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



CREATE POLICY "customers_select_own" ON "public"."customers" FOR SELECT TO "authenticated" USING ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



CREATE POLICY "customers_update_own" ON "public"."customers" FOR UPDATE TO "authenticated" USING ((( SELECT "auth"."uid"() AS "uid") = "user_id")) WITH CHECK ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



ALTER TABLE "public"."order_items" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "order_items_delete_own" ON "public"."order_items" FOR DELETE TO "authenticated" USING ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



CREATE POLICY "order_items_insert_own" ON "public"."order_items" FOR INSERT TO "authenticated" WITH CHECK (((( SELECT "auth"."uid"() AS "uid") = "user_id") AND (EXISTS ( SELECT 1
   FROM "public"."orders"
  WHERE (("orders"."id" = "order_items"."order_id") AND ("orders"."user_id" = ( SELECT "auth"."uid"() AS "uid"))))) AND (EXISTS ( SELECT 1
   FROM "public"."products"
  WHERE (("products"."id" = "order_items"."product_id") AND ("products"."user_id" = ( SELECT "auth"."uid"() AS "uid")))))));



CREATE POLICY "order_items_select_own" ON "public"."order_items" FOR SELECT TO "authenticated" USING ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



CREATE POLICY "order_items_update_own" ON "public"."order_items" FOR UPDATE TO "authenticated" USING ((( SELECT "auth"."uid"() AS "uid") = "user_id")) WITH CHECK (((( SELECT "auth"."uid"() AS "uid") = "user_id") AND (EXISTS ( SELECT 1
   FROM "public"."orders"
  WHERE (("orders"."id" = "order_items"."order_id") AND ("orders"."user_id" = ( SELECT "auth"."uid"() AS "uid"))))) AND (EXISTS ( SELECT 1
   FROM "public"."products"
  WHERE (("products"."id" = "order_items"."product_id") AND ("products"."user_id" = ( SELECT "auth"."uid"() AS "uid")))))));



ALTER TABLE "public"."orders" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "orders_delete_own" ON "public"."orders" FOR DELETE TO "authenticated" USING ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



CREATE POLICY "orders_insert_own" ON "public"."orders" FOR INSERT TO "authenticated" WITH CHECK (((( SELECT "auth"."uid"() AS "uid") = "user_id") AND (EXISTS ( SELECT 1
   FROM "public"."customers"
  WHERE (("customers"."id" = "orders"."customer_id") AND ("customers"."user_id" = ( SELECT "auth"."uid"() AS "uid")))))));



CREATE POLICY "orders_select_own" ON "public"."orders" FOR SELECT TO "authenticated" USING ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



CREATE POLICY "orders_update_own" ON "public"."orders" FOR UPDATE TO "authenticated" USING ((( SELECT "auth"."uid"() AS "uid") = "user_id")) WITH CHECK (((( SELECT "auth"."uid"() AS "uid") = "user_id") AND (EXISTS ( SELECT 1
   FROM "public"."customers"
  WHERE (("customers"."id" = "orders"."customer_id") AND ("customers"."user_id" = ( SELECT "auth"."uid"() AS "uid")))))));



ALTER TABLE "public"."products" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "products_delete_own" ON "public"."products" FOR DELETE TO "authenticated" USING ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



CREATE POLICY "products_insert_own" ON "public"."products" FOR INSERT TO "authenticated" WITH CHECK ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



CREATE POLICY "products_select_own" ON "public"."products" FOR SELECT TO "authenticated" USING ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



CREATE POLICY "products_update_own" ON "public"."products" FOR UPDATE TO "authenticated" USING ((( SELECT "auth"."uid"() AS "uid") = "user_id")) WITH CHECK ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



GRANT USAGE ON SCHEMA "public" TO "postgres";
GRANT USAGE ON SCHEMA "public" TO "anon";
GRANT USAGE ON SCHEMA "public" TO "authenticated";
GRANT USAGE ON SCHEMA "public" TO "service_role";



GRANT ALL ON FUNCTION "public"."prevent_processed_order_deletion"() TO "anon";
GRANT ALL ON FUNCTION "public"."prevent_processed_order_deletion"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."prevent_processed_order_deletion"() TO "service_role";



GRANT ALL ON FUNCTION "public"."recalculate_order_total"() TO "anon";
GRANT ALL ON FUNCTION "public"."recalculate_order_total"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."recalculate_order_total"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."save_order_with_items"("p_order_id" "uuid", "p_customer_id" "uuid", "p_status" "text", "p_notes" "text", "p_items" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."save_order_with_items"("p_order_id" "uuid", "p_customer_id" "uuid", "p_status" "text", "p_notes" "text", "p_items" "jsonb") TO "anon";
GRANT ALL ON FUNCTION "public"."save_order_with_items"("p_order_id" "uuid", "p_customer_id" "uuid", "p_status" "text", "p_notes" "text", "p_items" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."save_order_with_items"("p_order_id" "uuid", "p_customer_id" "uuid", "p_status" "text", "p_notes" "text", "p_items" "jsonb") TO "service_role";



GRANT ALL ON FUNCTION "public"."update_updated_at_column"() TO "anon";
GRANT ALL ON FUNCTION "public"."update_updated_at_column"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_updated_at_column"() TO "service_role";



GRANT ALL ON TABLE "public"."customers" TO "anon";
GRANT ALL ON TABLE "public"."customers" TO "authenticated";
GRANT ALL ON TABLE "public"."customers" TO "service_role";



GRANT ALL ON TABLE "public"."order_items" TO "anon";
GRANT ALL ON TABLE "public"."order_items" TO "authenticated";
GRANT ALL ON TABLE "public"."order_items" TO "service_role";



GRANT ALL ON TABLE "public"."orders" TO "anon";
GRANT ALL ON TABLE "public"."orders" TO "authenticated";
GRANT ALL ON TABLE "public"."orders" TO "service_role";



GRANT ALL ON SEQUENCE "public"."orders_order_number_seq" TO "anon";
GRANT ALL ON SEQUENCE "public"."orders_order_number_seq" TO "authenticated";
GRANT ALL ON SEQUENCE "public"."orders_order_number_seq" TO "service_role";



GRANT ALL ON TABLE "public"."products" TO "anon";
GRANT ALL ON TABLE "public"."products" TO "authenticated";
GRANT ALL ON TABLE "public"."products" TO "service_role";



ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "service_role";







