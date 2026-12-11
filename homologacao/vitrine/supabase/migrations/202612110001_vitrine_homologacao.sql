-- Apply only in a new, isolated homologation project. Never in the Gráfica Livre database.
create table public.vitrine_hml (
  workspace_id uuid not null,
  item_id uuid not null,
  selecionado boolean not null default false,
  fotos jsonb not null default '[]'::jsonb check (
    jsonb_typeof(fotos) = 'array' and jsonb_array_length(fotos) <= 5
    and octet_length(fotos::text) <= 1700000
  ),
  revisao integer not null default 1 check (revisao > 0),
  atualizado_em timestamptz not null default now(),
  primary key (workspace_id, item_id)
);
alter table public.vitrine_hml enable row level security;
revoke all on public.vitrine_hml from public, anon, authenticated;
grant select on public.vitrine_hml to service_role;

create function public.vitrine_hml_salvar(
  p_workspace uuid, p_item uuid, p_revisao integer, p_selecionado boolean, p_fotos jsonb
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  anterior public.vitrine_hml;
  resultado public.vitrine_hml;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_workspace::text, 0));
  select * into anterior from public.vitrine_hml where workspace_id=p_workspace and item_id=p_item;
  if coalesce(anterior.revisao, 0) <> p_revisao then
    return jsonb_build_object('erro','conflito');
  end if;
  if anterior.revisao is null then
    if (select count(*) from public.vitrine_hml where workspace_id=p_workspace) >= 12 then
      return jsonb_build_object('erro','limite');
    end if;
    insert into public.vitrine_hml (workspace_id,item_id,selecionado,fotos)
      values (p_workspace,p_item,p_selecionado,p_fotos) returning * into resultado;
  else
    update public.vitrine_hml set selecionado=p_selecionado,fotos=p_fotos,
      revisao=anterior.revisao+1,atualizado_em=now()
      where workspace_id=p_workspace and item_id=p_item returning * into resultado;
  end if;
  return jsonb_build_object('item_id',resultado.item_id,'selecionado',resultado.selecionado,
    'revisao',resultado.revisao,'atualizado_em',resultado.atualizado_em);
end;
$$;
revoke all on function public.vitrine_hml_salvar(uuid,uuid,integer,boolean,jsonb) from public, anon, authenticated;
grant execute on function public.vitrine_hml_salvar(uuid,uuid,integer,boolean,jsonb) to service_role;
