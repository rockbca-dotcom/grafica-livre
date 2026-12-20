-- Alteração aditiva; não remove projetos, anexos nem lançamentos financeiros.
begin;
alter table public.projetos_amei add column inativo_em timestamptz;

-- A migração de fotos (quando instalada) permite enviar arquivos antes do
-- primeiro salvamento. Uma ficha existente e inativa não aceita novos envios,
-- mas continua permitindo a leitura dos anexos já salvos.
do $$
begin
  if exists (
    select 1 from pg_catalog.pg_policies where schemaname = 'storage'
      and tablename = 'objects' and policyname = 'projetos_amei_fotos_anexa'
  ) then
    execute $policy$
      alter policy projetos_amei_fotos_anexa on storage.objects with check (
        bucket_id = 'projetos-amei-fotos'
        and (select public.current_workspace_role()) = 'owner'
        and split_part(name, '/', 1) = (select public.current_workspace_owner_id())::text
        and name ~ '^[a-f0-9-]{36}/[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}/[a-f0-9]{64}[.]jpg$'
        and not exists (
          select 1 from public.projetos_amei p where p.id::text = split_part(name, '/', 2)
            and p.user_id = (select public.current_workspace_owner_id())
            and (p.faturado_em is not null or p.inativo_em is not null)
        )
      )
    $policy$;
  end if;
end;
$$;

create function grafica_projetos_privados.proteger_projeto_inativo()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  -- As versões anteriores da API ainda podem tentar editar ou faturar uma
  -- ficha inativa. Bloqueie a escrita no banco, inclusive em outra sessão.
  if old.inativo_em is not null and new.inativo_em is not null then
    raise exception 'Restaure o projeto antes de alterar a ficha.' using errcode = '55000';
  end if;
  if new.inativo_em is distinct from old.inativo_em and
     ((to_jsonb(new) - array['inativo_em','versao','atualizado_em']) is distinct from
      (to_jsonb(old) - array['inativo_em','versao','atualizado_em'])
      or new.versao <> old.versao + 1)
  then
    raise exception 'A mudança de estado não pode alterar a ficha.' using errcode = '55000';
  end if;
  return new;
end;
$$;

create trigger proteger_projeto_inativo before update on public.projetos_amei
for each row execute function grafica_projetos_privados.proteger_projeto_inativo();

create function grafica_projetos_privados.mudar_estado_projeto(p_id uuid, p_versao integer, p_acao text)
returns integer language plpgsql security definer set search_path = ''
as $$
declare
  v_owner uuid := public.current_workspace_owner_id();
  v_versao integer;
begin
  if auth.uid() is null or v_owner is null or public.current_workspace_role() is distinct from 'owner' then
    raise exception 'Apenas o proprietário pode mover ou restaurar projetos.' using errcode = '42501';
  end if;
  if p_versao is null or p_versao < 1 or p_acao is null
    or p_acao not in ('lixeira','restaurar','arquivar','desarquivar') then
    raise exception 'Ação de projeto inválida.' using errcode = '22023';
  end if;

  update public.projetos_amei as p
  set inativo_em = case when p_acao in ('lixeira','arquivar') then now() else null end,
      versao = p.versao + 1, atualizado_em = now()
  where p.id = p_id and p.user_id = v_owner and p.versao = p_versao
    and case p_acao
      when 'lixeira' then p.inativo_em is null and p.faturado_em is null
      when 'restaurar' then p.inativo_em is not null and p.faturado_em is null
      when 'arquivar' then p.inativo_em is null and p.faturado_em is not null
      when 'desarquivar' then p.inativo_em is not null and p.faturado_em is not null
      else false
    end
  returning p.versao into v_versao;

  if not found then
    raise exception 'Não foi possível mudar o estado. Reabra o projeto e confira a situação atual.' using errcode = '55000';
  end if;
  return v_versao;
end;
$$;

create function public.mudar_estado_projeto_amei(p_id uuid,p_versao integer,p_acao text)
returns integer language sql security invoker set search_path = ''
as $$ select grafica_projetos_privados.mudar_estado_projeto(p_id,p_versao,p_acao); $$;

revoke all on function grafica_projetos_privados.proteger_projeto_inativo(),
  grafica_projetos_privados.mudar_estado_projeto(uuid,integer,text),
  public.mudar_estado_projeto_amei(uuid,integer,text) from public, anon, authenticated;
grant execute on function grafica_projetos_privados.mudar_estado_projeto(uuid,integer,text),
  public.mudar_estado_projeto_amei(uuid,integer,text) to authenticated;
commit;
