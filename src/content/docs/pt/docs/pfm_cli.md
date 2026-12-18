---
title: "Manual da CLI do PFM"
description: "Instale o pfm, consulte os manuais offline, confira os comandos antes de executá-los e use a saída JSON em scripts."
sidebar:
  label: "PFM CLI"
  order: 138
---

O `pfm` leva a biblioteca do Platform Field Manual para o terminal. Os manuais, os comandos e a busca ficam em um único arquivo. Se um servidor ficar sem acesso à internet, por exemplo, você ainda pode consultar o que fazer quando o disco está cheio.

[Baixar a CLI](/pt/cli/) · [Edição completa](/pt/docs/complete/) · [PDF em inglês](/field-manuals/pfm_cli.pdf) · [EPUB em inglês](/field-manuals/epub/pfm_cli.epub)

## Instalação

Escolha o arquivo adequado para o sistema e o processador na [página de download](/pt/cli/#download). No Linux e no macOS, `uname -m` mostra a arquitetura do processador.

| Sistema | Arquivo |
| --- | --- |
| Mac com chip da Apple | `pfm-macos-arm64.tar.gz` |
| Mac com chip Intel | `pfm-macos-intel.tar.gz` |
| Linux x86-64 | `pfm-linux-amd64.tar.gz` |
| Linux ARM64 | `pfm-linux-arm64.tar.gz` |
| Windows x86-64 | `pfm-windows-amd64.zip` |

### Verifique o arquivo

Para instalar em um computador sem internet, use outro computador para baixar o arquivo e a lista `pfm-checksums.txt` na [página da versão mais recente](https://github.com/joshkor1982/platformfieldmanual/releases/latest). Transfira os dois juntos. Compare a soma SHA-256 do arquivo com o valor indicado para ele na lista. No Linux x86-64, use estes comandos na pasta de download.

```sh
sha256sum pfm-linux-amd64.tar.gz
grep 'pfm-linux-amd64.tar.gz' pfm-checksums.txt
```

A soma permite detectar alterações no arquivo. Para verificar também a origem, use a CLI do GitHub no computador com acesso à internet.

```sh
gh attestation verify pfm-linux-amd64.tar.gz --repo joshkor1982/platformfieldmanual
```

### Linux e macOS

No Mac, use `shasum -a 256` para calcular a soma. Ajuste o nome do arquivo conforme a tabela e descompacte-o. Você já pode abrir o programa nessa pasta.

```sh
tar -xzf pfm-linux-amd64.tar.gz
./pfm --version
./pfm --lang pt
```

Para executar `pfm` de qualquer diretório, mova o programa para uma pasta incluída no `PATH`.

### Windows

Confira a soma no PowerShell com `Get-FileHash .\pfm-windows-amd64.zip -Algorithm SHA256` e descompacte o ZIP. Abra a pasta no Terminal do Windows e execute `.\pfm.exe --lang pt`. Muitos exemplos dos manuais usam Bash.

## Idioma e cores

Pressione `L` maiúsculo, selecione o idioma com `↑` ou `↓` e confirme com `enter`. Para salvar o português diretamente, digite `:lang pt` e pressione `enter`. A opção `--lang` muda o idioma apenas para a sessão atual.

```sh
pfm --lang pt --help
pfm --lang en kubernetes
```

Sem uma escolha salva, o programa consulta `LC_ALL`, `LC_MESSAGES` e `LANG`, nessa ordem. A primeira variável com valor determina o idioma. Se o idioma não estiver disponível, o programa usa o inglês.

Este manual em português está disponível online. No terminal, `?` abre a ajuda em português. Os manuais incluídos no programa, a maioria dos resultados e os livros para download estão em inglês.

Pressione `t` para alternar entre os temas claro, escuro e automático. O modo automático segue o terminal. Use `pfm --theme dark` para mudar o tema só desta vez.

## Da busca ao comando

Inicie `pfm` em português, pressione `s` e digite `disco cheio`. Os resultados aparecem enquanto você digita. Pressione `enter` para concluir a busca, escolha um resultado com as setas e pressione `enter` novamente para abrir a seção correspondente do manual.

A busca reconhece algumas expressões em português, como `reiniciar deployment` e `desfazer último commit`. Para outros assuntos, procure em inglês, use o nome do programa ou copie parte da mensagem de erro. Para encontrar uma solução para um erro de certificado, por exemplo, pressione `4`, depois `/` e digite `x509`.

| Tecla | Ação |
| --- | --- |
| `0` | Voltar à tela inicial |
| `1` `2` `3` | Abrir manuais, comandos ou temas |
| `4` `5` | Ver problemas ou ferramentas |
| `:` | Digitar um destino, como `:k8s` ou `:tools yaml` |
| `/` | Filtrar uma lista ou buscar palavras na página |
| `n` `N` | Ir ao próximo resultado ou ao anterior |
| `i` `l` | Abrir o índice ou os links |
| `]` `[` | Ir à próxima seção ou à anterior |
| `a` | Alternar entre os comandos mais usados e todos os comandos |
| `tab` `shift+tab` | Selecionar o próximo comando ou o anterior no manual |
| `esc` | Cancelar a edição, limpar o filtro ou voltar |
| `q` | Voltar ou sair na tela inicial |

## Copiar e executar

Pressione `c` para copiar o comando selecionado. Com `r` você prepara a execução no computador em que o `pfm` está aberto. Em uma sessão SSH, esse é o computador remoto. O comando usa os programas, arquivos e permissões disponíveis ali.

1. Preencha cada campo, como `<namespace>`, com um único valor. Para usar espaços ou sintaxe do shell, edite a linha completa depois. Use as aspas adequadas ao seu shell.
2. Confira o comando inteiro e o diretório de trabalho. O símbolo `!` indica um aviso. Se não conseguir ler tudo, aumente a janela. Antes de uma operação no Kubernetes, confirme o cluster de destino com `kubectl config current-context`.
3. Pressione `enter` para executar. Se houver um aviso ou uma alteração na linha final, digite `yes` à mão e pressione `enter` de novo. Para cancelar antes da execução, pressione `esc`.

Cada comando abre um shell separado. Copie comandos como `cd` e `export` para o seu próprio shell se quiser manter as alterações.

Pressione `5` para consultar as [ferramentas](/pt/resources/). A tecla `r` mostra o comando de instalação para o seu sistema. A lista funciona offline, mas a instalação pode precisar de conexão.

## Trabalhar enquanto lê

No macOS e no Linux, pressione `F2` ou `Ctrl+G` para abrir um terminal abaixo do manual. `enter` executa o comando imediatamente com as suas permissões. Use o mesmo atalho para continuar lendo durante a execução. O terminal mantém o diretório, as variáveis e a saída. `Ctrl+C` interrompe o comando e `exit` fecha o terminal.

Em qualquer sistema, pressione `R` ou digite `:run echo hello` para executar um comando avulso. Confira o comando e o diretório, pressione `enter` e confirme com `yes` e `enter`. Para cancelar, pressione `esc`. Quando terminar, pressione `enter` para voltar.

## Scripts e agentes de programação

Os exemplos abaixo imprimem resultados e encerram o programa. Nenhum deles executa os comandos encontrados nos manuais.

```sh
pfm --lang pt search disco cheio
pfm commands rollout restart
pfm problems image will not pull
pfm tools yaml
pfm list
pfm contents kubernetes
pfm show kubernetes --section "Pod Stuck Terminating"
```

Os subcomandos `search`, `commands` e `problems` exibem os primeiros 20 resultados. Acrescente `--all` para ver os demais. Todos os subcomandos acima aceitam `--json`. Os nomes dos campos e o texto dos comandos continuam iguais em qualquer idioma. Com [jq](/pt/docs/jq_yq/), você pode mostrar o primeiro comando junto com o aviso.

```sh
pfm commands rollout restart --json | jq '.[0] | {manual, command, caution}'
```

O código de saída `0` indica sucesso, `1` indica uma busca sem resultados e `2` indica um erro, como um manual desconhecido. Ao usar um agente de programação, peça que ele mostre o comando completo e o campo `caution` antes de executar qualquer operação.

## Solução de problemas

- **O shell não encontra o programa.** Execute `./pfm` na pasta onde descompactou o arquivo. Confira o `PATH`. Use `pfm --help` para saber se a versão instalada aceita `--lang`.
- **A janela é pequena.** A interface precisa de pelo menos 40 colunas e 11 linhas. Comandos longos podem exigir mais espaço na revisão.
- **A cópia não funciona.** No Linux, verifique se `wl-copy`, `xclip` ou `xsel` está instalado. Em uma sessão SSH, o terminal precisa permitir acesso à área de transferência.
- **Um comando falhou.** Leia a mensagem do programa executado. Confira se a ferramenta está instalada, se os valores foram substituídos e se o diretório está correto.

Para atualizar, baixe e verifique uma nova edição e substitua o arquivo anterior. O `pfm` não consulta a internet para procurar atualizações.
