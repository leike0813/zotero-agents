## Context
宿主按 core、ui、workflow 执行，失败会中断后续域。
## Goals / Non-Goals
保留通过结果、失败记录和人工决定。插件和性能测量阈值不变。
## Decisions
复用现有 evidence 和 receipt。按时间顺序更新各域，在相同用例清单内更新每个用例。计划和发布端用同一判定。
## Risks / Trade-offs
旧回执无法证明筛选范围，单域旧回执需要核对运行记录。例外不能作为后续全量基线。
