# Quickstart: Validar o refletor de aprendizado

## Pré-requisitos

- Node.js 22.13 ou mais recente.
- Dependências do projeto instaladas.
- Banco SQLite disponível; testes devem usar `:memory:` ou diretório temporário.
- Não usar mensagens com credenciais reais nos testes manuais.

## Validação automatizada

Execute os testes determinísticos e o typecheck:

```powershell
npm run test
npm run typecheck
```

Os testes devem cobrir:

- saída estruturada válida, sem aprendizado, inválida e com candidato vazio;
- preferência durável aprendida da mensagem atual, sem ler histórico ou resposta
  do assistente;
- pedidos pontuais e exemplos de credenciais que não chegam à persistência;
- resposta entregue sem aguardar extração/gravação, inclusive quando a operação
  em background falha;
- erro de aprendizado observável sem registrar texto de usuário ou fato;
- uma única submissão por resposta e respeito à deduplicação existente;
- `forget_preference` removendo um único resultado do usuário atual, sem efeito
  para nenhuma correspondência ou várias correspondências;
- isolamento entre usuários em ReAct, Plan-and-Execute e variantes refletidas.

Os testes usam modelos e stores falsos; não exigem chamada ao OpenRouter nem
baixam dependências de modelo.

## Verificação manual opcional

Em um ambiente de desenvolvimento com a configuração de modelo já fornecida
externamente ao processo:

1. Envie uma mensagem de chat válida, por exemplo, `Prefiro respostas concisas
   em português`.
2. Confirme que a resposta chega sem aguardar a extração e que, após o trabalho
   assíncrono terminar, a preferência pode ser recuperada pelo mesmo `userId`.
3. Envie `Esqueça minha preferência por respostas concisas`.
4. Confirme que a ferramenta remove somente a preferência correspondente e que
   uma consulta futura não a recupera.
5. Teste um pedido ambíguo e confirme que nenhuma memória é removida até que o
   usuário especifique o alvo.

Não inclua segredos em mensagens de teste. A ferramenta não recebe `userId` no
argumento: o escopo vem da identidade validada da requisição atual.

## Referências

- [Contrato de saída de aprendizado e ferramenta](./contracts/agent-learning.yaml)
- [Modelo de dados](./data-model.md)
- [Spec](./spec.md)
