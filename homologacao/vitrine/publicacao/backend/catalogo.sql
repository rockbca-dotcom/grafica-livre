begin;
do $$
begin
  if to_regclass('public.itens') is not null or to_regclass('public.vitrine_hml') is null then
    raise exception 'Execute somente no projeto separado de vitrine.';
  end if;
end $$;

alter table public.vitrine_hml add column if not exists site_revisao integer;
create table if not exists public.amei_catalogo_site (
  singleton boolean primary key default true check(singleton),
  workspace_id uuid not null,
  itens jsonb not null default '[]'::jsonb check(jsonb_typeof(itens) = 'array' and jsonb_array_length(itens) <= 1000),
  fotos_desde timestamptz not null default now(),
  atualizado_em timestamptz
);
alter table public.amei_catalogo_site enable row level security;
revoke all on table public.amei_catalogo_site from public, anon, authenticated, service_role;
grant select, update on table public.amei_catalogo_site to service_role;
insert into public.amei_catalogo_site(workspace_id) values ('__WORKSPACE__') on conflict do nothing;

create or replace function public.amei_site_liberar_foto(p_workspace uuid,p_item uuid,p_revisao integer)
returns boolean language sql security definer set search_path='' as $$
 with changed as (
   update public.vitrine_hml set site_revisao=p_revisao
   where workspace_id=p_workspace and item_id=p_item and revisao=p_revisao
     and exists(select 1 from public.amei_catalogo_site c where c.singleton and c.workspace_id=p_workspace)
   returning 1
 ) select exists(select 1 from changed);
$$;
revoke all on function public.amei_site_liberar_foto(uuid,uuid,integer) from public, anon, authenticated;
grant execute on function public.amei_site_liberar_foto(uuid,uuid,integer) to service_role;

create or replace function public.amei_catalogo_listar()
returns jsonb language sql stable security definer set search_path = ''
as $$
  select case when c.atualizado_em is null then null else
    jsonb_build_object('rows', coalesce((
       select jsonb_agg(jsonb_build_object(
          'id', md5(x->>'id'),
          'nome', x->'nome',
          'categoria', x->'categoria',
          'segmento', x->'segmento',
          'unit', x->'unit',
          'area', x->'area',
          'foto', exists (
             select 1 from public.vitrine_hml p
             where p.workspace_id = c.workspace_id and p.item_id::text = x->>'id'
               and p.selecionado and p.revisao=p.site_revisao and p.atualizado_em >= c.fotos_desde and jsonb_array_length(p.fotos)>0
          )
       ) order by idx) from jsonb_array_elements(c.itens) with ordinality as i(x,idx)
    ), '[]'::jsonb)) end
  from public.amei_catalogo_site c where c.singleton
$$;
revoke all on function public.amei_catalogo_listar() from public, anon, authenticated;
grant execute on function public.amei_catalogo_listar() to service_role;

create or replace function public.amei_catalogo_foto(p_hash text)
returns text language sql stable security definer set search_path = ''
as $$
  select p.fotos->0->>'imagem'
  from public.amei_catalogo_site c
  join public.vitrine_hml p on p.workspace_id=c.workspace_id
  where c.singleton and p.selecionado and p.revisao=p.site_revisao and p.atualizado_em>=c.fotos_desde
    and md5(p.item_id::text)=p_hash and p_hash ~ '^[a-f0-9]{32}$'
    and exists (select 1 from jsonb_array_elements(c.itens) as i(x) where x->>'id'=p.item_id::text)
$$;
revoke all on function public.amei_catalogo_foto(text) from public, anon, authenticated;
grant execute on function public.amei_catalogo_foto(text) to service_role;
-- Expand only the isolated photo editor, enough for the original 116 items.
do $$
declare definition text; nextdef text;
begin
  definition:=pg_get_functiondef('public.vitrine_hml_salvar(uuid,uuid,integer,boolean,jsonb)'::regprocedure);
  nextdef:=regexp_replace(definition,'>=[[:space:]]*12([^0-9]|$)','>=150\1');
  if nextdef<>definition then execute nextdef; end if;
end $$;
commit;
