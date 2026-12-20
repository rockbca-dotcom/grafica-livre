begin;
do $$
begin
  if to_regclass('public.itens') is not null or to_regclass('public.amei_catalogo_site') is null then
    raise exception 'Execute somente no projeto separado de vitrine.';
  end if;
end $$;

-- A primeira instalação mantém os itens do catálogo atual. Novos itens
-- dependem de seleção explícita. Reaplicar não restaura itens ocultados.
do $$
begin
  if to_regclass('public.amei_vitrine_selecao') is null then
    create table public.amei_vitrine_selecao (
      workspace_id uuid not null,
      item_id uuid not null,
      primary key (workspace_id, item_id)
    );
    alter table public.amei_vitrine_selecao enable row level security;
    insert into public.amei_vitrine_selecao(workspace_id,item_id)
      select c.workspace_id, (x->>'id')::uuid
      from public.amei_catalogo_site c
      cross join lateral jsonb_array_elements(c.itens) as i(x)
      where c.singleton and (x->>'id') ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
      on conflict do nothing;
  end if;
end $$;
revoke all on table public.amei_vitrine_selecao from public, anon, authenticated, service_role;
grant select, insert, delete on table public.amei_vitrine_selecao to service_role;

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
       where exists (
         select 1 from public.amei_vitrine_selecao h
         where h.workspace_id=c.workspace_id and h.item_id::text=x->>'id'
       )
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
    and exists (
      select 1 from public.amei_vitrine_selecao h
      where h.workspace_id=c.workspace_id and h.item_id=p.item_id
    )
    and exists (select 1 from jsonb_array_elements(c.itens) as i(x) where x->>'id'=p.item_id::text)
$$;
revoke all on function public.amei_catalogo_foto(text) from public, anon, authenticated;
grant execute on function public.amei_catalogo_foto(text) to service_role;
commit;
