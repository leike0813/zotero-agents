# Архитектура пользовательских рабочих процессов

Zotero Agents поддерживает **подключаемые рабочие процессы**. Каждый процесс хранится в отдельном каталоге. Для его работы достаточно манифеста `workflow.json` и соответствующих скриптов-обработчиков. Менеджер рабочих процессов автоматически находит и загружает процесс.

## Структура каталогов

Рабочие процессы можно хранить в двух местах.

| Расположение | Тип | Описание |
|----------|------|-------------|
| Официальный пакет рабочих процессов | Официальные | Пакет устанавливается отдельно через Content Feed в каталог `<Zotero Data>/zotero-agents/content/official/workflows/` |
| Каталог рабочих процессов пользователя | Пользовательские | Путь задаётся в настройках. Менеджер рабочих процессов проверяет этот каталог автоматически |

**Менеджер рабочих процессов** рекурсивно обходит оба каталога, находит файлы `workflow.json` и регистрирует соответствующие процессы, чтобы их можно было запускать.

## Минимальный пример

Для простого пользовательского процесса достаточно **двух файлов**.

```
my-workflow/
├── workflow.json
└── hooks/
    └── applyResult.mjs
```

### workflow.json

```json
{
  "schemaVersion": 2,
  "id": "hello-world",
  "label": "Hello World",
  "provider": "pass-through",
  "trigger": { "requiresSelection": true },
  "inputs": {
    "member": { "kind": "parent" },
    "grouping": { "mode": "each" }
  },
  "validateSelection": {
    "select": { "policy": "input-member", "source": "selected" },
    "filters": []
  },
  "hooks": {
    "applyResult": "hooks/applyResult.mjs"
  }
}
```

### hooks/applyResult.mjs

```js
export function applyResult({ parent, runtime }) {
  const title = runtime.helpers.resolveItemRef(parent).getField("title");
  runtime.hostApi.notifications.toast({
    text: `Hello, ${title}!`,
    type: "success",
  });
  return { greeted: true };
}
```

Поместите каталог `my-workflow/` в пользовательский каталог рабочих процессов и заново откройте панель управления. В ней появится новый процесс.

## Уровни архитектуры

От действия пользователя до выполнения запроса рабочий процесс проходит через несколько уровней.

```
Действие пользователя (контекстное меню / панель управления)
    │
    ▼
Менеджер рабочих процессов — поиск, загрузка и проверка
    │
    ├── Входные данные — какие элементы выбрал пользователь?
    ├── Параметры — какие значения задал пользователь?
    ├── Обработчики — подготовка данных, формирование запроса, обработка результата
    └── Выполнение — провайдер передаёт запрос на исполнение бэкенду
         │
         ▼
      Провайдер (SkillRunner / ACP / Generic HTTP / Pass-through)
         │
         ▼
      Бэкенд — удалённая или локальная среда выполнения
```

## Виды рабочих процессов

Рабочие процессы различаются способом выполнения и типом бэкенда.

| Вид | Типичное применение | Тип бэкенда |
|---------|-----------------|--------------|
| **pass-through** | Локальные операции, например экспорт или обработка файлов, без обращения к удалённому бэкенду | Pass-through |
| **skillrunner.job.v1** | Выполнение одного навыка в SkillRunner за один шаг | skillrunner |
| **skillrunner.sequence.v1** | Последовательное выполнение навыков с передачей данных между шагами | acp / skillrunner |
| **generic-http.request.v1** | Один вызов HTTP API | generic-http |
| **generic-http.steps.v1** | Несколько последовательных вызовов HTTP API | generic-http |

## Основные поля workflow.json

```json
{
  "id": "unique identifier",
  "label": "display name",
  "provider": "backend type",
  "trigger": { "requiresSelection": true },
  "inputs": {
    "member": { "kind": "execution member type" },
    "grouping": { "mode": "each | all | parent" }
  },
  "validateSelection": { /* candidate production contract */ },
  "parameters": { /* configurable parameters */ },
  "execution": { /* execution control */ },
  "request": { "kind": "request kind" },
  "hooks": { "applyResult": "script path for result handling" }
}
```

На следующей странице подробно разобрано назначение и использование каждого поля.

## Что читать дальше

- [Манифест рабочего процесса](#doc/workflows%2Fcustom%2Fmanifest) — описание каждого поля файла workflow.json.
- [Система обработчиков](#doc/workflows%2Fcustom%2Fhooks) — как написать обработчик для каждого этапа.
- [Система параметров](#doc/workflows%2Fcustom%2Fparameters) — как определить параметры, которые сможет настроить пользователь.
