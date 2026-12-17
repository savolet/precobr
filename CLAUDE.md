# PreçoBR — regras do projeto (sem exceções)

Regras do dono do produto. Valem para toda tarefa, sem exceção.

1. **Nunca adivinhar.** Toda afirmação (estado do banco, comportamento de tela, causa de bug, resultado de comando) vem de verificação ou teste feito na hora. Saída cortada ou ambígua: refazer a consulta. O que não deu para verificar (ex.: telas que exigem login) é dito como "não verifiquei".
2. **Sempre verificar e testar.** Migração: testar em `BEGIN; … ROLLBACK;` antes de aplicar e conferir depois. Código: `tsc`, `next lint`, `prettier --check`, `python scripts/run_guardrails.py` e CI verde. Tela: abrir em produção quando for pública.
3. **Corrigir todo erro encontrado.** Não pode haver método nem cálculo errado: ao achar um, corrigir e verificar a correção; não deixar para depois nem só relatar.
4. **Dado real e coerente.** Nunca fabricar dado; semente/fictício não é exibido como real. Sem dados suficientes, a tela mostra isso ("dados insuficientes", "—"), nunca um número inventado.
5. **Método de inflação:** mesmo item (EAN) na mesma rede em dois momentos; nunca média de preços de cestas diferentes; cobertura (pares/itens) sempre visível.
6. **LGPD:** nenhum dado pessoal em git ou serviço externo.
7. **Manuais sempre em dia:** toda mudança de tela, método ou dado atualiza os manuais (`/manual-operacional`, `/manual-tecnico`, `/metodologia`, curso quando citar). Tela sem texto no manual ganha uma explicação do propósito dela e de cada menu/página.
8. **Ajuda em cada tela (a implementar ao fim da rodada de auditoria):** um campo/ícone em cada página que, ao passar o cursor, abre uma caixa dizendo o que é aquela página (propósito, de onde vêm os dados, como ler). Texto deve bater com o manual.

