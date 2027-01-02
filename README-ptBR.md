<!-- hero banner -->
<p align="center">
  <img src="assets/poster.png" alt="Zotero Agents" width="600" />
</p>

<p align="center">
  <img src="addon/content/icons/icon_full.png" alt="Zotero Agents" width="96" />
</p>

<h1 align="center">Zotero Agents</h1>

<p align="center">
  <a href="https://github.com/leike0813/zotero-agents/releases"><img src="https://img.shields.io/github/v/release/leike0813/zotero-agents?style=flat-square" alt="Versão do GitHub" /></a>
  <img src="https://img.shields.io/badge/Zotero-7|9|10-CC2936?style=flat-square&logo=zotero&logoColor=white" alt="Zotero 7/9/10" />
  <a href="https://github.com/leike0813/zotero-agents/blob/main/LICENSE"><img src="https://img.shields.io/github/license/leike0813/zotero-agents?style=flat-square" alt="AGPL-3.0" /></a>
  <img src="https://img.shields.io/badge/TypeScript-5.x-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Rust-Native_Sidecar_%26_CLI-DEA584?style=flat-square&logo=rust&logoColor=black" alt="Rust" />
</p>

<p align="center">
  <a href="README.md">English</a> ·
  <a href="README-zhCN.md">简体中文</a> ·
  <a href="README-zhTW.md">繁體中文</a> ·
  <a href="README-jaJP.md">日本語</a> ·
  <a href="README-frFR.md">Français</a> ·
  <a href="README-de.md">Deutsch</a> ·
  <a href="README-esES.md">Español</a> ·
  <strong>Português</strong> ·
  <a href="README-koKR.md">한국어</a> ·
  <a href="README-itIT.md">Italiano</a> ·
  <a href="README-ruRU.md">Русский</a> ·
  <a href="https://leike0813.github.io/zotero-agents/">Documentação</a> ·
  <a href="https://github.com/leike0813/zotero-agents">GitHub</a> ·
  <a href="https://gitee.com/leike0813/zotero-agents">Gitee</a>
</p>

> **Histórico do repositório:** o Zotero Agents chamava-se antes **Zotero Skills**. O repositório antigo permanece em https://github.com/leike0813/Zotero-Skills para versões históricas e registros de migração.

---

<p align="center">
  <strong>Sua biblioteca Zotero, impulsionada por agentes de IA.</strong><br/>
  <sub>Transforme busca, leitura, curadoria, síntese e preparação de textos em conhecimento de pesquisa auditável e reutilizável.</sub>
</p>

<p align="center">
  <a href="https://leike0813.github.io/zotero-agents/getting-started">
    <img src="https://img.shields.io/badge/Início_rápido-4_passos-2ea44f?style=for-the-badge" alt="Início rápido" />
  </a>
  &nbsp;
  <a href="https://github.com/leike0813/zotero-agents/releases">
    <img src="https://img.shields.io/badge/Baixar-Versão_mais_recente-0366d6?style=for-the-badge" alt="Baixar" />
  </a>
</p>

---

O Zotero Agents leva agentes de IA diretamente para dentro do Zotero na forma de um ambiente de pesquisa de ponta a ponta. Os artigos deixam de ser PDFs desconectados: cada passagem de leitura, correspondência de citação, decisão de etiqueta e revisão de tópico se acumula na sua biblioteca como evidência estruturada e inspecionável.

Você continua no comando do julgamento de pesquisa enquanto os agentes cuidam do trabalho pesado. Execute **Análise de literatura** para gerar, em uma única passagem, um resumo estruturado, uma tabela de referências, uma análise de citações e uma pontuação do artigo; use **Pesquisa e importação de literatura** para descobrir, filtrar e adicionar artigos candidatos após sua aprovação; normalize etiquetas e repare metadados bibliográficos conforme as regras da biblioteca; abra a **Leitura aprofundada** para vistas interativas de leitura detalhada em HTML; e execute o **Planejador de tópicos** e a **síntese de tópicos** para mapear trabalhos fundamentais, métodos concorrentes e lacunas abertas em relatórios estruturados e slides de apresentação.

Quatro subsistemas movem o plugin:

| 🔧 | 💬 | 🔬 | 🔌 |
|:--:|:--:|:--:|:--:|
| **Fluxos de trabalho conectáveis** | **Workspace e barra lateral do assistente** | **Synthesis Workbench** | **Ecossistema Host Bridge** |
| Pacotes de fluxos de trabalho desacoplados, instalados independentemente do shell do plugin, com suporte a agente integrado, ACP, Skill-Runner, HTTP e etapas locais | Converse com agentes via agente integrado ou ACP sobre o contexto vivo da biblioteca, acompanhe execuções de skills, alterne entre modelos agrupados e aprove ações de escrita | Sidecar nativo em Rust para grafos de citações, referências canônicas, conceitos, etiquetas, relatórios/slides de tópicos e pesquisa vetorial opcional | CLI `zotero-bridge`, servidor MCP, skills do Library Agent incluídas e perfil Hermes Librarian para automação externa |

---

## Navegação rápida

