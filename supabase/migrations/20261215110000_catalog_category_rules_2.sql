-- T2b: regras adicionais de categoria (itens que sobraram no grupo genérico). Idempotente.
-- Rollback: delete from catalog_category_rules where id > 15;  (ou pelos padrões abaixo)
insert into public.catalog_category_rules (grupo, padrao, categoria, prioridade) values
 ('laticinios_frios','capeletti|ravioli|massa leve|massa para pastel|nhoque|tortei|massa fresca','Massas',5),
 ('laticinios_frios','embutido|\mmort\M|salamito|peito de frango defumado|hamb[úu]rguer|empanado','Frios e Embutidos',10),
 ('laticinios_frios','bebida l[áa]ctea|sobremesa l[áa]ctea|chantilly|\miog\M|chambinho|petit suisse|quark|skyr|toddynho|frappuccino|chococino|creme de leite|leite condensado','Laticínios',30),
 ('mercearia','chocolate|bombom|\mbala\M|confeito|marshmallow|nutella|pirulito|goma\M|pudim|brigadeiro|bomboniere|doce de leite|gelatina|paçoca|pacoca','Doces e Chocolates',45),
 ('mercearia','salgadinho|\mbatata (pringles|chips|palha)|pringles|amendoim|\mpipoca|snack|\mchips\M|castanha|amêndoa|amendoa','Snacks e Salgadinhos',46),
 ('mercearia','fermento','Farinhas',85)
on conflict (grupo, padrao) do nothing;
