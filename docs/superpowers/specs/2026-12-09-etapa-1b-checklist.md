# Etapa 1b (telas da casa) — checklist antes de liberar

Origem: revisão final da Etapa 1 (Segmentos de mercado + Farmácia), 2026-12-09. Nada disto bloqueia a Etapa 1 (sem telas
da casa, ninguém cria domicílio nem atribui nota a outra pessoa), mas tudo precisa estar decidido/corrigido antes da 1b.
Farmácia é dado de saúde (LGPD art. 11): na dúvida, a opção mais restritiva.

## Decidir

1. **Quem importou x dono da compra.** Hoje quem importou controla a nota mesmo quando ela pertence a outra pessoa
   (person_id). Regra proposta: só o dono da compra, se tiver conta, pode baixar a sensibilidade (mudar o segmento de
   farmácia para outro) ou reatribuir person_id. Quem importou para alguém sem conta mantém o controle.
2. **Semântica do escopo 'eu'.** Hoje 'eu' inclui notas que o usuário importou para outras pessoas. Proposta:
   dono = coalesce(dono da pessoa, quem importou) = eu.
3. **Notas anteriores à entrada do membro.** Notas de antes de a pessoa entrar na casa contam na soma da nova casa?
   (questão em aberto; decidir antes de exibir a soma da casa).
4. **Histórico de consentimento x LGPD.** O CASCADE apaga o histórico de consentimentos junto com a pessoa/domicílio;
   decidir se é preciso manter trilha de auditoria (prova do consentimento) e por quanto tempo.
5. **Sair da casa trava a pessoa fora das próprias compras.** Ao sair (status 'saiu'), a pessoa perde acesso às notas
   atribuídas a ela. Definir como ela recupera (ou leva) as próprias compras.

## Corrigir

6. **Mostrar a pessoa atribuída** no cartão de importação e no histórico (hoje não aparece a quem a nota pertence).
7. **Guarda de pessoa aceita alvo 'convidado'.** nfe_imports_person_guard_fn aceita atribuir nota a pessoa ainda
   'convidado' (que não aceitou); exigir 'ativo' ou tratar explicitamente.

## Itens da spec que saíram do plano da Etapa 1

8. Atalho "Farmácia" no menu quando o usuário tem notas de farmácia.
9. Lista das notas em 'outros' para o usuário classificar.