| Quero... | Comece aqui |
| --- | --- |
| Instalar e executar meu primeiro fluxo de trabalho | → [Início rápido em 4 passos](#início-rápido-em-4-passos) |
| Processar artigos (resumos, pontuações, tradução, leitura aprofundada) | → [Fluxos de trabalho principais](#fluxos-de-trabalho-principais) · [Catálogo completo de fluxos de trabalho oficiais](#catálogo-completo-de-fluxos-de-trabalho-oficiais) |
| Construir grafos de citações, conceitos, pesquisa vetorial e revisões de tópicos | → [Synthesis Workbench](#synthesis-workbench) |
| Conversar com agentes sobre minha biblioteca dentro do Zotero | → [Workspace e barra lateral do assistente](#workspace-e-barra-lateral-do-assistente) |
| Conectar agentes externos (CLI, MCP, Library Agent, Hermes) | → [Host Bridge, MCP e agentes externos](#host-bridge-mcp-e-agentes-externos) |
| Comparar motores de agentes e custos de tokens | → [Motores de IA e custos](#motores-de-ia-e-custos) |
| Entender a arquitetura ou contribuir | → [Visão geral da arquitetura](#visão-geral-da-arquitetura) · [Documentação para desenvolvedores](#documentação-para-desenvolvedores) |
| Ler o manual completo do usuário (9 idiomas) | → [Site de documentação](https://leike0813.github.io/zotero-agents/) |

---

## Instalação e requisitos do sistema

### Requisitos do sistema

- [Zotero 7, 9 ou 10](https://www.zotero.org/download/) (`≥ 7.0`)
- **Agente integrado (recomendado)**: use um plano do ChatGPT ou uma chave de API de serviço de modelos diretamente no Zotero; não é necessário instalar um CLI de agente local nem um serviço de backend separado
- **Backend ACP (opcional)**: qualquer CLI de agente compatível com ACP instalada localmente, ou Node.js/npm para predefinições iniciadas via `npx`
- **Backend Skill-Runner (opcional)**: uma instância do [Skill-Runner](https://github.com/leike0813/Skill-Runner) em execução (Docker recomendado)
- **Análise de PDF com MinerU (opcional)**: um token de API do [MinerU](https://mineru.net) (ou endpoint HTTP compatível auto-hospedado)

> **Suporte a versões do Zotero:** o manifesto de produção cobre do Zotero 7 ao 10. Gates automatizados em hosts reais verificam versões representativas fixadas — **7.0.32**, **9.0.6** e **10.0.1** — em Windows x64 e Linux x64. macOS Intel e Apple Silicon executam smoke checks do XPI formal do Zotero 10 como evidência não bloqueante. Os gates de versões representativas verificam exatamente essas builds, e não todas as versões de correção históricas.
>
> O manifesto de desenvolvimento aceita o Zotero 11. A validação na versão 11.0.1 está pendente. O plugin publicado e os fluxos oficiais ainda exigem Zotero 10 ou anterior.

### Tipos de backend

| Tipo de backend | Recomendação | Caso de uso | Configuração |
| --- | --- | --- | --- |
| **Agente integrado** | 🥇 Primeira escolha | Conecte um plano do ChatGPT ou uma chave de API no Zotero e use-o para conversas e fluxos compatíveis sem instalar um CLI local | Configurações → Zotero Agents → **Abrir configurações do agente integrado** (ou Gerenciador de Backend → Built-in Agent) |
| **ACP** | Opção externa | Conexão direta com CLIs de agentes locais via **38 predefinições integradas** (OpenCode, Codex, Claude Code, Gemini CLI, Hermes, Qwen Code, Copilot, Kilo, Cursor etc.), com cache gerenciado opcional via `npx` e ambientes isolados | Gerenciador de Backend → ACP → **Adicionar a partir de predefinição** |
| **Skill-Runner (Docker)** | Opção externa persistente | Serviço persistente em segundo plano, desacoplado do ciclo de vida do Zotero; suporta compartilhamento em LAN | Implante via Docker Compose e adicione a URL base no Gerenciador de Backend |
| **Skill-Runner (local com um clique)** | Alternativa local | Inicia e para junto com o Zotero; fechar o Zotero encerra os jobs em execução | Implantação com um clique nas Preferências |

> O agente integrado usa seu plano do ChatGPT ou chave de API, portanto aplicam-se as regras de uso do provedor. Dois tipos adicionais de backend exigem configuração mínima ou nenhuma: **HTTP Genérico** (usado por fluxos de trabalho de API HTTP como o **MinerU**, com a predefinição integrada `MinerU Official`) e **Pass-Through** (operações puramente locais, como exportação/importação de notas, transferência de pacotes e auditoria de etiquetas).

---

## Início rápido em 4 passos

### 1️⃣ Instalar o plugin

Baixe o arquivo `.xpi` em [Releases](https://github.com/leike0813/zotero-agents/releases) → Zotero `Ferramentas` → `Complementos` → ⚙️ → `Instalar complemento a partir de arquivo…` → reinicie o Zotero.

### 2️⃣ Instalar os pacotes oficiais de fluxos de trabalho

O plugin é distribuído como um shell de execução sem lógica de negócio embutida. Instale o pacote oficial de conteúdo logo após a configuração:

- Clique com o botão direito em qualquer item do Zotero → `Zotero Agents` → **Instalar pacote oficial de fluxos de trabalho**
- Ou instale/atualize quando quiser em `Zotero → Configurações → Zotero Agents`

Os pacotes oficiais são distribuídos de forma independente em três canais de lançamento (`stable` / `beta` / `dev`), e o plugin verifica atualizações de pacotes automaticamente na inicialização.

### 3️⃣ Configurar um backend

**Opção A — Agente integrado (recomendado)**

Abra `Zotero → Configurações → Zotero Agents` → **Abrir configurações do agente integrado** (ou `Ferramentas → Gerenciador de Backend → Built-in Agent`). Escolha **Usar um plano do ChatGPT** e conclua o login no navegador e a confirmação do plano, ou escolha **Usar uma chave de API de serviço de modelos**, selecione o serviço e salve a chave de API. Adicione um modelo se necessário, escolha o modelo padrão para conversas e Skill Runs e feche as configurações. Não é necessário instalar um CLI local de agente.

**Opção B — Conectar um agente ACP externo**

Abra `Ferramentas` → `Gerenciador de Backend` → aba **ACP** → **Adicionar a partir de predefinição** → escolha seu agente (por exemplo, OpenCode, Codex, Claude Code, Gemini CLI ou Kilo Code) → ative `Use npx` ou `Isolated environment` se desejar → **Salvar**.

**Opção C — Configurar o MinerU para PDF → Markdown (opcional, recomendado)**

Cadastre-se em [mineru.net](https://mineru.net) para obter um token de API → `Ferramentas` → `Gerenciador de Backend` → aba **HTTP Genérico** → **Adicionar perfil Generic HTTP a partir de predefinição** → selecione `MinerU Official` → cole seu token → **Salvar**.

**Opção D — Skill-Runner em Docker (para execução persistente em segundo plano)**

Siga o [guia de implantação persistente com Docker](https://leike0813.github.io/zotero-agents/backends/skill-runner#recommended-docker-persistent-deployment) e adicione a URL base da instância na aba **SkillRunner** do Gerenciador de Backend.

### 4️⃣ Inicie sua primeira conversa e fluxo de trabalho

Abra a barra lateral pela barra de ferramentas ou `Ferramentas → Abrir Barra Lateral`, mantenha **Conversas** selecionado e pergunte ao **Zotero Agent** sobre o item atual ou a biblioteca. Se não houver um modelo utilizável configurado, clique em **Configurar** para abrir as configurações do agente integrado.

Em seguida, clique com o botão direito em um artigo (ou no anexo Markdown dele) → `Zotero Agents` → **Análise de literatura**. Antes de enviar, confira o backend e o modelo nas configurações de execução. Se nenhum backend foi escolhido explicitamente, fluxos que oferecem suporte ao agente integrado o preferem quando há um modelo utilizável; backends externos salvos ou escolhidos explicitamente continuam disponíveis. Sem modelo utilizável, abra as configurações pelo fluxo de trabalho e retorne sem perder o rascunho. Ao final, quatro notas estruturadas aparecem sob o item: **Resumo**, **Referências**, **Análise de citações** e **Pontuação da literatura**.

> Passo a passo completo de introdução: [Guia de primeiros passos](https://leike0813.github.io/zotero-agents/getting-started).

---

## Fluxos de trabalho principais

Fluxos de trabalho do dia a dia, acionados pelo menu de contexto do Zotero ou pelo Dashboard:

| Fluxo de trabalho | O que ele faz | Gatilho |
| --- | --- | --- |
| **Análise de literatura** ⭐ | Gera notas de **Resumo**, **Referências**, **Análise de citações** e **Pontuação da literatura**; pode encadear o Regulador de etiquetas | Clique com o botão direito no artigo / `.md` → `Análise de literatura` |
| **Explicador de literatura** | Perguntas e respostas em várias rodadas sobre o artigo, apoiadas em evidência das fontes, citações no texto e sinalizações explícitas de incerteza; salva notas de estudo sob demanda | Clique com o botão direito no artigo → `Explicador de literatura` |
| **Leitura aprofundada de literatura** | Produz um documento HTML interativo e autônomo de leitura detalhada, com análise por seção, conceitos, citações e enriquecimento opcional com a biblioteca | Clique com o botão direito no artigo → `Leitura aprofundada de literatura` |
| **Tradução de literatura** | Traduz artigos acadêmicos com controle de glossário e gates de qualidade, preservando a estrutura | Clique com o botão direito no artigo → `Tradução de literatura` |
| **Curadoria de metadados de literatura** | Audita e repara metadados bibliográficos usando identificadores e evidências de busca acadêmica | Clique com o botão direito no item → `Curadoria de metadados de literatura` |
| **Pesquisa e importação de literatura** | Pesquisa fontes acadêmicas, filtra candidatos com sua revisão e importa os artigos aprovados para o Zotero | Dashboard → `Pesquisa e importação de literatura` |
| **Inicializador de etiquetas / Regulador de etiquetas / Auditor de tags** | Constrói um vocabulário controlado de etiquetas, infere/normaliza etiquetas por item e audita a conformidade de etiquetas em toda a biblioteca | Dashboard / Clique com o botão direito no item |
| **Planejador de tópicos e síntese de tópicos** | Planeja tópicos da biblioteca de forma incremental, executa o pipeline de síntese em 3 etapas (Preparar → Análise central → Finalizar) e atualiza tópicos conforme os artigos mudam | Dashboard → `Planejador de tópicos` / `Criar` ou `Atualizar síntese de tópico` |
| **Enquadramento de literatura do manuscrito e pacote de pesquisa** | Gera rascunhos LaTeX de Introdução / Trabalhos relacionados ou exporta um pacote de pesquisa portátil com relatórios, fontes e evidências | Dashboard → `Enquadramento de literatura do manuscrito` / `Exportar pacote de pesquisa` |
| **Análise de PDF com MinerU** | Converte anexos PDF em Markdown estruturado + imagens extraídas | Clique com o botão direito no PDF → `MinerU` |
| **Transferência de notas e pacotes bibliográficos** | Exporta/importa notas Markdown editáveis ou move itens pai completos, anexos, notas e payloads entre instâncias do Zotero via ZIP | Clique com o botão direito nos itens / menu Fluxos de trabalho |

> **Sobre as notas geradas:** as notas da Análise de literatura são renderizadas a partir de payloads estruturados armazenados junto ao item. Editar o HTML da nota diretamente não atualiza o payload subjacente — use **Exportar notas** → editar o Markdown → **Importar notas** para manter ambos em sincronia.

<p align="center">
<table>
<tr>
<td width="33%" align="center"><img src="assets/literature-analysis_digest.png" alt="Nota de resumo" width="100%" /><br/><sub>Resumo — Síntese do artigo</sub></td>
<td width="33%" align="center"><img src="assets/literature-analysis_references.png" alt="Nota de referências" width="100%" /><br/><sub>Referências — Bibliografia</sub></td>
<td width="33%" align="center"><img src="assets/literature-analysis_citation-analysis.png" alt="Nota de análise de citações" width="100%" /><br/><sub>Análise de citações — Insights de citação</sub></td>
</tr>
</table>
</p>

---

## Fluxo de pesquisa recomendado

Para ir de PDFs brutos a uma revisão estruturada, execute os passos na ordem:

### 1. Definir seu vocabulário controlado

Comece pelo **Inicializador de etiquetas** para que as análises seguintes mapeiem os artigos em uma taxonomia consistente:

```text
Dashboard → Inicializador de etiquetas → Defina interativamente com o agente o vocabulário de etiquetas do seu domínio
```

### 2. Importar, limpar e analisar artigos

A **Análise de literatura** constrói os artefatos estruturados que alimentam todos os recursos de síntese a jusante:

```text
Adicione PDFs (ou descubra em lote via Pesquisa e importação de literatura)
  → Clique com o botão direito nos itens → Curadoria de metadados de literatura (limpeza opcional de metadados)
  → Clique com o botão direito no PDF → MinerU (PDF → Markdown para melhor qualidade de extração)
  → Clique com o botão direito no artigo → Análise de literatura
     ├── Resumo + Referências + Análise de citações + Pontuação da literatura
     └── Regulador de etiquetas roda automaticamente quando ativado
```

### 3. Resolver citações e construir o grafo de citações

Depois que um lote de artigos é analisado:

```text
Synthesis Workbench → Índice
  → Atualize o sidecar de referências e execute a Correspondência avançada (deduplicação de citações)
  → Abra Revisão para aprovar ou rejeitar correspondências incertas e aplique as decisões
  → Abra Grafo para inspecionar a rede de citações, o PageRank e as pontuações de frontier
```

### 4. Planejar e sintetizar tópicos

Organize seu corpus analisado em tópicos e gere relatórios profundos de síntese:

```text
Dashboard → Planejador de tópicos (opcional: agrupe a biblioteca em Tópicos planejados e relações do grafo de tópicos)
  → Dashboard → Criar síntese de tópico (ou Atualizar síntese de tópico quando chegarem novos artigos)
  → O agente executa Preparar → Análise central → Finalizar
  → Abra Synthesis Workbench → Tópicos → Leitor / Topic Slides
```

<p align="center">
  <img src="assets/topic-synthesis_overview.png" alt="Síntese de tópico — Página de visão geral" width="640" />
</p>

### 5. Redigir ou empacotar resultados de pesquisa

```text
Selecione artigos analisados e tópicos
  → Dashboard → Enquadramento de literatura do manuscrito → Gerar rascunhos LaTeX de Introdução e Trabalhos relacionados
  → Ou execute Exportar pacote de pesquisa → Exporte um pacote autocontido com relatórios, metadados e evidências das fontes
```

### Mais cenários

<details>
<summary><b>Faça perguntas profundas sobre um artigo — Explicador de literatura</b></summary>

Clique com o botão direito em um artigo → `Explicador de literatura`. A barra lateral abre uma sessão interativa cujas respostas são fundamentadas em evidências das fontes, com sinalizações explícitas de incerteza. Ao terminar, peça ao agente para salvar a sessão como nota de estudo.

</details>

<details>
<summary><b>Chat livre com contexto vivo da biblioteca — ACP Chat</b></summary>

Selecione um ou mais itens → abra a aba **ACP Chat** na barra lateral → escolha qualquer backend ACP e modelo configurados → faça perguntas sobre os itens selecionados ou sobre toda a biblioteca. O Host Bridge fornece o contexto estruturado automaticamente.

</details>

<details>
<summary><b>Pesquisa semântica e híbrida em artigos e tópicos — Pesquisa vetorial</b></summary>

Configure um provedor de embedding em `Configurações → Zotero Agents` (6 protocolos, 13 predefinições, incluindo serviços compatíveis com OpenAI e modelos Qwen3 locais) → abra `Synthesis Workbench → Pesquisa vetorial` → construa o índice vetorial e pesquise artigos ou seções de tópicos semanticamente.

</details>

<details>
<summary><b>Curadoria de coleções e auditoria de conformidade de etiquetas</b></summary>

Use o **Coletor de coleção** para associar artigos da biblioteca ao escopo semântico de uma coleção com revisão humana, e execute o **Auditor de tags** a qualquer momento para inspecionar a conformidade do vocabulário em toda a biblioteca sem modificar metadados.

</details>

---

## Catálogo completo de fluxos de trabalho oficiais

<details>
<summary>Expandir todos os 21 fluxos de trabalho oficiais + Debug Probe</summary>

Fluxos de trabalho que usam o contrato do Skill-Runner podem rodar nos **backends do agente integrado, ACP ou Skill-Runner** — escolha o backend, o modelo e o modo nas configurações de execução antes de enviar. A coluna Backend abaixo lista as opções externas de cada fluxo de trabalho.

### Processamento de literatura

| Fluxo de trabalho | Backend | Descrição |
| --- | --- | --- |
| **Análise de literatura** ⭐ | `ACP / Skill-Runner` | Gera notas de Resumo, Referências, Análise de citações e Pontuação da literatura; opcionalmente encadeia o Regulador de etiquetas |
| **Explicador de literatura** | `ACP / Skill-Runner` | Perguntas e respostas com estado em várias rodadas, com verificação de evidências e geração de notas de estudo |
| **Leitura aprofundada de literatura** | `ACP / Skill-Runner` | Produz um documento HTML interativo e autônomo de leitura detalhada, com conceitos, citações e enriquecimento opcional com a biblioteca |
| **Tradução de literatura** | `ACP / Skill-Runner` | Traduz literatura acadêmica com gerenciamento de glossário e preservação da estrutura |
| **Curadoria de metadados de literatura** | `ACP / Skill-Runner` | Audita e repara metadados bibliográficos usando identificadores e evidências de busca acadêmica |
| **Pesquisa e importação de literatura** | `ACP / Skill-Runner` | Pesquisa fontes acadêmicas, revisa candidatos, investiga os artigos aprovados e os importa para o Zotero |
| **MinerU** | `Generic HTTP` | Converte anexos PDF em Markdown estruturado e artefatos de imagem |

### Síntese e redação

| Fluxo de trabalho | Backend | Descrição |
| --- | --- | --- |
| **Planejador de tópicos** | `ACP / Skill-Runner` | Organiza incrementalmente a literatura da biblioteca em Tópicos planejados e relações do grafo de tópicos |
| **Criar síntese de tópico** | `ACP / Skill-Runner` | Sequência de 3 etapas (Preparar → Análise central → Finalizar) que cria uma síntese de tópico estruturada |
| **Atualizar síntese de tópico** | `ACP / Skill-Runner` | Atualiza incrementalmente uma síntese de tópico existente a partir do escopo atual e das mudanças na biblioteca |
| **Enquadramento de literatura do manuscrito** | `ACP / Skill-Runner` | Gera interativamente rascunhos LaTeX de Introdução e Trabalhos relacionados a partir de tópicos e evidências selecionados |
| **Exportar pacote de pesquisa** | `ACP / Skill-Runner` | Monta um pacote de pesquisa portátil com relatórios de tópicos, metadados, fontes centrais e payloads de análise |

### Curadoria e utilitários

| Fluxo de trabalho | Backend | Descrição |
| --- | --- | --- |
| **Inicializador de etiquetas** | `ACP / Skill-Runner` | Cria interativamente um vocabulário controlado de etiquetas a partir de evidências da biblioteca |
| **Regulador de etiquetas** | `ACP / Skill-Runner` | Normaliza etiquetas existentes conforme o vocabulário controlado e propõe novas etiquetas para revisão |
| **Auditor de tags** | `Pass-Through` | Audita as etiquetas da biblioteca conforme o vocabulário controlado sem modificar metadados |
| **Coletor de coleção** | `ACP / Skill-Runner` | Encontra artigos da biblioteca que correspondem ao significado de uma coleção e adiciona as correspondências aprovadas a ela |
| **Adicionar imagem representativa do resumo** | `Pass-Through` | Escolhe uma imagem da literatura analisada e a anexa como figura representativa do resumo |
| **Exportar notas** | `Pass-Through` | Exporta notas de análise geradas no Zotero para arquivos Markdown externos editáveis |
| **Importar notas** | `Pass-Through` | Importa arquivos de análise externos editados e faz upsert das notas geradas no Zotero |
| **Exportar pacote bibliográfico** | `Pass-Through` | Exporta itens pai, coleções ou bibliotecas selecionados, com grafos filhos e payloads, em um único ZIP portátil |
| **Importar pacote bibliográfico** | `Pass-Through` | Valida um ZIP de pacote bibliográfico e reconcilia seus itens, anexos e notas na biblioteca de destino |

### Diagnóstico

| Fluxo de trabalho | Backend | Descrição |
| --- | --- | --- |
| **Debug Probe** | Múltiplos | Conjunto de sondas de diagnóstico que verifica handoffs de sequência, contratos de aplicação, escolhas interativas, Host Queue e conectividade do Host Bridge |

</details>

---

## Synthesis Workbench

Os fluxos de trabalho principais ajudam você a analisar artigos individuais; o **Synthesis Workbench** organiza essas saídas em uma camada de conhecimento persistente e consultável.

Por baixo, a síntese roda em um **sidecar nativo em Rust** empacotado diretamente no XPI universal para sete plataformas. Operações pesadas — varreduras de referências, reconstruções de grafo, indexação vetorial e sincronização WebDAV — executam fora da thread de UI do Zotero como **Operações Públicas de Manutenção** duráveis, com controles explícitos de progresso, cancelamento, nova tentativa e recuperação. Após uma reinicialização, o trabalho pendente aguarda continuação explícita em vez de repetir cegamente efeitos colaterais externos.

O Workbench abre como uma aba de workspace completa com **8 superfícies de navegação** mais o **Topic Reader**:

| Superfície | Função |
| --- | --- |
| **Início** | Visão geral da biblioteca: cartões de insights, status de sincronização e manutenção, resumo de revisão e tópicos ativos |
| **Tópicos** | Gerenciamento de tópicos (criar / atualizar / navegar / pesquisar) nas visões de grafo, grade e lista |
| **Conceitos** | Base de conhecimento conceitual em quatro camadas (conceito / sentido / alias / relação), que pode ser sobreposta em grafos de tópicos e no leitor |
| **Grafo** | Visualização do grafo de citações (layouts force-directed / radial / componentes) com filtro por tópico, métricas de centralidade/frontier e exportação HTML autônoma |
| **Índice** | Índice de referências canônicas: registro de artigos, vínculos de citação, busca global, mesclar/deduplicar/redirecionar |
| **Pesquisa vetorial** | Recuperação semântica e híbrida opcional em artigos e seções de tópicos, apoiada por conexões de embedding configuráveis (6 protocolos, 13 predefinições, incluindo modelos Qwen3 locais) |
| **Tags** | Gerenciamento de vocabulário controlado de etiquetas e aprovação de propostas de etiquetas por IA (Promover / Descartar) |
| **Revisão** | Fila de revisão unificada para correspondências de citações, propostas de conceitos e relações do grafo de tópicos (aceitar / rejeitar / aplicar em lote) |

Abrir qualquer tópico leva ao **Topic Reader**, que oferece 8 seções estruturadas (*Visão geral*, *Taxonomia*, *Afirmações*, *Comparar*, *Direções futuras*, *Cobertura*, *Referências*, *Relatório*), um modo de apresentação **Topic Slides** e **exportações HTML / Slides autônomas** para compartilhar fora do Zotero.

O Workbench também inclui **sincronização durável de pacotes via WebDAV**, trocando ativos estruturados determinísticos (vocabulários de etiquetas, sínteses de tópicos, bases de conhecimento conceituais, vínculos aprovados) entre dispositivos sem replicar o banco SQLite vivo.

<table>
<tr>
<td width="50%"><img src="assets/home.png" alt="Página inicial do Synthesis Workbench" width="100%" /></td>
<td width="50%"><img src="assets/citation-graph.png" alt="Grafo de citações" width="100%" /></td>
</tr>
</table>

---

## Workspace e barra lateral do assistente

Colabore com agentes sem sair do Zotero em três modos unificados de interação, com **seletor de modelos agrupado e pesquisável, com favoritos por backend**, **modo de execução silenciosa**, cabeçalhos de status recolhíveis e aprovações estruturadas de permissão de escrita:

<table>
<tr>
<td width="33%" align="center"><img src="assets/acp-chat.png" alt="ACP Chat" width="100%" /><br/><sub>💬 ACP Chat — Conversa persistente com contexto vivo da biblioteca</sub></td>
<td width="33%" align="center"><img src="assets/acp-skills.png" alt="ACP Skills" width="100%" /><br/><sub>⚙️ ACP Skills — Execuções locais de fluxos de trabalho de agentes de ponta a ponta, com transcrições e aprovações</sub></td>
<td width="33%" align="center"><img src="assets/skillrunner-tab.png" alt="SkillRunner" width="100%" /><br/><sub>🔧 SkillRunner — Acompanhe e interaja com execuções hospedadas do Skill-Runner</sub></td>
</tr>
</table>

---

## Host Bridge, MCP e agentes externos

Quando o Zotero inicia, o plugin hospeda um serviço local **Host Bridge** para que agentes externos (Codex, OpenCode, Claude Code, Hermes, scripts personalizados ou executores de automação) possam ler sua biblioteca, consultar índices da síntese e disparar fluxos de trabalho com segurança.

| Capacidade | Descrição |
| --- | --- |
| **Acesso à biblioteca e ao texto completo** | Leitura de itens, notas, anexos, etiquetas, coleções, busca lexical e aquisição autorizada de texto completo |
| **Controle de fluxos de trabalho e fila** | Descobrir, validar, disparar e monitorar fluxos de trabalho do Zotero pela Host Queue nativa |
| **Consultas de síntese** | Consultar grafos de citações, referências canônicas, conceitos, tópicos, etiquetas e evidências lexicais/semânticas |
| **Servidor MCP** | Servidor MCP integrado que espelha **100 capacidades públicas** como ferramentas estruturadas para clientes ACP e MCP |
| **CLI nativa (`zotero-bridge`)** | **146 subcomandos** distribuídos como binários Rust pré-compilados para 7 plataformas (`win32-x64`, `darwin-x64`, `darwin-arm64`, `linux-x86`, `linux-x64`, `linux-arm`, `linux-arm64`) |
| **Segurança local** | Autenticação por token + aprovação de escrita no lado do Zotero + handles com escopo; sua biblioteca permanece local |

```mermaid
graph TD
    Agent([Agentes externos <br/> Codex / Claude Code / OpenCode / Hermes / CLI]) <-->|"zotero-bridge CLI / HTTP / MCP (Token + Aprovação)"| HB[Host Bridge <br/> localhost:port]

    subgraph Zotero [Processo host do Zotero]
        HB --> API[API da biblioteca e da fila <br/> itens / notas / anexos / fluxos de trabalho]
        HB --> Synth[Sidecar nativo de síntese <br/> grafo / referências / conceitos / tópicos / pesquisa]
        HB --> MCP[Servidor MCP <br/> 100 capacidades públicas espelhadas]
    end

    style Agent fill:#f9f,stroke:#333,stroke-width:2px
    style HB fill:#bbf,stroke:#333,stroke-width:2px
    style Zotero fill:#f5f5f5,stroke:#999,stroke-width:1px,stroke-dasharray: 5 5
```

### Superfícies de três camadas para agentes

O Host Bridge publica uma arquitetura de skills em camadas para que agentes externos se integrem no nível exato de autonomia que você quiser:

| Camada | Superfície | Papel |
| --- | --- | --- |
| **Mínima** | [`zotero-bridge-cli`](https://leike0813.github.io/zotero-agents/backends/host-bridge) | CLI nativa `zotero-bridge` + contratos de comando offline legíveis por máquina (`surface describe` / `surface search`) |
| **Genérica** | [`zotero-library-agent`](https://leike0813.github.io/zotero-agents/backends/zotero-library-agent) | Seis skills de tarefa incluídas no XPI (coordenador `library-agent` + `query`, `acquisition`, `analysis`, `synthesis`, `curation`) |
| **Hospedada** | [`zotero-librarian`](https://leike0813.github.io/zotero-agents/backends/hermes-profiles) | Perfil residente do Hermes com cache/journal local, monitoramento de execuções observadas, notificações e manutenção agendada |

---

## Motor de fluxos de trabalho conectável

O plugin em si é um **shell de execução genérico** — todos os fluxos de trabalho de domínio são distribuídos em pacotes externos:

- **Pacotes de conteúdo desacoplados**: instale e atualize fluxos de trabalho oficiais pelos canais `stable`, `beta` e `dev` sem esperar por um lançamento do plugin
- **Manifestos declarativos e hooks**: defina metadados, parâmetros, regras de `validateSelection`, `preflight`, `buildRequest` e hooks `applyResult` em `workflow.json` + módulos JS leves
- **Orquestração de sequências**: encadeie várias skills com handoff de arquivos, isolamento de workspace e recuperação
- **Roteamento multi-backend**: execute o mesmo fluxo de trabalho de contrato do Skill-Runner no agente integrado, ACP ou Skill-Runner, ao lado de fluxos de trabalho Generic HTTP e Pass-Through
- **Localização em 11 idiomas**: a UI integrada e os pacotes oficiais de fluxos de trabalho são distribuídos em `en-US`, `zh-CN`, `zh-TW`, `fr-FR`, `ja-JP`, `de`, `es-ES`, `pt-BR`, `ko-KR`, `it-IT` e `ru-RU`

> Guia de fluxos de trabalho personalizados: [Documentação de fluxos de trabalho personalizados](https://leike0813.github.io/zotero-agents/workflows/custom/).

---

## Leitor de Markdown integrado

**Clique duas vezes em qualquer anexo `.md`** no Zotero para lê-lo dentro do próprio Zotero, sem trocar para um editor externo.

| Recurso | Descrição |
| --- | --- |
| **Navegação por estrutura** | Analisa a hierarquia de títulos (`h1`–`h4`) e a transforma em uma estrutura clicável na barra lateral esquerda |
| **Busca de texto completo** | Pesquisa por palavra-chave com destaque das ocorrências |
| **Fórmulas matemáticas** | Renderização KaTeX para equações LaTeX em linha e em bloco |
| **Realce de código** | Realce de sintaxe com `highlight.js` para as principais linguagens |
| **Controles de leitura** | Tamanho de fonte ajustável (`12px`–`24px`) e alternância entre largura estreita (`860px`) e ampla (`1160px`) |
| **Ações rápidas** | Copiar o Markdown de origem ou o caminho do arquivo, ou abrir no aplicativo padrão do sistema |
| **Tema automático** | Acompanha automaticamente os temas claro e escuro do Zotero |

Renderizado via `markdown-it` com sanitização de HTML. Você pode desativar o leitor integrado a qualquer momento nas Preferências para voltar ao aplicativo padrão do sistema operacional.

<p align="center">
  <img src="assets/markdown-reader.png" alt="Leitor de Markdown integrado" width="640" />
</p>

---

## Motores de IA e custos

O Zotero Agents não prende você a nenhum fornecedor de modelos. Use o agente integrado com um plano do ChatGPT ou uma chave de API de serviço de modelos diretamente no Zotero, ou conecte sua própria assinatura de agente, Coding Plan, nível gratuito ou chave de API por um backend externo — **sem intermediários e sem sobretaxa de tokens**. O Gerenciador de Backend inclui **38 predefinições ACP integradas**, cobrindo os principais agentes de código e CLIs.

### Preocupado com os custos de tokens?

Toda skill oficial é projetada com contratos estruturados e gates de verificação para que **modelos menores ou executados localmente ainda produzam resultados confiáveis**. Você não precisa do modelo de fronteira mais caro para o processamento rotineiro de artigos.

### Referência de custos

| Opção | Custo | Descrição |
| --- | --- | --- |
| **Kilo Code Auto Free** | Grátis | O modo Auto Free integrado encaminha cada solicitação a um modelo gratuito disponível, sem necessidade de chave de API |
| **OpenCode Zen / OpenRouter Free** | Grátis | Modelos gratuitos integrados no OpenCode Zen ou modelos do nível gratuito via OpenRouter (com limite de taxa, custo zero) |
| **DeepSeek V4 Flash** | ~￥2 / artigo | Pagamento por uso; uma execução completa de Análise de literatura custa menos de ￥2 por artigo |
| **Coding Plan** | Preço mensal fixo | Coding Plans por uso (por exemplo, Bailian, Zhipu) acionados por agentes de código tornam o processamento em lote barato |
| **[OpenCode Go](https://opencode.ai/go?ref=SZDFT9GZKW)** | US$ 10/mês (US$ 5 no primeiro mês) | Cota de alto volume do DeepSeek V4 Flash; assinar via [este link](https://opencode.ai/go?ref=SZDFT9GZKW) concede US$ 5 de crédito para você e para o autor |

### Limitações do nível gratuito

| Limitação | O que esperar |
| --- | --- |
| **Limitação de taxa** | Tráfego restrito a aproximadamente 5–20 solicitações/minuto, dependendo da carga do provedor; execuções em lote ficam mais lentas na mesma proporção |
| **Concorrência** | Normalmente limitada a uma única solicitação simultânea; fluxos de trabalho simultâneos podem entrar na fila ou falhar |
| **Disponibilidade de modelos** | Pools gratuitos podem se esgotar nos horários de pico (`model unavailable` / `capacity exceeded`) |
| **Rotação de modelos** | Provedores podem trocar os modelos de base sem aviso, causando variação de qualidade entre execuções |
| **Sem SLA** | Endpoints gratuitos não oferecem garantia de disponibilidade |

> Para processamento em lote confiável, um plano pago de baixo custo (OpenCode Go ou um Coding Plan) costuma se pagar em tempo economizado.

### Comparação dos motores populares

| Motor | Melhor para | Custo | Recomendação |
| --- | --- | --- | --- |
| **Codex** | Forte equilíbrio entre velocidade e qualidade analítica, com exibição do fluxo de raciocínio | Nível gratuito (limitado) / Pago | ⭐⭐⭐ Primeira escolha |
| **Kilo Code** | Modo Auto Free integrado e configuração isolada por XDG; também aceita chaves de API pagas | **Grátis** (Auto Free) / Pago | ⭐⭐⭐ Melhor opção gratuita |
| **OpenCode** | Forte desempenho em literatura com Qwen3.5-Plus / Kimi-K2.5 / GLM-5; suporta o nível gratuito do Zen, OpenRouter e o [OpenCode Go](https://opencode.ai/go?ref=SZDFT9GZKW) | Grátis (Zen / OpenRouter) ou baixo custo (Go) | ⭐⭐⭐ Fortemente recomendado |
| **Qwen Code** | Usuários do ecossistema Alibaba com o Bailian Coding Plan | Depende do plano | ⭐⭐ Opcional |
| **Gemini CLI** | Tarefas leves ou exploratórias | Nível gratuito disponível | ⭐ Geral |
| **Claude Code** | Alta fidelidade no seguimento de instruções, mais lento/caro em lotes grandes | Pago | Conforme a necessidade |

> Consulte [Configuração do backend ACP](https://leike0813.github.io/zotero-agents/backends/acp) para todas as 38 predefinições e [Sistema de motores do Skill-Runner](https://leike0813.github.io/zotero-agents/backends/skill-runner#engine-system) para a configuração de motores hospedados.

---

## Visão geral da arquitetura

<details>
<summary>Expandir diagrama de arquitetura</summary>

```mermaid
flowchart TD
    Trigger([Usuário / gatilho externo: Menu · Dashboard · Barra lateral · Host Bridge]) --> Context[Contexto de seleção]
    Context --> Validate[validateSelection + preflight]
    Validate --> Engine[Motor de fluxos de trabalho]

    subgraph Metadata [Pacotes de conteúdo desacoplados]
        Manifest[workflow.json + hook scripts]
        Config[Roteamento de backend: Agente integrado · ACP · Skill-Runner · HTTP · Pass-Through]
    end

    Engine --> Manifest
    ProviderReg[Registro de provedores] --> Config
    Manifest --> BuildReq[buildRequest]
    Config --> ResolveProv[Resolver provedor]
    BuildReq --> ResolveProv
    ResolveProv --> Queue[(Fila de tarefas <br/> FIFO + Controle de concorrência)]

    Queue --> RunType{Tipo de execução}
    RunType -->|Única| Single[Execução única]
    RunType -->|Sequência| Seq[Execução em sequência]
    RunType -->|Pass-Through| Pass[Pass-Through]

    Single --> ApplyHook[applyResult Hook]
    Seq --> ApplyHook
    ApplyHook --> Handlers[Manipuladores do host Zotero <br/> Notas · Etiquetas · Anexos · Itens]
    Pass --> Handlers

    Handlers --> Sidecar[Sidecar de síntese em Rust <br/> SQLite · Grafo de citações · Tópicos · Índice vetorial]

    style Trigger fill:#f9f,stroke:#333,stroke-width:2px
    style Handlers fill:#bbf,stroke:#333,stroke-width:2px
    style Sidecar fill:#d4f4dd,stroke:#333,stroke-width:2px
    style Queue fill:#ffd27f,stroke:#333,stroke-width:2px
    style Metadata fill:#fdfdfd,stroke:#ccc,stroke-width:1px,stroke-dasharray: 5 5
```

**Princípio de design:** a biblioteca do Zotero continua sendo a fonte da verdade para os fatos da biblioteca; os pacotes de fluxos de trabalho declaram a lógica de domínio; o plugin orquestra a execução e as aprovações; o sidecar Rust incluído é responsável pela persistência da síntese e pela computação pesada.

</details>

---

## Escopo atual e observações

| Área | Status atual |
| --- | --- |
| **Matriz de plataformas do Zotero** | A CI bloqueante em hosts reais cobre Zotero 7.0.32, 9.0.6 e 10.0.1 em Windows x64 e Linux x64; no macOS Intel/Apple Silicon, o Zotero 10 executa smoke checks do XPI formal como evidência não bloqueante |
| **Recuperação vetorial (opcional)** | A configuração de embedding (6 protocolos, 13 predefinições), o índice vetorial local e a busca híbrida estão implementados e desativados até serem configurados; benchmarks de provedores ao vivo e perfis de latência de disco frio em bibliotecas grandes ainda estão sendo levantados |
| **Sincronização WebDAV** | Troca ativos duráveis determinísticos sem copiar arquivos SQLite vivos; recomenda-se sincronização manual com backups locais periódicos de `<Zotero Data>/zotero-agents/` |
| **Bibliotecas de grande escala** | O processamento no sidecar Rust mantém a UI responsiva, enquanto o ajuste formal de benchmark com 10 mil+ itens continua em andamento |

> Encontrou um bug ou caso extremo? Abra uma issue em [GitHub Issues](https://github.com/leike0813/zotero-agents/issues).

---

## Documentação para desenvolvedores

<details>
<summary>Expandir guia de desenvolvimento local e índice de documentação</summary>

### Pré-requisitos

- **Node.js ≥ 24** (`package.json` `engines.node`)
- **Toolchain Rust** (necessária para compilar o sidecar de síntese, a CLI `zotero-bridge` ou a ponte WebSocket ACP do Windows localmente)
- Instalação local do Zotero configurada em `.env` (para desenvolvimento no host real e testes E2E do Zotero)

### Comandos comuns

```bash
npm install               # Instala as dependências do workspace
npm start                 # Servidor de desenvolvimento com watch + Mock Skill-Runner gerenciado automaticamente + abertura do Zotero
npm run start:direct      # Abre o Zotero com o plugin compilado diretamente (sem watch/mock)
npm run harness:ui        # Harness de UI somente leitura no navegador (http://127.0.0.1:5177, não precisa do Zotero)
npm run lint:check        # Verificação com Prettier + ESLint
npm run test:node         # Testes unitários e de contrato do Node em shards (ciclo local rápido)
npm run test:lite         # Regressão lite no Zotero real (core / ui / workflow)
npm run test:full         # Regressão completa do Zotero + E2E de sistema
npm test                  # Gate de rotina completo (governança + stage1 nativo + Node + Rust + Zotero full/E2E)
npm run build             # Verificações de atualidade + docs de ajuda + build do plugin/XPI + typechecks
```

Veja `scriptComments` em [package.json](package.json) para o catálogo completo de comandos agrupados (comandos de mantenedor primeiro, seguidos de scripts internos/para agentes).

### Índice de documentação

| Documento | Descrição |
| --- | --- |
| [Fluxo de arquitetura](docs/architecture-flow.md) | Visão geral do pipeline de execução de ponta a ponta |
| [Guia de desenvolvimento](docs/dev_guide.md) | Módulos centrais, modelo de configuração e cadeia de execução |
| [Componentes de fluxos de trabalho](docs/components/workflows.md) | Esquema de manifesto, hooks, `validateSelection`, semântica de execução |
| [Componentes de provedores](docs/components/providers.md) | Contratos de provedores e tipos de solicitação |
| [Predefinições de backend ACP](docs/components/acp-backend-presets.md) | 38 predefinições ACP, cache `npx` gerenciado e regras de isolamento |
| [Manual da CLI Host Bridge](docs/host-bridge-cli.md) | Conexão, comandos, handles, aprovações e protocolo |
| [Superfícies de agente do Host Bridge](docs/components/host-bridge-agent-surfaces.md) | Arquitetura de três camadas para agentes e governança |
| [Camada de síntese](docs/synthesis-layer/README.md) | Sidecar nativo Rust, modelo de domínio, grafo de citações, conceitos, recuperação vetorial, WebDAV |
| [Framework de testes](docs/testing-framework.md) | Suítes de dois runtimes, shards do Node, sondas de estresse profundas, gates de CI |
| [Guia E2E do Zotero](docs/dev/zotero-e2e.md) | Configuração de E2E em host real, testes de estresse e diagnóstico de falhas nativas |

</details>

---

## Documentação do usuário

O manual completo do usuário está em [https://leike0813.github.io/zotero-agents/](https://leike0813.github.io/zotero-agents/) (disponível em 9 idiomas).

Ele cobre instalação, pacotes oficiais de conteúdo, configuração dos backends Agente integrado / ACP / Skill-Runner / HTTP Genérico, Gerenciador de Backend, todos os fluxos de trabalho oficiais, Dashboard, barra lateral do assistente, Synthesis Workbench, pesquisa vetorial, sincronização WebDAV, Host Bridge / MCP / Hermes Librarian, Preferências e desenvolvimento de fluxos de trabalho personalizados.

---

## Licença

[AGPL-3.0-or-later](LICENSE)

## Agradecimentos

- Construído sobre o [Zotero Plugin Template](https://github.com/windingwind/zotero-plugin-template)
- Usa o [zotero-plugin-toolkit](https://github.com/windingwind/zotero-plugin-toolkit)
- Apoiado pelo ecossistema de plugins de [@windingwind](https://github.com/windingwind)
