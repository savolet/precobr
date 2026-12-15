-- T6: coleta antiga (daily/weekly-price-scan) passa a varrer SÓ os produtos da cesta básica.
-- products.scan_legacy = true para produtos antigos (não cat-*, não ligados a item real) que casam as regras da cesta.
-- Os demais produtos recebem preço pela ponte (catálogo real). As edge functions filtram scan_legacy = true.
-- Rollback: alter table public.products drop column scan_legacy, e redeploy das functions anteriores)
alter table public.products add column if not exists scan_legacy boolean not null default false;
with rules(item,rx,excl,basis) as (values
('cb-arroz',    '^arroz (tipo 1|branco)|^arroz agulhinha', 'integral|parboiliz|arb[oó]reo|japon|cateto|negro|vermelho|sach|pronto|risoto|bolinho|biscoito|doce', 'kg'),

    ('cb-feijao',   '^feij[aã]o carioca', 'sach|pronto|tropeiro|feijoada|caldo|enlatado|lata', 'kg'),

    ('cb-farinha',  '^farinha de trigo', 'integral|especial para|pizza|sach|mistura|bolo|rosca', 'kg'),

    ('cb-acucar',   '^a[cç][uú]car (cristal|refinado)', 'mascavo|demerara|confeit|impalp|light|ado[cç]ante|org[aâ]nico|baun|cubo|sach', 'kg'),

    ('cb-oleo',     '^[oó]leo de soja', 'girassol|milho|canola|composto|spray|azeite', 'ml900'),

    ('cb-manteiga', '^manteiga com sal', 'amendoim|cacau|margarina|garrafa|ghee|castanha|vegetal|sem sal', 'g200'),

    ('cb-leite',    '^leite (integral|uht integral|longa vida integral)', 'condensado|creme|p[oó]|desnat|semi|coco|aveia|soja|am[eê]ndoa|zero|lactose|fermentado|achocolat|f[oó]rmula', 'L'),

    ('cb-cafe',     '^caf[eé] (torrado|em p[oó]|mo[ií]do)', 'capsula|c[aá]psula|sol[uú]vel|descafe|espresso|cappuccino|pronto|bebida|gr[aã]o|instant', 'g500')
)
update public.products p set scan_legacy = true
 where p.id not like 'cat-%' and p.product_status <> 'archived'
   and not exists (select 1 from public.catalog_items ci where ci.legacy_product_id = p.id)
   and exists (select 1 from rules r where lower(p.name) ~ r.rx and not (lower(p.name) ~ r.excl));
