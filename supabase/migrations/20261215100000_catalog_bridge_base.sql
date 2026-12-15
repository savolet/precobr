-- T2 (ponte do catálogo real): base. Aditiva e idempotente.
-- Rollback: drop function public.catalog_item_category(text,text); drop table public.catalog_category_rules;
--           drop index public.uq_catalog_items_legacy_product;
-- (uq_chain_prices_product_chain já existia e não é tocado aqui.)

-- 1. Cada produto antigo é vinculado a no máximo UM item real.
create unique index if not exists uq_catalog_items_legacy_product
  on public.catalog_items (legacy_product_id) where legacy_product_id is not null;

-- 2. Regras de categoria: traduz nome + grupo do catálogo para as categorias legíveis das telas.
create table if not exists public.catalog_category_rules (
  id        serial primary key,
  grupo     text not null check (grupo in ('mercearia','laticinios_frios','bebidas','limpeza')),
  padrao    text not null,            -- regex POSIX, sem distinção de maiúsculas (~*)
  categoria text not null,
  prioridade int not null default 100, -- menor = testa primeiro
  unique (grupo, padrao)
);
alter table public.catalog_category_rules enable row level security;
revoke all on public.catalog_category_rules from anon, authenticated;
drop policy if exists catalog_category_rules_admin on public.catalog_category_rules;
create policy catalog_category_rules_admin on public.catalog_category_rules
  for all to authenticated using (public.has_min_role('admin')) with check (public.has_min_role('master_admin'));
grant select on public.catalog_category_rules to authenticated;

insert into public.catalog_category_rules (grupo, padrao, categoria, prioridade) values
 ('laticinios_frios','presunto|mortadela|salame|linguiç|linguic|salsicha|apresuntado|peito de peru|blanquet|copa\M|bacon','Frios e Embutidos',10),
 ('laticinios_frios','\movo','Ovos',20),
 ('laticinios_frios','leite|queijo|iogurte|manteiga|requeij|creme de leite|kefir|margarina|nata\M|coalhada|ricota|cream cheese','Laticínios',30),
 ('mercearia','cereal matinal|granola|sucrilhos|aveia|flocos de milho|müsli|musli','Cereais Matinais',10),
 ('mercearia','biscoito|bolacha|wafer|cookie|cracker|rosquinha','Biscoitos e Bolachas',20),
 ('mercearia','macarr|espaguete|lasanha|massa para|talharim|penne|parafuso','Massas',30),
 ('mercearia','\marroz|feij[aã]o|lentilha|grão.de.bico|grao.de.bico|ervilha seca|\mmilho (de )?pipoca|canjica','Grãos e Cereais',40),
 ('mercearia','\mcaf[eé]\M|\mch[aá]\M|capuccino|cappuccino|cacau em pó|achocolatado','Café e Chá',50),
 ('mercearia','a[çc][úu]car|ado[çc]ante|stevia|sucralose','Açúcar e Adoçantes',60),
 ('mercearia','[óo]leo|azeite|gordura vegetal|banha','Óleos e Gorduras',70),
 ('mercearia','farinha|fub[áa]|amido|polvilho|farofa|mistura para bolo','Farinhas',80),
 ('mercearia','atum|sardinha|milho verde|palmito|extrato de tomate|conserva|azeitona|\mpepino|molho de tomate|enlatad','Conservas e Enlatados',90),
 ('mercearia','molho|tempero|caldo|ketchup|catchup|maionese|mostarda|vinagre|\msal\M|pimenta|orégano|oregano','Molhos e Temperos',100),
 ('mercearia','p[ãa]o|torrada|bisnaguinha|bolo','Pães e Panificação',110),
 ('limpeza','sabonete|shampoo|xampu|condicionador|creme dental|pasta de dente|escova de dente|desodorante|absorvente|papel higi[êe]nico|fio dental|enxaguante|fralda|cotonete|sabonete','Higiene Pessoal',10)
on conflict (grupo, padrao) do nothing;

-- 3. Categoria de um item: 1ª regra que casa (por prioridade); senão o nome legível do grupo.
create or replace function public.catalog_item_category(p_name text, p_grupo text)
returns text language plpgsql stable security definer set search_path = public as $$
declare r record; v text;
begin
  for r in select padrao, categoria from catalog_category_rules
            where grupo = p_grupo order by prioridade, id loop
    begin
      if p_name ~* r.padrao then return r.categoria; end if;
    exception when others then continue;   -- regex inválida numa regra não derruba a ponte
    end;
  end loop;
  v := case p_grupo when 'mercearia' then 'Mercearia' when 'laticinios_frios' then 'Laticínios e Frios'
                    when 'bebidas' then 'Bebidas' when 'limpeza' then 'Limpeza' end;
  return coalesce(v, 'Outros');
end $$;
revoke all on function public.catalog_item_category(text,text) from public, anon;
grant execute on function public.catalog_item_category(text,text) to authenticated;
