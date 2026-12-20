-- Fotos de Projetos: armazenar uploads novos sem reescrever fotos salvas.
begin;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('projetos-amei-fotos', 'projetos-amei-fotos', false, 180000, array['image/jpeg']);

-- A chave é gráfica/projeto/arquivo; não são aceitos uploads na pasta de outra gráfica.
-- Não concedemos edição ou exclusão do objeto: históricos e relatórios continuam íntegros.
create policy projetos_amei_fotos_le on storage.objects
for select to authenticated using (
  bucket_id = 'projetos-amei-fotos'
  and (select public.current_workspace_role()) = 'owner'
  and split_part(name, '/', 1) = (select public.current_workspace_owner_id())::text
);

create policy projetos_amei_fotos_anexa on storage.objects
for insert to authenticated with check (
  bucket_id = 'projetos-amei-fotos'
  and (select public.current_workspace_role()) = 'owner'
  and split_part(name, '/', 1) = (select public.current_workspace_owner_id())::text
  and name ~ '^[a-f0-9-]{36}/[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}/[a-f0-9]{64}[.]jpg$'
  and not exists (
    select 1 from public.projetos_amei p
    where p.id::text = split_part(name, '/', 2)
      and p.user_id = (select public.current_workspace_owner_id())
      and p.faturado_em is not null
  )
);

create or replace function grafica_projetos_privados.salvar(p_id uuid, p_versao integer, p_dados jsonb)
returns public.projetos_amei
language plpgsql security definer set search_path = ''
as $$
declare
  v_owner uuid := public.current_workspace_owner_id();
  v_cliente_id uuid := nullif(p_dados->>'cliente_id', '')::uuid;
  v_cliente text := coalesce(btrim(p_dados->>'cliente_nome'), '');
  v_custos jsonb := p_dados->'custos';
  v_fotos jsonb := p_dados->'fotos';
  v_total bigint;
  v_projeto public.projetos_amei;
begin
  if auth.uid() is null or v_owner is null or public.current_workspace_role() is distinct from 'owner' then
    raise exception 'Apenas a gestão pode salvar projetos.' using errcode = '42501';
  end if;
  if p_versao is null or p_versao < 0
    or jsonb_typeof(v_custos) is distinct from 'array'
    or jsonb_typeof(v_fotos->'antes') is distinct from 'array'
    or jsonb_typeof(v_fotos->'depois') is distinct from 'array'
  then raise exception 'Dados do projeto inválidos.'; end if;
  if jsonb_array_length(v_custos) > 80 or jsonb_array_length(v_fotos->'antes') > 12
    or jsonb_array_length(v_fotos->'depois') > 12
    or octet_length(v_fotos::text) > 2900000
    or octet_length(v_custos::text) > 70000
  then raise exception 'O projeto excede o limite de fotos ou custos.'; end if;
  if exists (
    select 1 from jsonb_array_elements(v_custos) c
    where jsonb_typeof(c->'nome') is distinct from 'string'
      or char_length(c->>'nome') > 160
      or coalesce(c->>'quantidadeCentesimos', '') !~ '^[0-9]{1,7}$'
      or coalesce(c->>'unitarioCentavos', '') !~ '^[0-9]{1,9}$'
  ) then raise exception 'Há itens de custo inválidos.'; end if;
  if exists (
    select 1 from jsonb_array_elements_text((v_fotos->'antes') || (v_fotos->'depois')) f
    where f is null or not (
      (char_length(f) <= 240000 and f ~ '^data:image/jpeg;base64,[a-zA-Z0-9+/]+={0,2}$')
      or (
        f ~ ('^' || v_owner::text || '/' || p_id::text || '/[a-f0-9]{64}[.]jpg$')
        and exists (select 1 from storage.objects as foto
          where foto.bucket_id = 'projetos-amei-fotos' and foto.name = f)
      )
    )
  ) then raise exception 'Há fotos inválidas.'; end if;
  select coalesce(sum(((c->>'quantidadeCentesimos')::bigint * (c->>'unitarioCentavos')::bigint + 50) / 100), 0)
    into v_total from jsonb_array_elements(v_custos) c;
  if v_cliente_id is not null then
    select left(nome,160) into v_cliente from public.clientes where id = v_cliente_id and user_id = v_owner;
    if not found then raise exception 'Selecione um cliente cadastrado nesta gráfica.'; end if;
  end if;
  if p_versao = 0 then
    insert into public.projetos_amei (id,user_id,titulo,cliente_id,cliente_nome,data_projeto,referencia,
        valor_centavos,custo_centavos,execucao,custos,fotos)
      values (p_id,v_owner,btrim(p_dados->>'titulo'),v_cliente_id,v_cliente,(p_dados->>'data_projeto')::date,
        btrim(p_dados->>'referencia'),(p_dados->>'valor_centavos')::bigint,v_total,
        coalesce(p_dados->>'execucao',''),v_custos,v_fotos)
      on conflict (id) do nothing returning * into v_projeto;
  else
    update public.projetos_amei set titulo=btrim(p_dados->>'titulo'),cliente_id=v_cliente_id,cliente_nome=v_cliente,
      data_projeto=(p_dados->>'data_projeto')::date,referencia=btrim(p_dados->>'referencia'),
      valor_centavos=(p_dados->>'valor_centavos')::bigint,custo_centavos=v_total,
      execucao=coalesce(p_dados->>'execucao',''),custos=v_custos,fotos=v_fotos,versao=versao+1,atualizado_em=now()
      where id=p_id and user_id=v_owner and versao=p_versao and faturado_em is null returning * into v_projeto;
  end if;
  if not found then raise exception 'O projeto mudou em outra sessão. Reabra o registro antes de salvar novamente.'; end if;
  return v_projeto;
end;
$$;

commit;
