-- Read-only structural check. Target gntgpottpdtyrrytpaon.
select
 (select count(*)=4 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname in ('pro_settings','pro_ingredients','pro_recipes','pro_recipe_items') and c.relkind='r') as all_four_tables,
 (select count(*)=4 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname in ('pro_settings','pro_ingredients','pro_recipes','pro_recipe_items') and c.relrowsecurity) as all_four_rls,
 (select count(*)=4 from pg_policies where schemaname='public' and tablename in ('pro_settings','pro_ingredients','pro_recipes','pro_recipe_items') and policyname='pro_owner') as all_four_owner_policies,
 (select bool_and(not has_table_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,DELETE')) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname in ('pro_settings','pro_ingredients','pro_recipes','pro_recipe_items')) as anonymous_blocked,
 to_regprocedure('public.pro_ensure_workspace()') is not null as workspace_rpc_exists,
 not has_function_privilege('anon','public.pro_ensure_workspace()','EXECUTE') as anonymous_rpc_blocked,
 (select count(*)=2 from pg_constraint where conrelid=to_regclass('public.pro_recipe_items') and contype='f' and cardinality(conkey)=2) as composite_workspace_fks,
 not has_column_privilege('authenticated','public.pro_ingredients','unit','UPDATE') as ingredient_unit_frozen;
-- Eight true values expected. Real isolation, revoked access, and write tests still required.
