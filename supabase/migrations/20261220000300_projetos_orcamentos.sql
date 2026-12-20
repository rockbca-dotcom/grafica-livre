begin;

-- Não corrige nem apaga cobranças antigas. Duplicidades existentes bloqueiam a migração
-- para que a gestão as revise separadamente.
create unique index faturas_uma_por_orcamento_amei
  on public.faturas(user_id, orcamento_id) where orcamento_id is not null;

alter table public.projetos_amei
  add column orcamento_id uuid,
  add column orcamento_snapshot jsonb,
  add constraint projetos_amei_orcamento_coerente check (
    (orcamento_id is null and orcamento_snapshot is null)
    or (orcamento_id is not null and jsonb_typeof(orcamento_snapshot) is not distinct from 'object')
  );

create function public.salvar_projeto_com_orcamento_amei(
  p_id uuid, p_versao integer, p_dados jsonb, p_orcamento uuid, p_reaplicar boolean
) returns public.projetos_amei
language plpgsql security definer set search_path = ''
as $$
declare
  v_owner uuid := public.current_workspace_owner_id();
  v_orc public.orcamentos;
  v_p public.projetos_amei;
begin
  if auth.uid() is null or v_owner is null or public.current_workspace_role() is distinct from 'owner' then
    raise exception 'Apenas a gestão pode salvar projetos.' using errcode = '42501';
  end if;
  v_p := grafica_projetos_privados.salvar(p_id,p_versao,p_dados);
  if p_orcamento is not distinct from v_p.orcamento_id and not coalesce(p_reaplicar,false) then
    if p_orcamento is not null and (v_p.orcamento_snapshot->>'cliente_id')::uuid is distinct from v_p.cliente_id then
      raise exception 'Desvincule o orçamento antes de trocar o cliente.';
    end if;
    return v_p;
  end if;
  if p_orcamento is null then
    update public.projetos_amei set orcamento_id=null,orcamento_snapshot=null
    where id=p_id and user_id=v_owner returning * into v_p;
    return v_p;
  end if;
  select * into v_orc from public.orcamentos
    where id=p_orcamento and user_id=v_owner and status in ('pendente','aprovado','faturado');
  if not found then raise exception 'Selecione um orçamento válido desta gráfica.'; end if;
  if v_orc.cliente_id is distinct from v_p.cliente_id or v_orc.total is distinct from v_p.valor_centavos then
    raise exception 'O orçamento mudou ou os dados não correspondem. Selecione-o novamente.';
  end if;
  update public.projetos_amei set orcamento_id=v_orc.id,
    orcamento_snapshot=jsonb_build_object('numero',v_orc.numero,'cliente_id',v_orc.cliente_id,
      'total',v_orc.total,'itens',v_orc.itens,'subtotal',v_orc.subtotal,'frete',v_orc.frete,
      'imposto_padrao',v_orc.imposto_padrao,'desconto',v_orc.desconto,
      'condicoes_pagamento',v_orc.condicoes_pagamento)
  where id=p_id and user_id=v_owner returning * into v_p;
  return v_p;
end;
$$;

-- Mantém o ponto de entrada original. A fatura, o card, a despesa
-- e o vínculo com o orçamento só são gravados juntos.
create or replace function public.faturar_projeto_amei(
  p_id uuid,p_versao integer,p_vencimento date,p_forma text
) returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_owner uuid := public.current_workspace_owner_id();
  v_p public.projetos_amei;
  v_orc public.orcamentos;
  v_result jsonb;
  v_fatura_existente text;
  v_snapshot jsonb;
begin
  if auth.uid() is null or v_owner is null or public.current_workspace_role() is distinct from 'owner' then
    raise exception 'Apenas a gestão pode faturar projetos.' using errcode = '42501';
  end if;
  select * into v_p from public.projetos_amei where id=p_id and user_id=v_owner for update;
  if not found then raise exception 'Projeto não encontrado.'; end if;
  if v_p.inativo_em is not null then raise exception 'Restaure o projeto antes de faturar.'; end if;
  if v_p.faturado_em is not null or v_p.orcamento_id is null then
    return grafica_projetos_privados.faturar(p_id,p_versao,p_vencimento,p_forma);
  end if;
  select * into v_orc from public.orcamentos where id=v_p.orcamento_id and user_id=v_owner for update;
  if not found then raise exception 'O orçamento vinculado não está mais disponível.'; end if;
  select numero into v_fatura_existente from public.faturas
    where user_id=v_owner and orcamento_id=v_orc.id;
  if v_fatura_existente is not null or v_orc.status='faturado' then
    raise exception 'O orçamento % já foi faturado (%). Nenhuma nova cobrança foi criada.',
      v_orc.numero, coalesce(v_fatura_existente,'consulte Faturas');
  end if;
  if v_orc.status not in ('pendente','aprovado') then
    raise exception 'O orçamento vinculado não está disponível para faturamento.';
  end if;
  v_snapshot := jsonb_build_object('numero',v_orc.numero,'cliente_id',v_orc.cliente_id,
    'total',v_orc.total,'itens',v_orc.itens,'subtotal',v_orc.subtotal,'frete',v_orc.frete,
    'imposto_padrao',v_orc.imposto_padrao,'desconto',v_orc.desconto,'condicoes_pagamento',v_orc.condicoes_pagamento);
  if v_snapshot is distinct from v_p.orcamento_snapshot or v_orc.cliente_id is distinct from v_p.cliente_id
      or v_orc.total is distinct from v_p.valor_centavos then
    raise exception 'Os dados do projeto e do orçamento não correspondem. Reaplique o orçamento antes de faturar.';
  end if;
  v_result := grafica_projetos_privados.faturar(p_id,p_versao,p_vencimento,p_forma);
  update public.faturas f set orcamento_id=v_orc.id,itens=v_orc.itens,subtotal=v_orc.subtotal,
    frete=v_orc.frete,imposto_padrao=v_orc.imposto_padrao,desconto=v_orc.desconto,
    condicoes_pagamento=v_orc.condicoes_pagamento,
    observacoes='Projeto ' || v_p.referencia || ' · Orçamento ' || v_orc.numero
    where f.id=(select fatura_id from public.projetos_amei where id=p_id and user_id=v_owner)
       and f.user_id=v_owner;
  if not found then raise exception 'Não foi possível vincular a fatura ao orçamento.'; end if;
  update public.orcamentos set status='faturado' where id=v_orc.id and user_id=v_owner;
  return v_result;
exception when unique_violation then
  raise exception 'A fatura não foi criada. Verifique se este orçamento já foi faturado.';
end;
$$;

-- O faturamento autorizado passa pela função pública que verifica o orçamento.
revoke execute on function grafica_projetos_privados.faturar(uuid,integer,date,text) from authenticated;
revoke all on function public.salvar_projeto_com_orcamento_amei(uuid,integer,jsonb,uuid,boolean)
  from public, anon, authenticated;
grant execute on function public.salvar_projeto_com_orcamento_amei(uuid,integer,jsonb,uuid,boolean) to authenticated;
commit;
