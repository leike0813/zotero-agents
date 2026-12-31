## Why
一次局部失败会使已通过的宿主检查失效。重新运行整个宿主矩阵耗时很长，还会因其他偶发故障中断。容量研究也会占用发布窗口。
## What Changes
按候选和宿主累计功能证据，容量研究改为按需执行。
## Capabilities
### Modified Capabilities
- `pi-release-evidence` 调整发布证据的判定与复跑范围。
## Impact
影响验收聚合、发布协调、回执和运维文档。
