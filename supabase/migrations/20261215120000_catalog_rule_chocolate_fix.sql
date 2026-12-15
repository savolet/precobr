-- T2c: "chocolate" só como palavra iniciada (Achocolatado é bebida em pó → Café e Chá).
update public.catalog_category_rules
   set padrao = replace(padrao, 'chocolate|bombom', '\mchocolate|bombom')
 where grupo='mercearia' and categoria='Doces e Chocolates' and padrao like 'chocolate|bombom%';
