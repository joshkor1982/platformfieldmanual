## Buscar

| Tecla | Ação |
| --- | --- |
| `s` | Pesquisar em todos os comandos e páginas |
| `/` | Filtrar a lista ou buscar palavras no manual aberto |
| `:` | Ir a um destino pelo nome. Use `tab` para completar |
| `1` `2` `3` | Abrir manuais, comandos ou temas |
| `4` | Ver os problemas de todos os manuais. Pressione `/` e digite o erro |
| `5` | Ver ferramentas. Pressione `r` para conferir o comando de instalação para o seu sistema |
| `0` | Voltar à tela inicial |

Busque “disco cheio”, “reiniciar deployment” ou termos em inglês. Os melhores resultados aparecem primeiro. Pressione `enter` para concluir a busca e `enter` de novo para abrir o resultado. Durante a edição, `esc` restaura a busca anterior. Nas listas de comandos e problemas, o filtro mostra resultados próximos quando não há correspondências exatas.

## Navegar

| Tecla | Ação |
| --- | --- |
| `↑` `↓` ou `k` `j` | Subir ou descer uma linha |
| `ctrl+b` `ctrl+f` ou `pgup` `pgdn` | Voltar ou avançar uma página |
| `g` `G` | Ir ao início ou ao fim |
| `enter` | Abrir o item selecionado |
| `esc` | Limpar o filtro e depois voltar |
| `q` | Voltar ou sair na tela inicial |

## Usar um comando

| Tecla | Ação |
| --- | --- |
| `c` | Copiar o comando selecionado |
| `r` | Preencher os campos, conferir o comando e executá-lo |
| `a` | Alternar entre os comandos mais usados e todos os comandos |
| `x` | Listar os comandos do manual selecionado |

O símbolo `!` indica um aviso. Leia o texto abaixo da lista. Substitua cada campo como `<namespace>` por um único valor. Para usar espaços ou sintaxe do shell, edite a linha completa na etapa de revisão.

Confira o comando e o diretório de trabalho. Se houver um aviso ou uma alteração, digite `yes` à mão para confirmar. Pressione `esc` para cancelar.

Cada comando é executado em um shell separado. Copie `cd` e `export` para o seu próprio shell se quiser manter as alterações.

## Trabalhar enquanto lê

No macOS e no Linux, pressione `F2` ou `Ctrl+G` para abrir um terminal abaixo do manual. `enter` executa o comando imediatamente com as suas permissões. Use o mesmo atalho para continuar lendo durante a execução. O terminal mantém o diretório, as variáveis e a saída. `Ctrl+C` interrompe o comando e `exit` fecha o terminal.

Em qualquer sistema, pressione `R` ou digite `:run echo hello` para executar um comando avulso. Confira o comando e o diretório, pressione `enter` e confirme com `yes` e `enter`. Para cancelar, pressione `esc`. Quando terminar, pressione `enter` para voltar.

## Ler um manual

| Tecla | Ação |
| --- | --- |
| `tab` `shift+tab` | Selecionar o próximo comando ou o anterior. Depois, use `c` para copiar ou `r` para executar |
| `]` `[` | Ir à próxima seção ou à anterior |
| `i` | Abrir o índice |
| `l` | Ver links para outros manuais |
| `n` `N` | Ir ao próximo resultado ou ao anterior após uma busca com `/` |

## Atalhos e preferências

| Digite | Resultado |
| --- | --- |
| `:kubernetes` | Manual do Kubernetes. `:k8s` também funciona |
| `:kubernetes logs` | Comandos do Kubernetes que mencionam logs |
| `:commands rollout` | Comandos frequentes sobre rollout |
| `:all rollout` | Todos os comandos sobre rollout |
| `:problems pending` | Problemas que mencionam pending |
| `:tools yaml` | Ferramentas relacionadas a YAML |
| `:theme light` | Tema claro. Use `dark` para o escuro ou `auto` para seguir o terminal |
| `:lang pt` | Salvar português como idioma. Use `:lang en` para inglês |
| `:quit` | Sair |

Use `t` para trocar o tema. Para escolher o idioma, pressione `L`, use `↑` ou `↓` e confirme com `enter`. As duas preferências ficam salvas. Para mudar o idioma só desta vez, use `pfm --lang pt`. Os manuais incluídos e os comandos permanecem em inglês.

## No shell

```text
pfm kubernetes             Abrir um manual
pfm search rotate secrets  Exibir resultados
pfm commands helm upgrade  Listar comandos
pfm problems x509          Consultar soluções para o erro
pfm tools yaml             Ver ferramentas e formas de instalação
pfm show helm | less       Ler o manual por página
```
